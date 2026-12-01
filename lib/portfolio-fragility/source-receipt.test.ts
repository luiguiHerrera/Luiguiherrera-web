import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { inspectSourceReceipt } from './source-receipt.ts';

import { syntheticSourceReceipt } from './fixtures/synthetic-source-receipt.ts';

test('a local source receipt checks adjusted levels, calendar, basis and identity',async()=>{
  const receipt=syntheticSourceReceipt();assert.equal((await inspectSourceReceipt(JSON.stringify(receipt))).series[0].count,252);
  for(const change of [(x:typeof receipt)=>{x.assets[0].levels[2].value+=1;},(x:typeof receipt)=>{x.assets[0].levels[3].date=x.assets[0].levels[0].date;},(x:typeof receipt)=>{x.basis_id='TOTAL_RETURN';},(x:typeof receipt)=>{x.assets[0].display_ticker='QQQ';},(x:typeof receipt)=>{x.assets.push(x.assets[0]);}]) {
    const altered=structuredClone(receipt);change(altered);await assert.rejects(inspectSourceReceipt(JSON.stringify(altered)));
  }
});
