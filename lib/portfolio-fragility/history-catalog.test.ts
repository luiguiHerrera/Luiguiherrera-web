import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { HISTORY_CATALOG, matchCatalogIdentity } from './history-catalog.ts';
import { inspectSourceReceipt, receiptAtDate } from './source-receipt.ts';
import { syntheticSourceReceipt } from './fixtures/synthetic-source-receipt.ts';

test('availability separates nine identities from rights, return basis and calendar authority',()=>{
  assert.equal(new Set(HISTORY_CATALOG.map(s=>s.id)).size,9);
  assert.deepEqual(HISTORY_CATALOG.filter(s=>s.gate==='CALENDAR_AND_LICENSE_BLOCKED').map(s=>[s.ticker,s.basis,s.calendar]),[
    ['BTC','PRICE_ONLY','24_7_UTC_DAILY'],['ETH','PRICE_ONLY','24_7_UTC_DAILY']]);
  assert.ok(HISTORY_CATALOG.filter(s=>s.gate==='SOURCE_INSPECTION_ONLY').every(s=>s.last==='2026-01-30'));
  assert.equal(HISTORY_CATALOG.at(-1)?.gate,'CASH_ASSUMPTION_REQUIRED');
});

test('listing proof requires a corroborated ISIN and venue or a scoped provider identity',()=>{
  const listing={isin:'US46434G8226',ticker:'EWJ',exchange:'ARCA',currency:'USD',assetClass:'STK'};
  assert.equal(matchCatalogIdentity(listing)?.id,'PFL:US:US4642868487');
  for(const other of [{isin:'US4642868487'},{exchange:'LSE'},{currency:'EUR'},{multiplier:'100'},{assetClass:'OPT'},
    {ticker:'EWJ.A'},{exchange:''},{isin:'',conid:'12345'}]) {
    assert.equal(matchCatalogIdentity({...listing,...other}),null);
  }
  assert.equal(matchCatalogIdentity({ticker:'SPY'}),null);
  assert.equal(matchCatalogIdentity({provider:'COINBASE',providerId:'CRYPTO:COINBASE:BTC-USD',ticker:'BTC',exchange:'COINBASE',currency:'USD'})?.ticker,'BTC');
  assert.equal(matchCatalogIdentity({ticker:'BTC',assetClass:'STAKED'}),null);
});

test('internal consistency cannot authenticate self-declarations; cutoff clips only the displayed sample',async()=>{
  const raw=syntheticSourceReceipt();
  const original=JSON.stringify({...raw,data_nature:undefined});
  const local=await inspectSourceReceipt(original);
  assert.equal(local.controlledCapture,false);assert.equal(local.synthetic,false);
  const tagged=await inspectSourceReceipt(JSON.stringify({...raw,data_nature:'SYNTHETIC'}));assert.equal(tagged.synthetic,true);
  const withBom=Uint8Array.from([0xef,0xbb,0xbf,...new TextEncoder().encode(original)]);
  assert.notEqual((await inspectSourceReceipt(withBom.buffer)).fileHash,local.fileHash);
  assert.equal(receiptAtDate(local,'2024-12-31')[0].first,null);
  assert.equal(receiptAtDate(local,'invalid')[0].count,0);
  assert.deepEqual(receiptAtDate(local,'2025-01-30').map(s=>[s.start,s.end,s.count,s.first,s.last]),[['2025-01-30','2025-01-30',1,100,100]]);
  assert.equal(receiptAtDate(local,'2026-12-01')[0].count,252);
  assert.equal(local.series[0].count,252);
  for(const value of ['not-a-date','2020-01-01T10:00:00Z','2110-01-01T10:00:00Z']) {
    const changed=structuredClone(raw);Object.assign(changed.assets[0].acquisition,{capture_completed_at:value});
    await assert.rejects(inspectSourceReceipt(JSON.stringify(changed)));
  }
});

test('source inspection rejects conflicting responses, profiles, expired capture parameters and malformed files',async()=>{
  for (const change of [{provider:'COINBASE'},{requested_symbol:'QQQ'},{endpoint:'https://example.test/chart/SPY'},
    {stack:{python:'3.12.13',yfinance:'0.2.0'}},{source_profile_id:'other'},{basis_id:'TOTAL_RETURN'},
    {request_flags:{auto_adjust:true}},{authority_digests:{}},{actual_bounds:{first:'2007-01-30',last:'2026-01-30',count:252}},
    {capture_completed_at:'2026-02-31T12:00:00Z'},{capture_started_at:'2026-03-01T10:00:00Z',capture_completed_at:'2026-02-01T10:00:00Z'}]) {
    const raw=syntheticSourceReceipt();Object.assign(raw.assets[0].acquisition,change);
    await assert.rejects(inspectSourceReceipt(JSON.stringify(raw)));
  }
  await assert.rejects(inspectSourceReceipt(new Uint8Array([0xc3,0x28]).buffer));
  await assert.rejects(inspectSourceReceipt(new ArrayBuffer(2_000_001)));
  await assert.rejects(inspectSourceReceipt(JSON.stringify({...syntheticSourceReceipt(),status:'SOURCE_FAILURE'})));
  await assert.rejects(inspectSourceReceipt(JSON.stringify({...syntheticSourceReceipt(),assets:[]})));
});
