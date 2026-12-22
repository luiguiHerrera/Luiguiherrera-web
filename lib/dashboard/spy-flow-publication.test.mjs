import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {CapitalFlowSourceError} from './capital-flows-source.mjs';
import {createDurableFlowPublisher} from './durable-flow-publication.mjs';
import {readPreviousSpyCut} from './spy-flow-publication.mjs';
import {sessionDates} from '../research/mcclellan-core.mjs';

const ts=createRequire(import.meta.url)('typescript');
const code=ts.transpileModule(readFileSync(new URL('./get-rolling-capital-flows.ts',import.meta.url),'utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const clock=Date.parse('2026-11-26T22:00:00Z');
function model(id,cutoffDate,amount=10) {
  const points=sessionDates('2024-01-02',cutoffDate).slice(-400).map(date=>({date,flow:amount,complete:true,funds:[]}));
  return {id,cutoffDate,points,sourceHash:`hash-${cutoffDate}-${amount}`,retrievedAt:new Date(clock).toISOString()};
}
function harness(id='sp500') {
  let value,version=0,now=clock,calls=0,readFailure=false,writeFailure=false;
  const conflicts=new Error('Conditional write conflict');
  const store={read:async()=>{if(readFailure)throw new Error('store unavailable');return value?{value:structuredClone(value),etag:String(version)}:null;},
    write:async(v,etag)=>{if(writeFailure)throw new Error('write rejected');if(etag!==(value?String(version):undefined))throw conflicts;value=structuredClone(v);version++;},isConflict:e=>e===conflicts};
  const seed=model(id,'2026-11-20'),previous=model(id,'2026-11-24');
  const oldCache=new Map([['cut:2026-11-24',previous]]);
  function instance(fetcher) {
    const exports={};const imported=name=>{
      if(name==='server-only')return {};
      if(name==='@vercel/functions')return {getCache:()=>({get:async k=>oldCache.get(k)})};
      if(name.includes('spy-flow-publication'))return {readPreviousSpyCut};
      if(name.endsWith('capital-flows-published.json'))return ['sp500','btc','gold'].map(key=>model(key,seed.cutoffDate));
      if(name.includes('private-flow-store'))return {privateFlowStore:()=>store};
      if(name.includes('durable-flow-publication'))return {createDurableFlowPublisher:opts=>createDurableFlowPublisher({...opts,now:()=>now})};
      if(name.includes('capital-flows-source'))return {CapitalFlowSourceError,fetchCapitalFlowSource:async(key,options)=>{calls++;assert.equal(key,id);assert.equal(options.minimumCutoffDate,seed.cutoffDate);return fetcher();}};
      throw Error(name);
    };
    new Function('require','exports',code)(imported,exports);return Object.assign(force=>exports.getRollingAutomaticModel(id,force),{fallback:()=>exports.rollingFlowFallback(id)});
  }
  return {instance,failWrites:()=>{writeFailure=true;},failReads:()=>{readFailure=true;},advance:()=>{now+=3_600_001;},archive:()=>structuredClone(value),calls:()=>calls,seed,previous};
}
for(const id of ['sp500','btc','gold']) {
  test(`${id} accepts a complete delayed cut, rejects rollback and retains a validated cut across instances/outages`,async()=>{
    const h=harness(id),good=model(id,'2026-11-24');const first=await h.instance(()=>good)();assert.deepEqual(first,good);
    await h.instance(()=>assert.fail('an independent reader reuses the checked publication'))();assert.equal(h.calls(),1);
    const retained=await h.instance(()=>model(id,'2026-11-20'))(true);
    assert.match(retained.lastRefreshError,/backwards/);assert.deepEqual(retained.points,good.points);
    const offline=await h.instance(()=>{throw new CapitalFlowSourceError('Source HTTP 429');})(true);
    assert.equal(offline.sourceHash,good.sourceHash);assert.equal(offline.retrievedAt,good.retrievedAt);assert.match(offline.lastRefreshError,/429/);
    assert.deepEqual(h.archive().history.points,good.points);
    const later=model(id,'2026-11-25');assert.deepEqual(await h.instance(()=>later)(true),later);
    const revision=model(id,'2026-11-25',12);assert.deepEqual(await h.instance(()=>revision)(true),revision);assert.equal(h.archive().revisions.at(-1).revised,12);
  });
  test(`${id} protects the same-date revision when two downloads complete out of order`,async()=>{
    const h=harness(id);let resolveOld;const delay=new Promise(r=>{resolveOld=r;});const older=h.instance(()=>delay)(true);await new Promise(r=>setImmediate(r));h.advance();
    const revised=model(id,'2026-11-25',2);await h.instance(()=>revised)(true);resolveOld(model(id,'2026-11-25',1));
    assert.equal((await older).points.at(-1).flow,2);assert.deepEqual(h.archive().model,revised);
  });
  test(`${id} preserves existing points after a partial revision`,async()=>{
    const h=harness(id),good=model(id,'2026-11-25');await h.instance(()=>good)(true);
    const partial={...good,points:good.points.filter((_,i)=>i!==10)};
    const retained=await h.instance(()=>partial)(true);assert.match(retained.lastRefreshError,/observation lost/);assert.deepEqual(h.archive().model,good);
  });
}
test('cold SPY migration preserves the last previously published regional cut on failure or a rollback, and does not persist the inferior edition',async()=>{
  const h=harness();const failure=await h.instance(()=>{throw new CapitalFlowSourceError('Source HTTP 503');})(true);
  assert.equal(failure.cutoffDate,h.previous.cutoffDate);assert.match(failure.lastRefreshError,/503/);
  const stale=await h.instance(()=>h.seed)(true);assert.equal(stale.cutoffDate,h.previous.cutoffDate);assert.match(stale.lastRefreshError,/backwards/);assert.equal(h.archive(),undefined);
});
test('invalid storage reads reject and do not manufacture another publication',async()=>{
  await assert.rejects(readPreviousSpyCut({get:async()=>{throw new Error('Regional cache unavailable');}},model('sp500','2026-11-20'),new Date(clock).toISOString()),/Regional cache unavailable/);
});

test('store read outages recover the newest accessible local or older regional SPY cut without a source request/write',async()=>{
  const h=harness();const cut=model('sp500','2026-11-25');const active=h.instance(()=>cut);
  await active(true);h.failReads();await assert.rejects(active(true),/archive unavailable/);
  assert.deepEqual(await active.fallback(),cut);
  const cold=h.instance(()=>assert.fail('provider must not run before reading the archive'));
  await assert.rejects(cold(true),/archive unavailable/);assert.deepEqual(await cold.fallback(),h.previous);
  assert.deepEqual(h.archive().model,cut);assert.equal(h.calls(),1);
});
test('programming errors and Next framework control flow are propagated',async()=>{
  for(const error of [new TypeError('bug'), Object.assign(new Error('redirect'),{digest:'NEXT_REDIRECT'})]) {
    const h=harness();await assert.rejects(h.instance(()=>{throw error;})(true), e=>e===error);
  }
});

test('cold reader returns the exact durable cut read before a failed write, including its original provenance',async()=>{
  const h=harness('gold'),known=model('gold','2026-11-24');await h.instance(()=>known)(true);
  h.failWrites();const next=h.instance(()=>model('gold','2026-11-25'));const result=await next(true);
  assert.equal(result.cutoffDate,known.cutoffDate);assert.equal(result.sourceHash,known.sourceHash);assert.equal(result.retrievedAt,known.retrievedAt);
  assert.match(result.lastRefreshError,/write failed/);assert.deepEqual(h.archive().model,known);
});
test('a cold failing provider cannot hide a concurrent first publication',async()=>{
  const h=harness('btc');let reject;const slow=h.instance(()=>new Promise((_,no)=>{reject=no;}))(true);await new Promise(r=>setImmediate(r));
  h.advance();const next=model('btc','2026-11-25');await h.instance(()=>next)(true);
  reject(new CapitalFlowSourceError('late timeout'));assert.deepEqual(await slow,next);assert.deepEqual(h.archive().model,next);
});
