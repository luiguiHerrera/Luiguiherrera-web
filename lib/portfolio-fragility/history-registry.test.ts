import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
import { analyzePortfolioForDisplay } from "./analysis-view.ts";
import { decodePublicHistory, PUBLIC_PACK_URL } from "./public-history.ts";
import { collectLocalSeries, type SeriesEntry } from "./history-series.ts";
import { historySourceOptions, mergeHistorySources, mixedHistoryNature, registryCoverage, registryPositionMatch, removeHistorySource, selectHistorySource, sharedHistoryHorizon } from "./history-registry.ts";
import { MAX_HISTORY_BYTES, MAX_HISTORY_ROWS } from "./demo-data.ts";
import { evidenceAtCutoff, localVintageAtCutoff } from "./history-admission.ts";

const stamp = "2026-12-01T10:00:00Z";
const bytes = (s:string) => new TextEncoder().encode(s).buffer;
const entry: SeriesEntry = { asset:"AAPL", source:"Private test fixture", providerId:"demo:AAPL",reference:"Documented US gross TRI",
  currency:"USD",calendar:"WEEKDAYS",closures:"",dateOrder:"ISO",decimal:"dot",confirmed:true,synthetic:false,
  isin:"US0378331005",exchange:"XNAS",conid:"",acquired:"2026-11-30" };
const table = "Date,Total Return Index\n2026-11-27,90\n2026-11-30,95";
const privateHistory = (data=table, fields:Partial<SeriesEntry>={}) =>
  collectLocalSeries(null,bytes(data),"FILE",{...entry,...fields},undefined,stamp,"Private");
const publicHistory = async () => decodePublicHistory(Uint8Array.from(await readFile(new URL("../../public"+PUBLIC_PACK_URL,import.meta.url))).buffer,stamp);

test("publishable five-instrument ETF dataset survives a private AAPL import; common dates do not authorize a truncated metric",async()=>{
  const publicPack = await publicHistory(), local = await privateHistory();
  const first = mergeHistorySources(null,publicPack);
  const combined = mergeHistorySources(first,local);
  assert.equal(first.rows.length,3655);
  assert.equal(combined.rows.length,3657);
  assert.equal(combined.receipt?.publicSource,undefined);
  assert.equal(combined.receipt?.sha256,null);
  assert.equal(combined.receipt?.inputs?.length,1);
  const sources = historySourceOptions(combined);
  assert.equal(sources.length,6);
  assert.ok(sources.every(e=>e.active));
  const spy = sources.find(e=>e.asset==="SPY")!;
  assert.ok(spy.license.startsWith("https:"));
  assert.equal(spy.sha256,publicPack.receipt?.sha256);
  assert.equal(spy.acquiredDate,"2026-12-01");
  assert.deepEqual(spy.limitations,["DISTRIBUTION_CHECK_UNRESOLVED"]);
  const aapl = sources.find(e=>e.asset==="AAPL")!;
  assert.equal(aapl.sha256,local.receipt?.sha256);
  assert.equal(aapl.identity.isin,entry.isin);
  assert.equal(aapl.acquiredDate,"2026-11-30");
  assert.equal(aapl.importedUtc,stamp);
  assert.equal(aapl.license,"USER_DECLARED_PRIVATE_USE");
  const portfolio = [{asset:"SPY",weight:0.5},{asset:"GLD",weight:0.3},{asset:"AAPL",weight:0.2}];
  const holdings = portfolio.map(h=>({assetId:h.asset,rawWeight:h.weight}));
  const analysis = analyzePortfolioForDisplay(holdings,combined.rows);
  const historical = analysis.status === "OK" ? analysis.history : null;
  assert.equal(historical?.status,"UNAVAILABLE");
  const coverage = registryCoverage(portfolio,combined.rows,historical);
  assert.equal(coverage.coveredWeight,1);
  assert.equal(coverage.pendingWeight,0);
  assert.deepEqual(coverage.common,{first:"2026-11-27",last:"2026-11-30",count:2});
  assert.equal(coverage.alignedValuations,0);
  assert.equal(coverage.estimationReturns,0);
  const before = registryCoverage(portfolio,first.rows);
  assert.equal(before.coveredWeight,0.8);
  assert.equal(before.pendingWeight,0.2);
  assert.equal(before.common,null);
  assert.deepEqual([...localVintageAtCutoff(combined.receipt,["SPY","AAPL"],"2026-11-30").blocked.keys()].sort(),["EWJ","FXI","GLD","SPY","TLT"]);
});

