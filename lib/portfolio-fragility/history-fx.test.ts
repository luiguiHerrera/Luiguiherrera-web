import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { importSeriesColumns, collectLocalSeries, SeriesInputError, type SeriesEntry } from "./history-series.ts";
import { historicalCurrencyIssue, unambiguousLinks, localVintageAtCutoff, evidenceAtCutoff, readHistoricalFile } from "./history-admission.ts";
import { matchesPublicClosingInstant, type FxDeclaration } from "./history-fx.ts";
import { decodePublicHistory, PUBLIC_PACK_SHA256 } from "./public-history.ts";
import { addNominalCash } from "./nominal-cash.ts";

const bytes=(text:string)=>new TextEncoder().encode(text).buffer;
const sha=(text:string)=>createHash("sha256").update(text).digest("hex");
const native="Date,Total Return Index\n2026-01-05,100\n2026-01-06,110";
const rates="Date,Valuation UTC,FX UTC,EUR_per_USD\n2026-01-05,2026-01-05T21:00:00Z,2026-01-05T21:00:00Z,0.8\n2026-01-06,2026-01-06T21:00:00Z,2026-01-06T21:00:00Z,0.75";
const position={provider:"IBKR",providerId:"",conid:"",isin:"US78462F1030",ticker:"SPY",exchange:"ARCX",assetClass:"ETF",multiplier:"1",currency:"USD"};
const entry:SeriesEntry={asset:"SPY",providerId:"SPY.ARCX",source:"Private user-supplied levels",reference:"SYNTHETIC market-price gross field",
  quoteCurrency:"USD",reportingCurrency:"EUR",currency:"USD",isin:position.isin,conid:"",exchange:"ARCX",acquired:"2026-01-07",
  calendar:"WEEKDAYS",closures:"",dateOrder:"ISO",decimal:"dot",synthetic:true,confirmed:true};
const fx:FxDeclaration={mode:"rates",source:"SYNTHETIC rates",methodology:"Same-instant unhedged translation",
  acquired:"2026-01-09",confirmed:true,rates:bytes(rates),input:"PASTED_UTF8",synthetic:true};
const guided={...entry,fx};
const withCode=(code:string)=>(error:unknown)=>error instanceof SeriesInputError && error.code===code;

