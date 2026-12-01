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
