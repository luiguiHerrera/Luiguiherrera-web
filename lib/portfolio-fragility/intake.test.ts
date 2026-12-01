import assert from "node:assert/strict";
import test from "node:test";
import { assignGenericCsv, emptyOperation, emptyPosition, interpretBrokerCsv, readBrokerCsv, recordedDate, reconstructLedger, valueCurrentPositions } from "./intake.ts";
import { HISTORY_BUNDLE_FORMAT, parseLocalHistoryBundle } from "./history-bundle.ts";

const statement = [
  "Statement,Header,Field Name,Field Value",
  'Statement,Data,Period,"November 1, 2026 - November 27, 2026"',
  "Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value",
  "Open Positions,Data,Summary,Stocks,USD,SPY,2,1,10,20,100,200",
  "Open Positions,Data,Lot,Stocks,USD,SPY,2,1,10,20,100,200",
  "Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,Proceeds,Comm/Fee",
  'Trades,Data,Order,Stocks,USD,SPY,"2026-11-03, 10:15:00",2,10,-20,-1',
  'Trades,Data,Trade,Stocks,USD,SPY,"2026-11-03, 10:15:00",2,10,-20,-1',
  "Cash Report,Header,Currency Summary,Currency,Total",
  "Cash Report,Data,Ending Cash,Base Currency Summary,50",
  "Cash Report,Data,Ending Cash,USD,50",
].join("\r\n");

test("IBKR summaries supply market weights and de-duplicate lots and executions", () => {
  const imported = interpretBrokerCsv(readBrokerCsv(statement));
  assert.equal(imported.kind,"ibkr");
  assert.equal(imported.asOf,"2026-11-27");
  assert.ok(imported.cashDeclared);
  assert.equal(imported.operations.length,1);
  assert.equal(imported.operations[0].fee,"1");
  const parsed = valueCurrentPositions(imported.positions, imported.asOf, "", {}, imported.cashDeclared);
  assert.deepEqual(parsed.errors,[]);
  assert.equal(parsed.total,250);
  assert.equal(parsed.normalized.status,"OK");
  assert.deepEqual(parsed.normalized.asset_ids,["CASH.USD","SPY"]);
  assert.deepEqual(parsed.normalized.normalized_weights,[.2,.8]);
});

test("generic mapping can name arbitrary columns with decimal commas and quoted text", () => {
  const rows = readBrokerCsv('thing;num;mark;ccy;day;notes\nALPHA;2;12,5;EUR;20261127;"note; quote ""two"""');
  const map = {asset:0,quantity:1,valuation:2,currency:3,date:4};
  assert.equal(rows[1][5],'note; quote "two"');
  const values = assignGenericCsv(rows.slice(1),map,"positions","comma").positions;
  const missingFx = valueCurrentPositions(values,"2026-11-27","USD",{},true);
  assert.ok(missingFx.errors.some(issue=>issue.code==="fx"));
  const allowed = valueCurrentPositions(values,"2026-11-27","USD",{EUR:"1.2"},true);
  assert.deepEqual(allowed.errors,[]);
  assert.equal(allowed.total,30);
  assert.equal(recordedDate("February 31, 2026"),"");
  assert.equal(recordedDate("03/04/2026"),"");
});

test("manual ledger keeps quantities, cash flows and fees distinct from market marks", () => {
  const base = {...emptyOperation,date:"2026-11-01",currency:"USD",fee:"0"};
  const rows = [
    {...base,kind:"deposit",amount:"1000"}, {...base,kind:"buy",asset:"SPY",price:"100",quantity:"2",fee:"2"},
    {...base,kind:"buy",asset:"SPY",price:"130",quantity:"1",fee:"1"},
    {...base,kind:"sell",asset:"SPY",price:"120",quantity:"1",fee:"1"},
    {...base,kind:"withdraw",amount:"100"},
  ] as const;
  const ledger = reconstructLedger(rows,true,"2026-11-27",{orderConfirmed:true});
  assert.deepEqual(ledger.errors,[]);
  assert.deepEqual(ledger.hold,[{asset:"SPY",currency:"USD",quantity:2}]);
  assert.equal(ledger.cash.get("USD"),686);
  assert.ok(reconstructLedger(rows,false,"2026-11-27").errors.some(issue=>issue.code==="incomplete"));
  assert.ok(reconstructLedger([{...rows[1],fee:""}],true,"2026-11-27").errors.some(issue=>issue.code==="operation"));
  const pos = {...emptyPosition,asset:"SPY",quantity:"2",currency:"USD"};
  assert.ok(valueCurrentPositions([pos],"2026-11-27","USD",{},true).errors.some(issue=>issue.code==="valuation"));
  assert.equal(valueCurrentPositions([{...pos,price:"140"}],"2026-11-27","USD",{},true).total,280);
});

test("a local historical pack passes through the existing validation", () => {
  const csv = "date,asset,value,currency,return_basis,frequency,calendar\n2024-01-08,SPY,100,USD,TOTAL_RETURN,DAILY,WEEKDAYS";
  assert.equal(parseLocalHistoryBundle(JSON.stringify({format:HISTORY_BUNDLE_FORMAT,csv}))[0].value,100);
  assert.throws(()=>parseLocalHistoryBundle(JSON.stringify({format:"unknown",csv})));
  assert.throws(()=>parseLocalHistoryBundle(JSON.stringify({format:HISTORY_BUNDLE_FORMAT,csv:csv.replace(",100,",",0,")})));
});