test("A03 reproducer admits documented EUR levels and synchronous FX, rejecting unsupported relabels at both entrances",()=>{
  assert.throws(()=>importSeriesColumns(native,entry,position),withCode("currency"));
  assert.throws(()=>importSeriesColumns(native,{...entry,currency:"EUR"},position),withCode("currency"));
  const direct=importSeriesColumns(native,guided,position);
  assert.deepEqual(direct.rows.map(r=>[r.currency,r.value]),[["EUR",80],["EUR",82.5]]);
  assert.equal(direct.identity.quote_currency,"USD");
  assert.equal(direct.identity.fx?.direction,"MULTIPLY");
  assert.equal(historicalCurrencyIssue(position,direct.rows[0],direct.identity,"EUR"),null);
  const inverse=importSeriesColumns(native,{...entry,fx:{...fx,rates:bytes(rates.replace("EUR_per_USD","USD_per_EUR").replace(",0.8\n",",1.25\n").replace(",0.75",",2"))}},position);
  assert.deepEqual(inverse.rows.map(r=>r.value),[80,55]);
  assert.equal(inverse.identity.fx?.direction,"DIVIDE");
  const converted=native.replace(",100",",80").replace(",110",",82.5");
  const provider=importSeriesColumns(converted,{...entry,currency:"EUR",fx:{...fx,mode:"provider",rates:undefined}},position);
  assert.deepEqual(provider.rows,direct.rows);
  assert.equal(provider.identity.fx?.method,"PROVIDER_TRANSLATED");
  assert.deepEqual([...unambiguousLinks([["IBKR.SPY",position]],provider.rows,{SPY:provider.identity})],[["IBKR.SPY","SPY"]]);
  assert.throws(()=>importSeriesColumns(converted,{...entry,currency:"EUR",fx:{...fx,mode:"provider",methodology:"",rates:undefined}},position),withCode("fx"));
  assert.throws(()=>importSeriesColumns(native,{...guided,quoteCurrency:"CHF"},position),withCode("identity"));
  const advanced=readHistoricalFile("date,asset,value,currency,return_basis,quote_currency\n2026-01-05,SPY,80,EUR,TOTAL_RETURN,USD",false);
  assert.equal(historicalCurrencyIssue(position,advanced.rows[0],advanced.identities.SPY,"EUR"),"UNDOCUMENTED_CONVERSION");
  assert.equal(historicalCurrencyIssue(position,{...direct.rows[0],currency:"USD"},direct.identity,"EUR"),"FX_REQUIRED");
});
test("an explicit hypothetical reporting currency requires a documented listing denomination for advanced and guided input",()=>{
  const text="date,asset,value,currency,return_basis\n2026-01-05,SPY,80,EUR,TOTAL_RETURN";
  const bare=readHistoricalFile(text,false).rows[0];
  assert.equal(historicalCurrencyIssue(undefined,bare,undefined,"EUR"),"LISTING_CURRENCY_UNDECLARED");
  assert.equal(historicalCurrencyIssue(undefined,bare,undefined,""),null);
  assert.equal(historicalCurrencyIssue(undefined,bare,{quote_currency:"USD"},"EUR"),"UNDOCUMENTED_CONVERSION");
  assert.equal(historicalCurrencyIssue(undefined,bare,{quote_currency:"EUR"},"EUR"),null);
  const known={...bare,currency:"USD"};
  assert.equal(historicalCurrencyIssue(undefined,known,{quote_currency:"USD"},"EUR"),"FX_REQUIRED");
  assert.throws(()=>importSeriesColumns(native,{...entry,currency:"EUR",quoteCurrency:undefined}),withCode("currency"));
  assert.equal(importSeriesColumns(native,{...entry,currency:"EUR",quoteCurrency:"EUR"}).identity.quote_currency,"EUR");
  const legacy=importSeriesColumns(native,{...entry,currency:"EUR",quoteCurrency:undefined,reportingCurrency:undefined});
  assert.equal(legacy.rows.length,2);
  assert.equal(legacy.identity.quote_currency,undefined);
  assert.equal(historicalCurrencyIssue(undefined,legacy.rows[0],legacy.identity,"EUR"),"LISTING_CURRENCY_UNDECLARED");
});
test("no carry, repeated dates, extra fixing, opaque pair, future tick, unrepresentable result or missing authorization is admitted",()=>{
  for (const [invalid,code] of [
    [rates.split("\n").slice(0,2).join("\n"),"fx_grid"],[rates+"\n"+rates.split("\n")[1],"fx_grid"],
    [rates.replace("EUR_per_USD","GBP_per_USD"),"fx"],[rates.replace("EUR_per_USD","EUR/USD"),"fx"],
    [rates.replace("21:00:00Z,0.75","21:00:01Z,0.75"),"fx_time"],[rates.replace("21:00:00Z,0.8","20:59:59Z,0.8"),"fx_time"],
    [rates.replaceAll("2026-01-06T","2026-01-07T"),"fx_time"],[rates.replace("0.75","0"),"fx"],
    [rates.replace("0.75","1e309"),"fx"],[rates.replace("0.75","1e308"),"value"],
    [rates.replace("0.75","1e-500"),"fx"],[rates.replaceAll("2026-01-06","2026-01-07"),"fx_grid"],
  ]) assert.throws(()=>importSeriesColumns(native,{...entry,fx:{...fx,rates:bytes(invalid)}},position),withCode(code),invalid);
  for (const override of [{acquired:"2099-01-01"},{acquired:"2026-01-05"},{source:""},{confirmed:false},{methodology:"EUR-hedged share class"},{methodology:"constant FX rate across all dates"}]) {
    assert.throws(()=>importSeriesColumns(native,{...entry,fx:{...fx,...override}},position),withCode("fx"));
  }
  assert.throws(()=>importSeriesColumns(native,{...guided,acquired:""},position),withCode("fx"));
});
test("keeps the original level and FX byte hashes, source, times, acquisition vintages and eligible dates separate",async()=>{
  const marked="\uFEFF"+rates;
  const ds=await collectLocalSeries(null,bytes(native),"FILE",{...entry,fx:{...fx,rates:bytes(marked)}},position,"2026-01-11T00:00:00Z","Private");
  assert.equal(ds.receipt?.sha256,null);
  const proof=ds.receipt!.inputs![0];
  assert.equal(proof.sha256,sha(native)); assert.equal(proof.fx?.sha256,sha(marked)); assert.equal(proof.fx?.bytes,bytes(marked).byteLength);
  assert.deepEqual([proof.quoteCurrency,proof.inputCurrency,proof.reportingCurrency],["USD","USD","EUR"]);
  assert.equal(proof.fx?.valuationClock,"DECLARED_BY_USER");
  assert.equal(localVintageAtCutoff(ds.receipt,["SPY"],"2026-01-07").blocked.get("SPY"),"2026-01-09");
  assert.equal(localVintageAtCutoff(ds.receipt,["SPY"],"2026-01-09").blocked.size,0);
  assert.deepEqual(evidenceAtCutoff(ds.rows,"2026-01-05").eligible.map(row=>row.value),[80]);
});
test("foreign cash requires actual cash-return evidence and historical FX with an explicit interest declaration",()=>{
  const cash={...entry,asset:"CASH.USD",providerId:"cashUSD",isin:"",exchange:""};
  assert.throws(()=>importSeriesColumns(native,cash),withCode("currency"));
  assert.throws(()=>importSeriesColumns(native,{...cash,fx}),withCode("evidence"));
  const translated=importSeriesColumns(native.replace(",110",",100"),{...cash,fx,cashTermsConfirmed:true});
  assert.deepEqual(translated.rows.map(r=>r.value),[80,75]);
  assert.equal(historicalCurrencyIssue(undefined,translated.rows[0],undefined,"EUR"),"UNDOCUMENTED_CONVERSION");
  assert.equal(historicalCurrencyIssue(undefined,translated.rows[0],translated.identity,"EUR"),null);
  // An unrelated portfolio's snapshot FX and flat EUR cash carry no historical USD evidence.
  assert.deepEqual(addNominalCash(translated.rows,["CASH.USD"],"CASH.USD","EUR",true),translated.rows);
});
test("loaded public levels are reused without a second file, original bytes and per-session NY close are preserved",async()=>{
  const binary=await readFile(new URL("../../public/pfl/etfiq-tri-2026-11-30.json",import.meta.url));
  const pack=await decodePublicHistory(Uint8Array.from(binary).buffer,"2026-12-01T10:00:00Z");
  const rows=pack.rows.filter(r=>r.assetId==="SPY");
  const lines=rows.map(row=>{
    // Try the four possible UTC times rather than assuming a fixed offset or inventing a missing FX fixing.
    const times=["17","18","20","21"].map(h=>row.date+"T"+h+":00:00Z");
    const closing=times.find(utc=>matchesPublicClosingInstant(row.date,utc));
    assert.ok(closing);
    return [row.date,closing,closing,0.875].join(",");
  });
  const doc=["Date,Valuation UTC,FX UTC,EUR_per_USD",...lines].join("\n");
  const publicNative={dataset:pack,series:"SPY"};
  const fxInput={...fx,acquired:"2026-12-01",rates:bytes(doc)};
  const translated=await collectLocalSeries(null,bytes(""),"PASTED_UTF8",{...entry,asset:"IBKR.100",publicNative,fx:fxInput},position,"2026-12-01T10:00:00Z","Local FX");
  assert.equal(translated.rows.length,731);
  assert.equal(translated.rows[0].assetId,"SPY");
  assert.equal(translated.rows[0].value,rows[0].value*0.875);
  assert.equal(translated.receipt?.inputs?.[0].sha256,PUBLIC_PACK_SHA256);
  assert.equal(translated.receipt?.inputs?.[0].nativePublic?.publisher,"ETFIQ");
  assert.equal(translated.receipt?.inputs?.[0].fx?.sha256,sha(doc));
  assert.equal(translated.receipt?.inputs?.[0].fx?.valuationClock,"ETFIQ_US_EQUITY_CLOSE_2024_2026");
  assert.ok(matchesPublicClosingInstant("2026-11-27","2026-11-27T18:00:00Z"));
  assert.ok(matchesPublicClosingInstant("2024-07-03","2024-07-03T17:00:00Z"));
  assert.ok(matchesPublicClosingInstant("2026-07-06","2026-07-06T20:00:00Z"));
  assert.ok(matchesPublicClosingInstant("2026-11-30","2026-11-30T21:00:00Z"));
  assert.ok(!matchesPublicClosingInstant("2026-11-27","2026-11-27T21:00:00Z"));
  const wrongClosing=doc.replaceAll("2026-11-27T18:00:00Z","2026-11-27T21:00:00Z");
  await assert.rejects(collectLocalSeries(null,bytes(""),"FILE",{...entry,publicNative,fx:{...fxInput,rates:bytes(wrongClosing)}},position,"2026-12-01T10:00:00Z","Local FX"),withCode("fx_time"));
  await assert.rejects(collectLocalSeries(null,bytes(""),"FILE",{...entry,publicNative,fx:fxInput},{...position,currency:"JPY"},"2026-12-01T10:00:00Z","Local FX"),withCode("identity"));
});
