import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { collectLocalSeries, importSeriesColumns, SeriesInputError, type SeriesEntry } from "./history-series.ts";
import { evidenceAtCutoff, readHistoricalFile } from "./history-admission.ts";
import { analyzePortfolioForDisplay } from "./analysis-view.ts";
const entry:SeriesEntry={asset:"ABC",source:"SYNTHETIC sample house",reference:"SYNTHETIC · field manual v1",currency:"USD",providerId:"sample/abc/tri",
  isin:"",exchange:"",conid:"",acquired:"",dateOrder:"ISO",decimal:"dot",calendar:"WEEKDAYS",closures:"",confirmed:true,synthetic:true};
const table="Date,Total Return Index\n2026-01-05,102.23\n2026-01-01,100.12345678901234\n2026-01-02,101\n";
const encode=(s:string)=>new TextEncoder().encode(s).buffer;
test("guided local series accepts the documented two-column levels the advanced legacy schema rejects",()=>{
  assert.throws(()=>readHistoricalFile(table,false));
  const {rows}=importSeriesColumns(table,entry);
  assert.deepEqual(rows.map(r=>r.date),["2026-01-01","2026-01-02","2026-01-05"]);
  assert.deepEqual(rows.map(r=>r.value),[100.12345678901234,101,102.23]);
  assert.equal(rows[0].returnBasis,"TOTAL_RETURN");
  assert.match(rows[0].source,/SYNTHETIC/);
  const clipped=evidenceAtCutoff(rows,"2026-01-02");
  assert.equal(clipped.excluded,1); assert.equal(clipped.eligible.length,2);
});
test("date and decimal formats are explicit, with no price, date or missing-value substitution",()=>{
  const text='Índice de retorno total;Fecha\n"100,25";01/02/2026\n"100,00";31/01/2026';
  assert.deepEqual(importSeriesColumns(text,{...entry,dateOrder:"DMY",decimal:"comma",calendar:""}).rows.map(r=>[r.date,r.value,r.frequency]),
    [["2026-01-31",100,undefined],["2026-02-01",100.25,undefined]]);
  for (const bad of [table.replace("2026-01-05","2026-01-02"),table.replace("102.23",""),table.replace("102.23","0"),table.replace("102.23","1e-500"),table.replace("102.23","1e500"),
    table.replace("2026-01-01","2026-02-31"),table.replace("102.23","=0+100")]) assert.throws(()=>importSeriesColumns(bad,entry),SeriesInputError);
  for(const name of ["Close","ADJUSTED_LAST","Adj Close","NAV","Total Return (%)","Account Total Return","TWR","Market Value","RI (%)","Total Return Price Index"]){
    assert.throws(()=>importSeriesColumns(table.replace("Total Return Index",name),entry),SeriesInputError,name);
  }
  assert.throws(()=>importSeriesColumns(table,{...entry,confirmed:false}));
  assert.throws(()=>importSeriesColumns(table,{...entry,acquired:"2025-01-01"}));
});
test("mapping preserves instrument identity and refuses conflicts, source-native profiles and unknown conventions",()=>{
  const position={provider:"IBKR",providerId:"",conid:"100",isin:"US4642874329",ticker:"ABC",exchange:"ARCX",assetClass:"ETF",multiplier:"1",currency:"USD"};
  assert.equal(importSeriesColumns(table,{...entry,conid:"100"},position).identity.conid,"100");
  assert.throws(()=>importSeriesColumns(table,{...entry,conid:"101"},position));
  assert.throws(()=>importSeriesColumns(table,{...entry,currency:"EUR"},position));
  assert.throws(()=>importSeriesColumns(table,{...entry,source:"Yahoo Adjusted Close"},position));
  assert.throws(()=>importSeriesColumns(table,entry,{...position,assetClass:"cryptocurrency"}));
  assert.throws(()=>importSeriesColumns(table,{...entry,calendar:"",closures:"2026-01-30"}));
});
test("files append atomically with original byte hashes, stable evidence, analysis cutoff and collision controls",async()=>{
  const stamp="2026-02-02T00:00:00Z";
  const first=await collectLocalSeries(null,encode("\uFEFF"+table),"FILE",entry,undefined,stamp,"Local");
  const next=table.replace("102.23","105.01");
  const second=await collectLocalSeries(first,encode(next),"PASTED_UTF8",{...entry,asset:"DEF",providerId:"sample/def/tri"},undefined,stamp,"Local");
  assert.equal(first.rows.length,3); assert.equal(second.rows.length,6);assert.equal(second.receipt?.sha256,null);
  assert.deepEqual(second.receipt?.inputs?.map(r=>r.sha256),["\uFEFF"+table,next].map(s=>createHash("sha256").update(s).digest("hex")));
  assert.deepEqual(second.receipt?.inputs?.map(r=>r.input),["FILE","PASTED_UTF8"]);
  const holdings=[{assetId:"ABC",rawWeight:1},{assetId:"DEF",rawWeight:1}];
  const result=analyzePortfolioForDisplay(holdings,evidenceAtCutoff(second.rows,"2026-01-02").eligible);
  assert.equal(result.status,"OK"); if(result.status==="OK"){assert.equal(result.history?.status,"OK"); if(result.history?.status==="OK")assert.equal(result.history.dates.at(-1),"2026-01-02");}
  await assert.rejects(collectLocalSeries(first,encode(next),"FILE",entry,undefined,stamp,"Local"));
  await assert.rejects(collectLocalSeries(first,encode("\uFEFF"+table),"FILE",{...entry,asset:"DEF",providerId:"another"},undefined,stamp,"Local"));
  await assert.rejects(collectLocalSeries(first,encode(next),"FILE",{...entry,asset:"DEF"},undefined,stamp,"Local"));
});

