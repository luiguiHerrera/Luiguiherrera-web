import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { checkCase, metrics, validateSize } from './portfolio-fragility-accounting-check.mjs';

// Hand-worked independent control. This catches an oracle that accepts missing capital,
// a faulty cash post, a wrong expected weight or changes in the null/zero distinction.
const ledger = {
  type:'ledger', id:'negative-control',
  rows:[
    {kind:'deposit',date:'2026-01-01',amount:'1000',currency:'USD'},
    {kind:'buy',date:'2026-01-02',asset:'A',currency:'USD',quantity:'2',price:'12.50',fee:'1'},
    {kind:'sell',date:'2026-01-03',asset:'A',currency:'USD',quantity:'1',price:'18',fee:'2'},
  ],
  fx:{},quotes:{A:'16'},
  expected:{cash:{USD:'990'},units:{'A:USD':'1'},total:'1006',weights:{A:16/1006,'CASH.USD':990/1006}},
};
const series = {
  type:'twr',id:'negative-control',scenario:'linked',
  flows:[{date:'2026-01-01',amount:'100'},{date:'2026-01-05',amount:'50'}],
  before:['110'],ending:'144',expected:{funding:'150',gain:'-6',fraction:'-0.01',segments:null},
};

test('independent check detects a missing cash row and material changes to cash, weights or units',()=>{
  checkCase(ledger,metrics());
  for(const [section,key,value] of [['cash','USD','989'],['weights','A','0.2'],['units','A:USD','2']]) {
    const changed=structuredClone(ledger);
    changed.expected[section][key]=value;
    assert.throws(()=>checkCase(changed,metrics()));
  }
  const short=structuredClone(ledger);
  delete short.expected.cash.USD;
  assert.throws(()=>checkCase(short,metrics()));
});
test('independent check catches wrong TWR sign and accidental zero for a missing mark',()=>{
  checkCase(series,metrics());
  assert.throws(()=>checkCase({...series,expected:{...series.expected,fraction:'0.01'}},metrics()));
  assert.throws(()=>checkCase({...series,before:[null],expected:{...series.expected,fraction:'0'}},metrics()));
});
test('empty, truncated or undersized accounting evidence cannot pass',()=>{
  assert.throws(()=>validateSize(metrics()));
  const r=metrics(); Object.assign(r.counts,{ledger:10_000,twr:10_000,broker:700,rejected:1200,edge:12});
  r.movements=99_999;
  assert.throws(()=>validateSize(r));
  r.movements=100_000; validateSize(r);
  r.counts.ledger--; assert.throws(()=>validateSize(r));
});
