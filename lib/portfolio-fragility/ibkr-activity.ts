import { emptyOperation, emptyPosition, readAmount, type OperationInput, type PositionInput } from "./ledger.ts";
import { createAudit, unresolved, type AuditReason, type AuditRow, type AuditScope, type AuditStatus, type InstrumentIdentity } from "./broker-types.ts";
import { recordedDate, suggestMapping, validCurrency, inspectPosition, disambiguate, importedNumber, mapFinancialRow, recordFx } from "./intake.ts";

const num=(s:string)=>readAmount(importedNumber(s,"dot",true));
type RecordRow={line:number; section:string; header:string[]; cells:string[]; type:string};
const field=(r:RecordRow,...names:string[])=>{
  const i=r.header.findIndex(h=>names.some(n=>h.toLowerCase()===n.toLowerCase()));
  return r.cells[i]??"";
};
const marker=(r:RecordRow)=>field(r,"DataDiscriminator","LevelOfDetail").toLowerCase();
const details=new Set(["open positions","trades","deposits & withdrawals","cash report","net asset value"]);
const performanceSections=new Set(["mtm performance summary","mark-to-market performance summary","realized & unrealized performance summary","change in nav","cash report"]);
const eventSections=new Set(["dividends","payment in lieu of dividends","withholding tax","interest","broker interest paid and received","corporate actions","transfers","incoming/outgoing trade transfers","other fees","other income","transaction fees","cash transactions","deposits/withdrawals of securities","grant activity"]);
const eventKinds: Record<string,OperationInput["kind"]>={"dividends":"income","payment in lieu of dividends":"income","withholding tax":"tax","interest":"interest","broker interest paid and received":"interest","other fees":"fee","other income":"income"};
const balanceSections=new Set(["interest accruals","change in dividend accruals","dividend accruals"]);
const metadataSections=new Set(["statement","account information","financial instrument information","codes","notes/legal notes","notes","legal notes"]);
const summaryCashLabels=new Set(["starting cash","ending settled cash","starting settled cash","commissions","deposits","withdrawals","deposits & withdrawals","dividends","withholding tax","other fees","transaction fees","broker interest paid and received","cash fx translation gain/loss","net trades (sales)","net trades (purchases)","payment in lieu of dividends","cash settling mtm","account transfers","advisor fees","commission credits","other income"]);
function indexRecords(data:string[][]) {
  const headers=new Map<string,string[]>(),records:RecordRow[]=[];
  data.forEach(([section,type,...cells],i)=>{
    if(type==="Header") headers.set(section,cells);
    else records.push({line:i+1,section,type,header:headers.get(section)??[],cells});
  });
  return records;
}
function mapped(r:RecordRow,mode:"positions"|"operations") {
  return mapFinancialRow(r.cells,suggestMapping(r.header),mode,"dot",true,r.line);
}
function positionKey(p:PositionInput) {
  return [p.asset,p.currency,p.identity?.conid||p.identity?.isin||"",p.identity?.exchange||""].join("|");
}
function sameEconomics(order:OperationInput,trades:OperationInput[]) {
  // Compare amounts and fees as well as signed side/asset. Matching quantity alone is insufficient.
  if(!trades.length || trades.some(t=>t.kind!==order.kind || t.asset!==order.asset || t.currency!==order.currency || t.feeCurrency!==order.feeCurrency || t.date!==order.date))return false;
  return (["quantity","amount","fee"] as const).every(k=>{
    const v=readAmount(order[k]),parts=trades.map(t=>readAmount(t[k]));
    if(v===null||parts.some(x=>x===null))return false;
    const sum=parts.reduce<number>((s,n)=>s+(n??0),0);
    return Number.isFinite(sum) && Math.abs(sum-v)<=4*Number.EPSILON*Math.max(Math.abs(v),Math.abs(sum),Number.MIN_VALUE);
  });
}