test("guided and advanced imports share the ambiguity gate for a BTC ticker and distinguish a listed trust from spot",async()=>{
  const {incompatibleNativeSource}=await import("./history-admission.ts");
  const {rows}=importSeriesColumns(table,{...entry,asset:"other"});
  const spotRow={...rows[0],assetId:"BTC",source:"Private local generic service",provenance:"User-labelled weekday index"};
  assert.equal(incompatibleNativeSource(spotRow),"AMBIGUOUS_SPOT_OR_LISTED_PRODUCT");
  assert.throws(()=>importSeriesColumns(table,{...entry,asset:"BTC"}),(e:unknown)=>e instanceof SeriesInputError && e.code==="identity");
  assert.equal(incompatibleNativeSource({...spotRow,assetId:"ETH-USD"}),"UNQUALIFIED_SPOT_GRID");
  assert.equal(incompatibleNativeSource({...spotRow,assetId:"CUSTOM"},undefined,undefined,"ETH-USD"),"UNQUALIFIED_SPOT_GRID");
  assert.equal(incompatibleNativeSource({...spotRow,assetId:"CUSTOM"},undefined,undefined,"ETH"),"AMBIGUOUS_SPOT_OR_LISTED_PRODUCT");
  // Grayscale Bitcoin Mini Trust ETF shares have ticker BTC on NYSE Arca, separately from bitcoin spot.
  const listed={isin:"US3899302075",exchange:"ARCX",asset_class:"ETF",provider_id:"BTC.ARCX"};
  const csv="date,asset,value,currency,return_basis,isin,exchange,asset_class,provider_id\n2026-01-02,BTC,100,USD,TOTAL_RETURN,"+
    [listed.isin,listed.exchange,listed.asset_class,listed.provider_id].join(",");
  const advanced=readHistoricalFile(csv,false);
  assert.equal(incompatibleNativeSource(advanced.rows[0],undefined,advanced.identities.BTC),null);
  const local=importSeriesColumns(table,{...entry,asset:"BTC",assetClass:"ETF",isin:listed.isin,exchange:listed.exchange,providerId:listed.provider_id});
  assert.equal(incompatibleNativeSource(local.rows[0],undefined,local.identity),null);
  assert.equal(incompatibleNativeSource(advanced.rows[0],undefined,{...listed,asset_class:"Crypto"}),"UNQUALIFIED_SPOT_GRID");
  assert.equal(incompatibleNativeSource(advanced.rows[0],undefined,{...listed,provider_id:"BTC/USD"}),"UNQUALIFIED_SPOT_GRID");
  assert.equal(incompatibleNativeSource(advanced.rows[0],undefined,{...listed,exchange:"SMART"}),"AMBIGUOUS_SPOT_OR_LISTED_PRODUCT");
});

test("net withholding, NAV return and gross market-price return are distinct field conventions",async()=>{
  const {incompatibleNativeSource}=await import("./history-admission.ts");
  const gross=importSeriesColumns(table.replace("Total Return Index","TOT_RETURN_INDEX_GROSS_DVDS"),entry);
  assert.throws(()=>importSeriesColumns(table.replace("Total Return Index","TOT_RETURN_INDEX_NET_DVDS"),entry));
  assert.equal(incompatibleNativeSource(gross.rows[0]),null);
  for(const reference of ["TOT_RETURN_INDEX_NET_DVDS","net-of-tax return","NAV-based TRI","Total Return Index (NAV)","Retorno total sobre valor liquidativo"]){
    assert.throws(()=>importSeriesColumns(table,{...entry,reference}), (e:unknown)=>e instanceof SeriesInputError && e.code==="basis");
    const advanced=readHistoricalFile("date,asset,value,currency,return_basis,provenance\n2026-01-02,ABC,100,USD,TOTAL_RETURN,"+reference,false);
    assert.equal(incompatibleNativeSource(advanced.rows[0]),"INCOMPATIBLE_RETURN_CONVENTION",reference);
  }
});
test("local declared acquisition cutoff applies to each input; the date of reading never supplies a vintage",async()=>{
  const {localVintageAtCutoff}=await import("./history-admission.ts");
  const stamp="2026-12-01T10:00:00Z";
  const guided=await collectLocalSeries(null,encode(table),"FILE",{...entry,acquired:"2026-05-04"},undefined,stamp,"demo");
  const {identities}=readHistoricalFile("date,asset,value,currency,return_basis,acquired_at\n2026-01-02,ETF2,120,USD,TOTAL_RETURN,2026-05-05T09:00:00Z",false);
  assert.throws(()=>readHistoricalFile("date,asset,value,currency,return_basis,acquired_at\n2026-06-02,ETF2,120,USD,TOTAL_RETURN,2026-05-05T09:00:00Z",false));
  const known={...guided.receipt!,identities:{...guided.receipt!.identities,...identities}};
  const before=localVintageAtCutoff(known,["ABC","ETF2","NO_DECLARATION"],"2026-05-03");
  assert.deepEqual([...before.blocked].sort(),[["ABC","2026-05-04"],["ETF2","2026-05-05"]]);
  assert.deepEqual(before.unknown,["NO_DECLARATION"]);
  assert.deepEqual([...localVintageAtCutoff(known,["ABC","ETF2"],"2026-05-04").blocked],[["ETF2","2026-05-05"]]);
  assert.equal(localVintageAtCutoff(known,["ABC","ETF2"],"2026-05-05").blocked.size,0);
});
