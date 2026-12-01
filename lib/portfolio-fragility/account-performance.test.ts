import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { brokerPerformance, ledgerPerformance, ledgerReturn } from './account-performance.ts';
import { emptyOperation, interpretBrokerCsv, readBrokerCsv, type OperationInput } from './intake.ts';

const statement = ['Statement,Header,Field Name,Field Value','Statement,Data,Period,2026-01-02 - 2026-01-30',
  'Account Information,Header,Field Name,Field Value','Account Information,Data,Base Currency,USD',
  'Net Asset Value,Header,Asset Class,Prior Total,Current Total','Net Asset Value,Data,Total,1000,1500',
  'Net Asset Value,Header,Time Weighted Rate of Return','Net Asset Value,Data,-1.25%',
  'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Close Price,Value',
  'Open Positions,Data,Summary,Stocks,USD,SPY,10,150,1500'];

test('native IBKR tables with repeated section headers retain the reported TWR and market positions', () => {
  const csv=readBrokerCsv(statement.join('\n'));
  assert.equal(interpretBrokerCsv(csv).kind,'ibkr');
  assert.deepEqual(brokerPerformance(csv),{kind:'IBKR_TWR',start:'2026-01-02',end:'2026-01-30',currency:'USD',fraction:-.0125});
  assert.deepEqual(brokerPerformance(csv.map(row=>row[0]==='Net Asset Value' ? [...row,''] : row)),brokerPerformance(csv));
  for (const extra of ['Net Asset Value,Data,-1.25%','Account Information,Data,Base Currency,GBP']) assert.equal(brokerPerformance([...csv,extra.split(',')]),null);
  assert.equal(brokerPerformance(csv.filter(row=>row[2]!=='Time Weighted Rate of Return')),null);
  assert.equal(brokerPerformance(csv.map(row=>row[2]==='-1.25%' ? [...row.slice(0,2),'0%'] : row))?.kind,'IBKR_TWR');
});

const flow=(date:string,amount:string,kind:'deposit'|'withdraw'='deposit'):OperationInput=>({...emptyOperation,kind,date,amount,currency:'USD'});
test('account profit removes capital flows and geometric linking requires each recorded pre-flow valuation', () => {
  const rows=[flow('2026-01-02','100'),flow('2026-01-05','110'),flow('2026-01-06','44','withdraw')];
  const evidence=ledgerPerformance(rows,'USD','2026-01-30',198);
  assert.ok(evidence?.kind==='COMPLETE_LEDGER');
  assert.deepEqual(ledgerReturn(evidence,[]),{funding:166,gain:32,fraction:null});
  assert.equal(ledgerReturn(evidence,[110,null]).fraction,null);
  assert.ok(Math.abs((ledgerReturn(evidence,[110,242]).fraction ?? NaN)-.21)<1e-14);
  assert.equal(ledgerReturn(evidence,[110,44]).fraction,null);
  assert.equal(ledgerPerformance([{...rows[0],currency:'EUR'}],'USD','2026-01-30',110),null);
  assert.equal(ledgerPerformance([{...rows[0],kind:'buy'},...rows],'USD','2026-01-30',200),null);
});

test('initial contributions alone distinguish zero gain from missing observations and allow a total loss', () => {
  const evidence=ledgerPerformance([flow('2026-01-02','100')],'USD','2026-01-30',100);
  assert.ok(evidence?.kind==='COMPLETE_LEDGER');
  assert.equal(ledgerReturn(evidence,[]).fraction,0);
  assert.equal(ledgerReturn({...evidence,endingValue:0},[]).fraction,-1);
});
