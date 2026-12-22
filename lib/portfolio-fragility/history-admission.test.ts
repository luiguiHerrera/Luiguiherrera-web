import test from "node:test";
import assert from "node:assert/strict";
import { evidenceAtCutoff, identityConflict, matchingRows, readHistoricalFile, unambiguousLinks } from "./history-admission.ts";
import { buildDemoHistory } from "./demo-data.ts";
import { analyzePortfolioForDisplay } from "./analysis-view.ts";
const csv = "date,asset,value,currency,return_basis,isin,exchange,conid,acquired_at\n2026-01-30,ABC,10,USD,TOTAL_RETURN,US78462F1030,ARCX,123,2026-02-01T10:00:00Z";
const id={ticker:"SPY",isin:"US78462F1030",exchange:"ARCX",conid:"123",currency:"USD",provider:"IBKR",providerId:"",assetClass:"STK",multiplier:"1"};
test("local series must retain a consistent declared identity and distinguish a later acquisition",()=>{
  const parsed=readHistoricalFile(csv,false);
  assert.equal(parsed.identities.ABC.acquired_at,"2026-02-01T10:00:00Z");
  assert.equal(parsed.rows[0].date,"2026-01-30");
  assert.throws(()=>readHistoricalFile(csv+"\n2026-02-02,ABC,20,USD,TOTAL_RETURN,US46090E1038,XNAS,456,2026-02-02T10:00:00Z",false));
  assert.equal(identityConflict(id,{isin:"US46090E1038"}),true);
  assert.equal(identityConflict(id,{exchange:"XNAS"}),true);
  assert.deepEqual([...unambiguousLinks([["SPY",id]],parsed.rows,parsed.identities)],[["SPY","ABC"]]);
  assert.equal(unambiguousLinks([["SPY",id],["OTHER",id]],parsed.rows,parsed.identities).size,0);
  assert.equal(unambiguousLinks([["SPY",id]],parsed.rows,{ABC:{isin:id.isin}}).size,0);
  assert.deepEqual(matchingRows(parsed.rows,new Map([["SPY","ABC"]])).map(r=>r.assetId),["SPY"]);
  assert.deepEqual(matchingRows(parsed.rows,new Map([["A","ABC"],["B","ABC"]])),[]);
});
test("future returns and values cannot affect any historical result at the valuation cutoff",()=>{
  const raw=buildDemoHistory();
  const date="2025-12-01", holdings=[{assetId:"SPY",rawWeight:0.6},{assetId:"QQQ",rawWeight:0.4}];
  const baseline=evidenceAtCutoff(raw,date);
  const hostile=evidenceAtCutoff(raw.map(r=>r.date>date?{...r,value:1e90}:r),date);
  assert.ok(baseline.excluded>0); assert.equal(baseline.latestAvailable,"2026-02-20");
  assert.ok(baseline.eligible.every(r=>r.date<=date));
  const result=analyzePortfolioForDisplay(holdings,baseline.eligible);
  assert.equal(result.status,"OK");
  assert.deepEqual(analyzePortfolioForDisplay(holdings,hostile.eligible),result);
  assert.deepEqual(evidenceAtCutoff(raw,"bad-cutoff").eligible,[]);
});

test("declared prices cannot promote native Yahoo levels or native crypto to total return weekdays",async()=>{
  const {incompatibleNativeSource}=await import("./history-admission.ts");
  const row=readHistoricalFile(csv,false).rows[0];
  assert.equal(incompatibleNativeSource({...row,source:"yfinance adjusted close"}),"NATIVE_ADJUSTED_LEVEL");
  assert.equal(incompatibleNativeSource({...row,assetId:"BTC-USD",source:"Coinbase Exchange"}),"UNQUALIFIED_SPOT_GRID");
  assert.equal(incompatibleNativeSource(row,{...id,assetClass:"Crypto"}),"UNQUALIFIED_SPOT_GRID");
  assert.equal(incompatibleNativeSource({...row,assetId:"BTC"}, {...id,assetClass:"ETF"}),null);
});

test("future closure declarations stay in the original file and cannot alter the sample grid",()=>{
  const row=readHistoricalFile(csv,false).rows[0];
  const closedDates=["2026-01-01","2026-12-25"];
  const result=evidenceAtCutoff([{...row,closedDates}],"2026-01-30");
  assert.deepEqual(result.eligible[0].closedDates,["2026-01-01"]);
  assert.deepEqual(closedDates,["2026-01-01","2026-12-25"]);
});

test("fixed provider listings require compatible identity, currency, venue and instrument class",async()=>{
  const {publicListingMatch}=await import("./history-admission.ts");
  const listed={isin:id.isin,exchange:"ARCX"};
  assert.equal(publicListingMatch("SPY",undefined,"SPY",listed,"USD"),true);
  assert.equal(publicListingMatch("BTC",undefined,"SPY",listed,"USD"),false);
  assert.equal(publicListingMatch("SPY",id,"SPY",listed,"USD"),true);
  assert.equal(publicListingMatch("SPY",{...id,exchange:"NYSE Arca"},"SPY",listed,"USD"),true);
  for(const other of [{assetClass:"OPT"},{assetClass:"CRYPTO"},{exchange:"LSE"},{isin:"US4642874329"},{currency:"EUR"},{ticker:"QQQ"},{multiplier:"100"}]){
    assert.equal(publicListingMatch("SPY",{...id,...other},"SPY",listed,"USD"),false);
  }
  assert.equal(publicListingMatch("SPY",id,"SPY",{},"USD"),false);
});
test("public end-of-day analysis starts once the dated edition was actually acquired",async()=>{
  const {publicVintageEligible}=await import("./history-admission.ts");
  const source={publisher:"provider",license:"terms",edition:"2026-11-30",profile:"example",acquiredUtc:"2026-12-01T10:00:00Z"};
  assert.equal(publicVintageEligible(source,"2026-11-30"),false);
  assert.equal(publicVintageEligible(source,"2026-12-01"),true);
  assert.equal(publicVintageEligible({...source,edition:"2026-12-05"},"2026-12-01"),false);
  assert.equal(publicVintageEligible({...source,acquiredUtc:"unknown"},"2026-12-01"),false);
});
