import assert from "node:assert/strict";
import { test } from "node:test";
import { HISTORICAL_REPLAY_WINDOWS, historicalReplay, type HistoryObservation } from "./engine.ts";
import { offerPortfolioHorizon, replayWithNominalCash } from "./history-scope.ts";
import { registryCoverage } from "./history-registry.ts";
import { addNominalCash } from "./nominal-cash.ts";

const holdings=[{asset:"SPY",weight:0.5},{asset:"AAPL",weight:0.3},{asset:"CASH.USD",weight:0.2}];
const ids=holdings.map(holding=>holding.asset);
function observed(assetId:string, dates:string[]):HistoryObservation[] {
  return dates.map((date,i)=>({assetId,date,value:100+i,currency:"USD",returnBasis:"TOTAL_RETURN",
    frequency:"DAILY",calendar:"WEEKDAYS",source:"SYNTHETIC",provenance:"test"}));
}
function sessions(first:string, count:number) {
  const day=new Date(first+"T00:00:00Z");
  const dates:string[]=[];
  while(dates.length<count) {
    if(day.getUTCDay()!==0 && day.getUTCDay()!==6) dates.push(day.toISOString().slice(0,10));
    day.setUTCDate(day.getUTCDate()+1);
  }
  return dates;
}
test("a confirmed common horizon covers nominal cash on the complete 253-date grid while retaining 731 original SPY values",()=>{
  const dates=sessions("2024-01-02",731);
  const full=[...observed("SPY",dates),...observed("AAPL",dates.slice(-253))];
  assert.equal(addNominalCash(full,ids.slice(0,2),"CASH.USD","USD",true).length,984);
  const offer=offerPortfolioHorizon(full,ids,"USD");
  assert.ok(offer && !offer.mismatchedInside);
  assert.equal(offer.boundaryRows,478);
  assert.equal(offer.rows.length,759);
  assert.equal(offer.rows.filter(row=>row.assetId==="CASH.USD" && row.value===1).length,253);
  assert.equal(registryCoverage(holdings,offer.rows).coveredWeight,1);
  assert.equal(registryCoverage(holdings,full).pendingWeight,0.2);
  assert.equal(offerPortfolioHorizon(full,ids),null);
  const gapped=full.filter(row=>row.assetId!=="AAPL" || row.date!==dates[530]);
  assert.equal(offerPortfolioHorizon(gapped,ids,"USD")?.mismatchedInside,true);
});
test("nominal cash follows the complete requested replay episode and retains internal calendar gaps",()=>{
  const dates=sessions("2020-02-19",43);
  const window=HISTORICAL_REPLAY_WINDOWS.COVID_CRASH;
  const bounded=dates.filter(date=>date<=window.end);
  const full=[...observed("SPY",dates),...observed("AAPL",bounded)];
  const rows=replayWithNominalCash(full,ids,window,"USD");
  const result=historicalReplay(holdings.map(({asset,weight})=>({assetId:asset,rawWeight:weight})),rows,"COVID_CRASH");
  assert.equal(result.status,"OK");
  assert.deepEqual(rows.filter(row=>row.assetId==="CASH.USD").map(row=>row.date),bounded);
  const missing=full.filter(row=>row.assetId!=="SPY" || row.date!=="2020-03-05");
  assert.equal(replayWithNominalCash(missing,ids,window,"USD").some(row=>row.assetId==="CASH.USD"),false);
});