test("matching private AAPL levels complete the portfolio on the exact public date grid and calendar",async()=>{
  const pack = await publicHistory();
  const spy = pack.rows.filter(r=>r.assetId==="SPY");
  const input = ["Date,Total Return Index",...spy.map((row,i)=>row.date+","+(100+i/13))].join("\n");
  const local = await privateHistory(input,{closures:spy[0].closedDates!.join("|")});
  const combined = mergeHistorySources(pack,local);
  const portfolio = [{asset:"SPY",weight:0.5},{asset:"GLD",weight:0.3},{asset:"AAPL",weight:0.2}];
  const holdings = portfolio.map(h=>({assetId:h.asset,rawWeight:h.weight}));
  const result = analyzePortfolioForDisplay(holdings,combined.rows);
  assert.ok(result.status==="OK" && result.history.status==="OK");
  const coverage = registryCoverage(portfolio,combined.rows,result.history);
  assert.equal(coverage.common?.count,731);
  assert.equal(coverage.alignedValuations,253);
  assert.equal(coverage.estimationReturns,252);
  const differentCalendar = await privateHistory(input,{calendar:"EVERY_DAY"});
  const variant = mergeHistorySources(pack,differentCalendar);
  const blocked = analyzePortfolioForDisplay(holdings,variant.rows);
  assert.ok(blocked.status==="OK" && blocked.history.status==="OK" && blocked.history.path.status==="OK");
  assert.equal(blocked.history.covariance.status,"UNAVAILABLE");
  // An overlap or eligible path does not create annualized risk.
  assert.equal(registryCoverage(portfolio,variant.rows,blocked.history).estimationReturns,0);
});

test("conflicting revisions are retained inactive; source selection, deletion and duplicate imports are atomic",async()=>{
  const original = await privateHistory();
  const later = await privateHistory(table.replace("95","97"),{source:"Other source",reference:"Private licensed TRI"});
  const updated = mergeHistorySources(original,later);
  const options = historySourceOptions(updated);
  assert.deepEqual(options.map(s=>s.active),[true,false]);
  assert.deepEqual(updated.rows.map(r=>r.value),[90,95]);
  assert.equal(mergeHistorySources(updated,later).registry?.length,2);
  const selected = selectHistorySource(updated,"AAPL",options[1].id);
  assert.deepEqual(selected.rows.map(r=>r.value),[90,97]);
  assert.equal(selected.receipt?.sha256,later.receipt?.sha256);
  const removed = removeHistorySource(selected,"AAPL",options[1].id)!;
  assert.deepEqual(removed.rows,[]);
  assert.equal(removed.registry?.length,1);
  assert.deepEqual(selectHistorySource(removed,"AAPL",options[0].id).rows.map(r=>r.value),[90,95]);
  assert.throws(()=>selectHistorySource(removed,"OTHER",options[0].id));
  assert.equal(removeHistorySource(removed,"AAPL",options[0].id),null);
  const alias = await privateHistory(table,{asset:"ALIAS",providerId:"different"});
  assert.throws(()=>mergeHistorySources(updated,alias),/duplicate_instrument/);
  assert.equal(updated.registry?.length,2);
});

