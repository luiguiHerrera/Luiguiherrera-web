import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { addNominalCash } from './nominal-cash.ts';
import type { HistoryObservation } from './engine.ts';

const row = (assetId:string, date:string):HistoryObservation => ({
  assetId, date, value:100, currency:'USD', returnBasis:'TOTAL_RETURN', frequency:'DAILY', calendar:'WEEKDAYS', source:'Local',provenance:'User',
});
const rows = [row('A','2026-01-05'),row('A','2026-01-06'),row('B','2026-01-05'),row('B','2026-01-06'),row('UNUSED','2026-02-20')];
test('nominal cash requires consent, a matching currency, and the complete common active grid',()=>{
  const add=(input=rows, ids=['A','B'], cash='CASH.USD', ccy='USD', ok=true)=>addNominalCash(input,ids,cash,ccy,ok);
  const added=add().slice(rows.length);
  assert.deepEqual(added.map(r=>[r.date,r.value,r.source]),[['2026-01-05',1,'EXPLICIT_NOMINAL_CASH_ASSUMPTION'],['2026-01-06',1,'EXPLICIT_NOMINAL_CASH_ASSUMPTION']]);
  assert.deepEqual(add(rows,['A','B'],'CASH.USD','USD',false),rows);
  assert.deepEqual(add(rows,['A','B'],'CASH.EUR'),rows);
  assert.deepEqual(add(rows,['MISSING']),rows);
  assert.deepEqual(add(rows,[]),rows);
  for(const changed of [
    rows.filter((_,i)=>i!==3), rows.map((r,i)=>i===1?{...r,currency:'EUR'}:r),
    rows.map((r,i)=>i===0?{...r,calendar:'EVERY_DAY' as const}:r),
    rows.map((r,i)=>i===3?{...r,closedDates:['2026-01-01']}:r),
    [...rows, row('CASH.USD','2026-01-05')],
  ]) assert.deepEqual(add(changed),changed);
});
