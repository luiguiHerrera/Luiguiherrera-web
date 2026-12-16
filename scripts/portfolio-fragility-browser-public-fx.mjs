import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile, writeFile} from "node:fs/promises";
import {snapshot, applyMap, covered, activateSource, end} from "./portfolio-fragility-browser-history.mjs";
import {statement, records, auditPanel, privateSourceReference} from "./portfolio-fragility-browser-integrity.mjs";

// A fixed published binary provides market levels. Every account value and FX rate in this journey is synthetic.
const early = new Set(["2024-07-03","2024-11-29","2024-12-24","2025-07-03","2025-11-28","2025-12-24","2026-11-27"]);
function closingUtc(date) {
  const hourInNewYork=Number(new Intl.DateTimeFormat("en-GB",{timeZone:"America/New_York",hour:"2-digit",hourCycle:"h23"})
    .format(new Date(date+"T12:00:00Z")));
  return date+"T"+String((early.has(date)?13:16)+(12-hourInNewYork))+":00:00Z";
}
const hash=data=>createHash("sha256").update(data).digest("hex");
export async function publicFxJourney(page,{exportCsv,capturePrefix}) {
  const saved=await readFile(new URL("../public/pfl/etfiq-tri-2026-11-30.json",import.meta.url));
  const pack=JSON.parse(saved);
  const statementEUR=statement("SPY",["Base Currency Exchange Rate,Header,Currency,Rate","Base Currency Exchange Rate,Data,USD,0.9"],"230","180")
    .replace("Base Currency,USD","Base Currency,EUR").replace("Ending Cash,USD","Ending Cash,EUR")
    .replace(",NYSE",",ARCA").replace("November 27, 2026","December 1, 2026");
  await snapshot(page,statementEUR,"SYNTHETIC-EUR-public-levels.csv");
  await page.locator("[data-pfl-public-history-load]").press("Enter");
  await page.locator('[data-pfl-public-vintage="eligible"]').waitFor();
  await applyMap(page,[["SPY","SPY"],["CASH.EUR","__NOMINAL__"]]);
  await page.locator('[data-pfl-module="risk"]').press("Enter");
  const table=page.locator('[data-pfl-table="pfl-risk-contributions"]');
  assert.equal(await table.count(),0,"native USD levels escaped the EUR risk gate");
  await page.locator('[data-pfl-module="history-import"]').press("Enter");
  const form=page.locator("[data-pfl-guided-history]");
  if(await form.getAttribute("open")===null) await form.locator(":scope > summary").press("Enter");
  await form.locator("#pfl-series-position").selectOption("SPY");
  await form.locator("#pfl-series-native-source").selectOption("public");
  assert.equal(await form.locator("#pfl-series-file").count(),0,"public levels should not be requested again");
  const fixings=pack.dates.map((date,i)=>[date,closingUtc(date),closingUtc(date),0.9+0.001*(i%9)].join(","));
  const body=["Date,Valuation UTC,FX UTC,EUR_per_USD",...fixings].join("\n");
  const file=content=>({name:"SYNTHETIC-private-fx.csv",mimeType:"text/csv",buffer:Buffer.from(content)});
  await form.locator("#pfl-series-fx-source").fill("SYNTHETIC acceptance rates");
  await form.locator("#pfl-series-fx-reference").fill(privateSourceReference);
  await form.locator("#pfl-series-fx-acquired").fill("2026-12-01");
  await form.locator("#pfl-series-fx-confirm").check();
  await form.locator("#pfl-series-fx-synthetic").check();
  await form.locator("#pfl-series-confirm").check();
  const wrong=body.replaceAll("2026-11-27T18:00:00Z","2026-11-27T21:00:00Z");
  assert.notEqual(body,wrong,"the corpus must exercise the early close");
  await form.locator("#pfl-series-fx-file").setInputFiles(file(wrong));
  await form.locator("#pfl-series-apply").press("Enter");
  await form.locator('[data-pfl-guided-status="fx_time"]').waitFor();
  await form.locator("#pfl-series-fx-file").setInputFiles(file(body));
  await form.locator("#pfl-series-apply").press("Enter");
  await form.locator('[data-pfl-guided-status="saved"]').waitFor();
  await activateSource(page,"SPY",hash(body).slice(0,8));
  await applyMap(page,[["SPY","SPY"],["CASH.EUR","__NOMINAL__"]]);
  await covered(page,1);
  await page.locator('[data-pfl-module="risk"]').press("Enter");
  const csv=await exportCsv(page,table,"pfl-risk-contributions",true);
  const spy=records(csv).find(row=>Object.values(row)[0]==="SPY");
  assert.equal(spy.pfl_currency,"EUR");
  const proof=JSON.parse(spy.pfl_series_evidence);
  const input=proof.source_inputs.find(item=>item.assets.includes("SPY"));
  assert.equal(input.sha256,hash(saved));
  assert.equal(input.fx.sha256,hash(body));
  assert.equal(input.nativePublic.license,pack.license);
  assert.equal(input.fx.valuationClock,"ETFIQ_US_EQUITY_CLOSE_2024_2026");
  assert.equal(input.fx.synthetic,true);
  // Cross-check the browser export against an independent return-factor composition.
  const native=pack.series.find(s=>s.ticker==="SPY").tri;
  const returns=native.slice(1).map((value,i)=>value/native[i]*((0.9+0.001*((i+1)%9))/(0.9+0.001*(i%9)))-1).slice(-252);
  const mean=returns.reduce((a,b)=>a+b)/returns.length;
  const annual=100*Math.sqrt(252*returns.reduce((total,x)=>total+(x-mean)**2,0)/(returns.length-1));
  assert.ok(Math.abs(Number(Object.values(spy)[2])-annual)<1e-8);
  const audit=await auditPanel(page,"public-native-levels-private-fx");
  if(capturePrefix) {
    await page.locator("#risk").screenshot({path:capturePrefix+"-public-private-fx.png"});
    await writeFile(capturePrefix+"-public-private-fx-SYNTHETIC.csv",csv);
  }
  await end(page);
  return audit;
}