test("mixed market and synthetic inputs remain distinct; budgets include inactive alternatives",async()=>{
  const local = await privateHistory();
  const synthetic = await privateHistory(table.replace("95","96"),{asset:"TEST",providerId:"TEST",synthetic:true});
  const mixed = mergeHistorySources(local,synthetic);
  assert.equal(mixedHistoryNature(mixed.rows),true);
  assert.equal(mixedHistoryNature(synthetic.rows),false);
  assert.equal(mixedHistoryNature(synthetic.rows.concat([{...local.rows[0],source:"EXPLICIT_NOMINAL_CASH_ASSUMPTION",assetId:"CASH.USD",value:1}])),false);
  assert.equal(evidenceAtCutoff(mixed.rows,"2026-11-27").eligible.length,2);
  const large = {...synthetic,receipt:{...synthetic.receipt!,inputs:synthetic.receipt!.inputs!.map(input=>({...input,bytes:MAX_HISTORY_BYTES}))}};
  assert.throws(()=>mergeHistorySources(local,large),/limits/);
  const tooManyRows = {...synthetic,rows:Array.from({length:MAX_HISTORY_ROWS},()=>synthetic.rows[0])};
  assert.throws(()=>mergeHistorySources(local,tooManyRows),/limits/);
  assert.equal(local.rows.length,2);
});

test("an explicit common horizon excludes only endpoints, preserves all active capital and never repairs a gap",async()=>{
  const base=(await privateHistory()).rows[0];
  const rows=(assetId:string,dates:string[],closures:string[]=[])=>dates.map(date=>({...base,assetId,date,closedDates:closures}));
  const dates=["2026-01-02","2026-01-05","2026-01-06","2026-01-07","2026-01-08"];
  const long=rows("A",dates,["2026-01-01","2026-01-19"]);
  const short=rows("B",dates.slice(1,4));
  const overlap=sharedHistoryHorizon([...long,...short],["A","B"]);
  assert.ok(overlap);
  assert.deepEqual([overlap.start,overlap.end,overlap.boundaryRows,overlap.mismatchedInside],["2026-01-05","2026-01-07",2,false]);
  assert.deepEqual({...overlap.excludedByAsset},{A:2,B:0});
  assert.deepEqual(overlap.rows.map(r=>r.date),dates.slice(1,4).concat(dates.slice(1,4)));
  assert.ok(overlap.rows.every(r=>!r.closedDates?.length));
  assert.equal(long[0].closedDates?.length,2);
  assert.equal(sharedHistoryHorizon([...long,...short],["A","B","C"]),null);
  const gapped=sharedHistoryHorizon([...long,...short.filter((_,i)=>i!==1)],["A","B"]);
  assert.ok(gapped?.mismatchedInside);
  assert.ok(gapped.rows.some(r=>r.assetId==="A" && r.date==="2026-01-06"));
  assert.equal(sharedHistoryHorizon([...long,...rows("B",dates)],["A","B"]),null);
});

test("a translated public SPY listing retains native edition, independent FX document and acquisition",async()=>{
  const pack = await publicHistory();
  const early = new Set(["2024-07-03","2024-11-29","2024-12-24","2025-07-03","2025-11-28","2025-12-24","2026-11-27"]);
  const ny = new Intl.DateTimeFormat("en-GB",{timeZone:"America/New_York",hour:"numeric",hourCycle:"h23"});
  const table = ["Date,Valuation UTC,FX UTC,EUR_per_USD"];
  for (const row of pack.rows.filter(r=>r.assetId==="SPY")) {
    const localHour = early.has(row.date)?13:16;
    const offset = 12 - Number(ny.format(new Date(row.date+"T12:00:00Z")));
    const instant = row.date+"T"+(localHour+offset)+":00:00Z";
    table.push([row.date,instant,instant,"0.95"].join(","));
  }
  const fx = bytes(table.join("\n"));
  const spyIdentity=pack.receipt!.identities.SPY;
  const broker={provider:"IBKR",providerId:"100",conid:"100",isin:spyIdentity.isin!,ticker:"SPY",exchange:"ARCX",assetClass:"ETF",multiplier:"1",currency:"USD"};
  const transformed = await collectLocalSeries(null,bytes(""),"FILE",{...entry,asset:"IBKR.100",publicNative:{dataset:pack,series:"SPY"},
    reportingCurrency:"EUR",fx:{mode:"rates",source:"Licensed FX fixture",methodology:"Observed synchronous closing fixes",acquired:"2026-12-01",
      confirmed:true,rates:fx,input:"FILE"}},broker,stamp,"SPY FX");
  const registry = mergeHistorySources(pack,transformed);
  const versions = historySourceOptions(registry).filter(item=>item.asset==="SPY");
  assert.deepEqual(versions.map(e=>e.active),[true,false]);
  assert.equal(versions[1].identity.fx?.rateField,"EUR_per_USD");
  assert.deepEqual(versions[1].limitations,["DISTRIBUTION_CHECK_UNRESOLVED"]);
  assert.equal(versions[1].publicSource?.edition,pack.receipt?.publicSource?.edition);
  assert.equal(versions[1].inputs[0].fx?.sha256?.length,64);
  assert.notEqual(versions[1].inputs[0].fx?.sha256,versions[1].sha256);
  const chosen=selectHistorySource(registry,"SPY",versions[1].id);
  assert.equal(chosen.receipt?.publicSource,undefined);
  assert.equal(chosen.receipt?.sha256,null);
  assert.equal(chosen.rows.find(r=>r.assetId==="SPY")!.value,pack.rows.find(r=>r.assetId==="SPY")!.value*0.95);
  assert.equal(chosen.rows.find(r=>r.assetId==="GLD")!.currency,"USD");
  const removed = removeHistorySource(chosen,"SPY",versions[0].id)!;
  assert.ok(removed.rows.some(row=>row.assetId==="SPY" && row.currency==="EUR"));
});