export function interpretActivity(data:string[][]) {
  const audit=createAudit("IBKR_ACTIVITY"),records=indexRecords(data);
  const positions:PositionInput[]=[],operations:OperationInput[]=[];
  const metadata=(section:string,key:string)=>records.filter(r=>r.section===section && r.type==="Data" && r.cells[0]===key).map(r=>r.cells[1]??"").filter(Boolean);
  const accounts=new Set(metadata("Account Information","Account"));
  const periods=[...new Set(metadata("Statement","Period"))], bases=[...new Set(metadata("Account Information","Base Currency"))];
  for (const r of records){const a=field(r,"Account ID","AccountId","ClientAccountId");if(a)accounts.add(a);}
  audit.unsupportedAccount=accounts.size>1||periods.length>1||bases.length>1||[...accounts].some(a=>/[;,]/.test(a));
  audit.asOf=periods.length===1?recordedDate(periods[0].split(/\s+-\s+/).at(-1)??""):"";
  audit.baseCurrency=bases.length===1&&validCurrency(bases[0])?bases[0]:"";
  function mark(r:RecordRow,scope:AuditScope,status:AuditStatus,reason:AuditReason,p?:PositionInput,repairable=false) {
    const row:AuditRow={line:r.line,section:r.section,scope,status,reason,raw:r.cells,repairable};
    if(p){row.asset=p.asset;row.currency=p.currency;}audit.rows.push(row);return row;
  }
  const ordinary=records.filter(r=>r.type==="Data");
  const sums=ordinary.filter(r=>r.section==="Open Positions"&&["summary",""].includes(marker(r))&&field(r,"Symbol")).map(r=>mapped(r,"positions").position);
  const fills=ordinary.filter(r=>r.section==="Trades"&&["execution","trade","fill"].includes(marker(r))).map(r=>mapped(r,"operations").operation);
  const orders=ordinary.filter(r=>r.section==="Trades"&&marker(r)==="order").map(r=>mapped(r,"operations").operation);
  const infos=ordinary.filter(r=>r.section==="Financial Instrument Information").map(r=>mapped(r,"positions").position.identity!);
  const seenExec=new Map<string,string>(),seenCash=new Set<string>(),seenAdjustments=new Set<string>(),seenNavClasses=new Set<string>();
  const navRows:RecordRow[]=[],lotRows:{r:RecordRow;p:PositionInput}[]=[],baseCash:RecordRow[]=[];
  function enrich(p:PositionInput|OperationInput){
    if(!p.identity)return;
    const ident=p.identity;
    const candidates=infos.filter(i=>i.ticker===ident.ticker && (!i.currency||i.currency===ident.currency) && (!ident.conid||!i.conid||ident.conid===i.conid));
    const unique=[...new Map(candidates.map(i=>[JSON.stringify(i),i])).values()];
    if(unique.length===1){
      for(const k of Object.keys(ident) as (keyof InstrumentIdentity)[]) if(!ident[k])ident[k]=unique[0][k];
    }
    if(!audit.identities.some(i=>i.ticker===ident.ticker && i.conid===ident.conid && i.isin===ident.isin && i.currency===ident.currency && i.exchange===ident.exchange))audit.identities.push(ident);
  }
  for(const r of records) {
    const sec=r.section.toLowerCase(),label=(r.cells[0]??"").toLowerCase(),m=marker(r);
    const scope:AuditScope=sec==="trades"||eventSections.has(sec)||sec==="deposits & withdrawals"?"ledger":"snapshot";
    if(!r.header.length){mark(r,scope,"PENDING","layout");continue;}
    if(r.type!=="Data"){
      if(["total","subtotal"].includes(r.type.toLowerCase()) && details.has(sec) && ordinary.some(d=>d.section===r.section && !["total","subtotal"].includes(marker(d))))mark(r,"context","AGGREGATE","summary");
      else mark(r,scope,"PENDING","unknown");continue;
    }
    if(metadataSections.has(sec)){
      if(audit.unsupportedAccount && (label==="account"||label==="period"||label==="base currency"))mark(r,"snapshot","ERROR","account");
      else mark(r,"context","INTERPRETED","reference");continue;
    }
    if(sec==="open positions"){
      const p=mapped(r,"positions").position;p.date=p.date||audit.asOf;
      if(["lot","closedlot","openlot"].includes(m)){lotRows.push({r,p});continue;}
      if(["total","subtotal"].includes(m) && !p.asset && sums.length){mark(r,"context","AGGREGATE","summary");continue;}
      if(m && m!=="summary"){mark(r,"snapshot","PENDING","unknown",p);continue;}
      const status=inspectPosition(p);mark(r,"snapshot",status.status,status.reason,p,status.repairable);
      enrich(p);positions.push(p);if(p.raw?.fx && p.date===audit.asOf && p.currency!==audit.baseCurrency)recordFx(audit,p.currency,importedNumber(p.raw.fx,"dot",true),r.line);continue;
    }
    if(sec==="cash report"){
      if(label!=="ending cash"){
        if(summaryCashLabels.has(label))mark(r,"context","AGGREGATE","summary");else mark(r,"ledger","UNSUPPORTED_MOVEMENT","movement");
        continue;
      }
      const currency=field(r,"Currency").toUpperCase(),raw=field(r,"Total");
      if(currency==="BASE CURRENCY SUMMARY"){baseCash.push(r);continue;}
      const value=importedNumber(raw,"dot",true),v=readAmount(value);
      const p:PositionInput={...emptyPosition,asset:"CASH."+currency,currency,date:audit.asOf,marketValue:value,quantity:v===null?"":value,price:"1",
        sourceLine:r.line,raw:{asset:"CASH."+currency,currency,value:raw},identity:{provider:"IBKR",providerId:currency,ticker:"CASH."+currency,currency,assetClass:"CASH",conid:"",isin:"",exchange:"",multiplier:"1"}};
      if(seenCash.has(currency)){mark(r,"snapshot","ERROR","ambiguous",p);continue;}
      seenCash.add(currency);
      const status=inspectPosition(p);mark(r,"snapshot",status.status,status.reason,p,status.repairable);
      positions.push(p);enrich(p);continue;
    }
    if(sec==="net asset value"){
      if(r.header[0]==="Time Weighted Rate of Return"){mark(r,"context","INTERPRETED","reference");continue;}
      const index=r.header.findIndex(h=>["current total","ending total","ending nav","ending value"].includes(h.toLowerCase()));
      const raw=r.cells[index]??"",v=num(raw);
      if(index<0||v===null){mark(r,"snapshot","ERROR","invalid");continue;}
      if(label==="total"){navRows.push(r);audit.navRaw=raw;audit.nav=v;mark(r,"context","INTERPRETED","net");continue;}
      if(["stock","stocks","equities","etf","cash"].includes(label)){
        if(seenNavClasses.has(label))mark(r,"snapshot","ERROR","ambiguous");
        else {seenNavClasses.add(label);audit.controls.push({line:r.line,kind:label==="cash"?"cash":"positions",value:v,raw});mark(r,"context","AGGREGATE","classTotal");}
        continue;
      }
      // These totals are reported NAV components. They remain explicitly outside investable weights.
      if(/accru|interest|dividend|other assets?|receivable|liabilit|payable/.test(label)){
        if(seenAdjustments.has(label)){mark(r,"snapshot","ERROR","ambiguous");continue;}
        seenAdjustments.add(label);
        if(/liabilit|payable/.test(label) && v>0) {mark(r,"snapshot","PENDING","unknown");continue;}
        audit.adjustments.push({line:r.line,category:v<0?"liability":"other",value:v,raw,label:r.cells[0]});mark(r,"context","INTERPRETED","accrual");continue;
      }
      mark(r,"snapshot",v===0?"AGGREGATE":"UNSUPPORTED_INSTRUMENT",v===0?"summary":"instrument");continue;
    }
    if(sec==="base currency exchange rate" || sec==="base currency exchange rates"){
      const cc=field(r,"Currency").toUpperCase(),rate=field(r,"Exchange Rate","Rate");
      mark(r,"context","INTERPRETED","fx");recordFx(audit,cc,importedNumber(rate,"dot",true),r.line);continue;
    }
    if(sec==="trades"){
      const {operation:op}=mapped(r,"operations");const id=op.raw?.executionId;
      if(["total","subtotal"].includes(m) && !op.asset && (orders.length||fills.length)){mark(r,"context","AGGREGATE","summary");continue;}
      if(m && !["order","execution","trade","fill"].includes(m)){mark(r,"ledger","UNSUPPORTED_MOVEMENT","unknown");continue;}
      if(m==="order"){
        const oid=op.raw?.orderId;
        const matching=fills.filter(f=>oid?f.raw?.orderId===oid:f.asset===op.asset && f.currency===op.currency && f.kind===op.kind && f.date===op.date);
        if(matching.length){
          const sameOrders=orders.filter(o=>oid?o.raw?.orderId===oid:o.asset===op.asset && o.currency===op.currency && o.kind===op.kind && o.date===op.date);
          const confirmed=sameOrders.length===1 && sameEconomics(op,matching);
          mark(r,"ledger",confirmed?"AGGREGATE":"PENDING",confirmed?"order":"ambiguousOrder");continue;
        }
      }
      if(id && seenExec.has(id)){const same=seenExec.get(id)===JSON.stringify(r.cells);mark(r,"ledger",same?"DUPLICATE":"ERROR",same?"repeated":"ambiguous");continue;}
      if(id)seenExec.set(id,JSON.stringify(r.cells));
      enrich(op);operations.push(op);
      const valid=!!op.date && !!op.kind && !op.unsupported && validCurrency(op.currency) && readAmount(op.fee)!==null &&
        (op.raw?.amount==null || !r.header.includes("Proceeds") || num(op.raw.amount)===null || (op.kind==="buy"?num(op.raw.amount)!<=0:num(op.raw.amount)!>=0));
      mark(r,"ledger",valid?"INTERPRETED":"PENDING",valid?"trade":"invalid");continue;
    }
    if(sec==="deposits & withdrawals" || Object.hasOwn(eventKinds,sec)){
      const map=suggestMapping(r.header),raw=r.cells[map.amount??-1]??"",v=num(raw),cc=field(r,"Currency").toUpperCase();
      const date=recordedDate(r.cells[map.date??-1]??"");
      if(["total","subtotal","base currency summary"].includes(label)){mark(r,"context","AGGREGATE","summary");continue;}
      if(v===null||!date||!validCurrency(cc)){mark(r,"ledger","UNSUPPORTED_MOVEMENT","invalid");continue;}
      if(v===0){mark(r,"ledger","INTERPRETED","flow");continue;}
      const kind=sec==="deposits & withdrawals"?(v<0?"withdraw":"deposit"):sec==="withholding tax"?(v<0?"tax":"rebate"):sec==="other fees"?(v<0?"fee":"rebate"):v<0?"expense":eventKinds[sec];
      operations.push({...emptyOperation,sourceLine:r.line,date,currency:cc,kind,amount:String(Math.abs(v)),fee:"0",raw:{amount:raw,date:r.cells[map.date??-1]??"",description:field(r,"Description")}});
      mark(r,"ledger","INTERPRETED","flow");continue;
    }
    if(eventSections.has(sec)){mark(r,"ledger","UNSUPPORTED_MOVEMENT","movement");continue;}
    if(balanceSections.has(sec)){
      const reflected=audit.adjustments.length || ordinary.some(x=>x.section==="Net Asset Value" && /accru/i.test(x.cells[0]??""));
      mark(r,reflected?"context":"snapshot",reflected?"AGGREGATE":"PENDING",reflected?"summary":"aggregateOnly");continue;
    }
    if(performanceSections.has(sec)){mark(r,"context","AGGREGATE","summary");continue;}
    mark(r,"snapshot","PENDING","unknown");
  }
  const lotsByContract=new Map<string,(typeof lotRows)>();
  for(const lot of lotRows){const key=positionKey(lot.p);const ls=lotsByContract.get(key)??[];ls.push(lot);lotsByContract.set(key,ls);}
  for(const [key,lots] of lotsByContract){
    const summary=sums.filter(p=>positionKey(p)===key);
    const total=summary.length===1 ? readAmount(summary[0].quantity) : null;
    const qs=lots.map(x=>readAmount(x.p.quantity));
    const qSum=qs.reduce<number>((s,q)=>s+(q??0),0);
    const covered=total!==null && Number.isFinite(qSum) && qs.every(q=>q!==null && Math.sign(q)===Math.sign(total)) &&
      Math.abs(qSum-total)<=4*Number.EPSILON*Math.abs(total);
    for(const {r,p} of lots)mark(r,"snapshot",covered?"AGGREGATE":"PENDING",covered?"detail":"aggregateOnly",p);
  }
  for(const r of baseCash){
    const raw=field(r,"Total"),v=num(raw);
    if(v===null||!seenCash.size){mark(r,"snapshot","PENDING","aggregateOnly");continue;}
    // NAV often includes a cash control too. Each independent aggregate is compared separately.
    audit.controls.push({line:r.line,kind:"cash",raw,value:v});mark(r,"context","AGGREGATE","classTotal");
  }
  if(navRows.length>1){audit.nav=null;audit.navRaw="";for(const r of audit.rows.filter(x=>x.reason==="net"))Object.assign(r,{scope:"snapshot",status:"ERROR",reason:"ambiguous"});}
  disambiguate(positions,audit);
  audit.rows.sort((a,b)=>a.line-b.line);
  audit.ledgerIncomplete=audit.unsupportedAccount || audit.rows.some(r=>r.scope==="ledger" && unresolved(r));
  const cashDeclared=seenCash.size>0 && !audit.rows.some(r=>r.section==="Cash Report" && r.scope==="snapshot" && unresolved(r));
  return {kind:"ibkr" as const,positions,operations,audit,asOf:audit.asOf,baseCurrency:audit.baseCurrency,cashDeclared,ledgerIncomplete:audit.ledgerIncomplete};
}
