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

test('domestic nominal cash shares the grid of foreign cash already translated into the reporting currency', () => {
  const dates = ['2026-03-02', '2026-03-03', '2026-03-04'];
  const equity = dates.map(date => ({...row('SEC', date), currency: 'EUR'}));
  const translated = dates.map((date, index) => ({
    ...row('CASH.USD', date), currency: 'EUR', value: [0.87, 0.88, 0.86][index],
    source: 'Authorized FX observations', provenance: 'One USD translated to EUR at each fixing',
  }));
  const requiredIds = ['SEC', 'CASH.USD'];
  const addEuro = (source: HistoryObservation[]) => addNominalCash(source, requiredIds, 'CASH.EUR', 'EUR', true);
  const input = [...equity, ...translated];
  const output = addEuro(input);
  assert.deepEqual(output.slice(0, input.length), input);
  assert.deepEqual(output.slice(input.length).map(r => [r.assetId, r.date, r.value]),
    dates.map(date => ['CASH.EUR', date, 1]));
  for (const ineligible of [
    equity, [...equity, ...translated.slice(1)],
    [...equity, ...translated.map(r => ({...r, currency: 'USD'}))],
  ]) assert.deepEqual(addEuro(ineligible), ineligible);
});