test("the same source bytes can give two different explicitly interpreted date grids",async()=>{
  const text="Date,Total Return Index\n01/02/2026,100\n02/03/2026,101";
  const first=await privateHistory(text,{dateOrder:"DMY"});
  const other=await privateHistory(text,{dateOrder:"MDY"});
  const merged=mergeHistorySources(first,other);
  assert.equal(merged.registry?.length,2);
  assert.equal(merged.rows[0].date,"2026-02-01");
  const alternate=selectHistorySource(merged,"AAPL",merged.registry![1].id);
  assert.equal(alternate.rows[0].date,"2026-01-02");
  assert.equal(alternate.receipt?.sha256,first.receipt?.sha256);
});

test("position matching respects the guided declaration, explicit advanced aliases and the authenticated public listing",async()=>{
  const unsupported={provider:"IBKR",providerId:"",conid:"",isin:"",ticker:"OTHER",exchange:"",assetClass:"Stock",multiplier:"1",currency:"USD"};
  const aapl=(await privateHistory(table,{isin:"",exchange:""}));
  const guided=historySourceOptions(aapl)[0];
  assert.equal(registryPositionMatch("AAPL",undefined,guided),true);
  assert.equal(registryPositionMatch("OTHER",unsupported,guided),false);
  assert.equal(registryPositionMatch("OTHER",undefined,guided),false);
  // A local holder of an opaque advanced series can explicitly match it with corroborating or
  // incomplete identity fields. A conflicting ISIN or native currency always blocks that choice.
  const advanced={...aapl,name:"ETFIQ.csv",receipt:{...aapl.receipt!,inputs:aapl.receipt!.inputs!.map(input=>({...input,scope:undefined}))}};
  advanced.receipt.identities={AAPL:{isin:entry.isin,exchange:entry.exchange,quote_currency:"USD"}};
  const item=historySourceOptions(advanced)[0];
  assert.equal(item.publicSource,undefined);
  assert.equal(registryPositionMatch("IBKR.100",{...unsupported,conid:"100",isin:entry.isin,exchange:entry.exchange,ticker:"AAPL"},item),true);
  assert.equal(registryPositionMatch("AAPL",{...unsupported,isin:"US78462F1030"},item),false);
  assert.equal(registryPositionMatch("AAPL",{...unsupported,currency:"EUR"},item),false);
  const original=historySourceOptions(await publicHistory()).find(source=>source.asset==="SPY")!;
  assert.equal(registryPositionMatch("OTHER",unsupported,original),false);
  assert.equal(registryPositionMatch("IBKR.100",{...unsupported,ticker:"SPY",conid:"100",isin:original.identity.isin!,exchange:"NYSE Arca"},original),true);
  assert.equal(registryPositionMatch("SPY",undefined,original),true);
});
