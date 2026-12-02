import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createDurableFlowPublisher} from './durable-flow-publication.mjs';
import {collectFlowOutcomes} from './capital-flow-operation.ts';
import {recordedOutcome} from '../operations/receipts.ts';
import {runOperationalProcess, recoverOperationalFlows} from '../operations/journal.ts';

const digest=text=>createHash('sha256').update(text).digest('hex');
const closing='2026-12-01';
const duringGrace=Date.parse('2026-12-02T07:00:00Z');
function harness(id='sp500') {
  let stored=null, version=0, timestamp=duringGrace, cut=closing, flow=10, raw='feed', error=null;
  let unreadable=false, pretendWrite=false, reads=0, writes=0, writeError=false;
  const store={
    async read() {
      reads++;
      if (unreadable && reads>1) throw Error('Read failed');
      return structuredClone(stored);
    },
    async write(value,etag) {
      writes++;
      if (writeError) throw Error('Write failed');
      assert.equal(etag,stored?.etag);
      if (!pretendWrite) stored={value:structuredClone(value),etag:String(++version)};
    },
    isConflict:()=>false,
  };
  const run=createDurableFlowPublisher({id,store,seed:{points:[]},now:()=>timestamp,
    async fetchSource(){if(error)throw error;return {cut,flow,raw};},
    build(_previous,feed) {
      const points=[{date:feed.cut,flow:feed.flow,complete:true,funds:[]}];
      return {history:{points},model:{id,vehicles:['SPY'],cutoffDate:feed.cut,points,sourceHash:digest(feed.raw)}};
    }});
  return {run,store,get writes(){return writes;},record:()=>structuredClone(stored),
    change(updates={}){cut=updates.cut??cut; flow=updates.flow??flow; raw=updates.raw??raw;timestamp=updates.time??timestamp+1;error=updates.error??null;
      reads=0;unreadable=!!updates.unreadable;pretendWrite=!!updates.pretendWrite;writeError=!!updates.writeError;}};
}
test('first commit and byte-level re-export distinguish publication, identical economics and genuine revisions',async()=>{
  const h=harness();const first=await h.run.observe();
  assert.equal(first.status,'PUBLISHED');assert.equal(first.previousDate,null);
  assert.equal(first.dataHash,digest('feed'));assert.equal(first.stages.readBack,true);
  h.change({raw:'a fresh file with identical economic observations'});
  const untouched=await h.run.observe();assert.equal(untouched.status,'UNCHANGED');assert.equal(untouched.stages.published,false);
  h.change({raw:'provider revision',flow:12});
  const revised=await h.run.observe();assert.equal(revised.status,'PUBLISHED');assert.equal(revised.previousDate,closing);
  assert.equal(h.record().value.revisions[0].previous,10);
});
test('cold R/W faults cannot masquerade as an economic publication or verified readback',async()=>{
  for(const fault of ['unreadable','pretendWrite','writeError']){
    const h=harness();await h.run.observe();const base=h.record();
    h.change({[fault]:true,raw:'later revision',flow:12});
    const result=await h.run.observe();
    assert.ok(['RETAINED','VERIFICATION_FAILED'].includes(result.status));assert.equal(result.stages.published,false);
    if(fault!=='unreadable')assert.deepEqual(h.record().value.history,base.value.history);
  }
  const empty=harness();empty.change({error:Error('source offline')});
  assert.equal((await empty.run.observe()).status,'UNAVAILABLE');
});
test('rate limit, authorization and non-financial HTTP 200 retain previous close and classify causes',async()=>{
  const h=harness();const first=await h.run.observe();
  for(const [cause,expected] of [['Source HTTP 429','RATE_LIMIT'],['Source HTTP 403','AUTHORIZATION'],['Invalid finance fields','INVALID_DATA']]){
    h.change({error:Error(cause)});const result=await h.run.observe();
    assert.equal(result.status,'RETAINED');assert.equal(result.error,expected);
    assert.equal(result.dataHash,first.dataHash);assert.equal(result.effectiveDate,first.effectiveDate);assert.equal(result.stages.validated,false);
  }
});
test('issuer grace ends when the next exchange session opens',async()=>{
  const h=harness();h.change({cut:'2026-11-30'});
  const acquired=await h.run.observe();assert.equal(acquired.status,'PENDING_SOURCE');assert.equal(acquired.stages.published,true);
  h.change();const unchanged=await h.run.observe();assert.equal(unchanged.status,'PENDING_SOURCE');assert.equal(unchanged.stages.published,false);
  h.change({time:Date.parse('2026-12-02T15:00:00Z')});
  const late=await h.run.observe();assert.equal(late.status,'RETAINED');assert.equal(late.error,'STALE');
});
test('four new editions and a BTC cut within its second-sync window produce a non-actionable receipt',async()=>{
  const results=await collectFlowOutcomes(async id=>{
    const h=harness(id);
    if(id==='btc')h.change({cut:'2026-11-30',time:duringGrace});
    return h.run.observe();
  });
  assert.equal(results.status,'PENDING_SOURCE');
  assert.equal(results.error,null);
  assert.equal(results.stages.published,true);
  assert.deepEqual(results.items.map(i=>[i.id,i.status,i.effectiveDate]),[
    ['sp500','PUBLISHED',closing],['gold','PUBLISHED',closing],['btc','PENDING_SOURCE','2026-11-30'],
    ['eth','PUBLISHED',closing],['ewj','PUBLISHED',closing],
  ]);
  assert.doesNotThrow(()=>recordedOutcome(results,'capital-flows'));
});

test('all five independent results and dates survive a partial acquisition',async()=>{
  const h=harness();const valid=await h.run.observe();
  const group=await collectFlowOutcomes(async id=>{
    if(id==='ewj')throw Error('storage unavailable');
    return valid;
  });
  assert.equal(group.status,'PARTIAL');assert.equal(group.items.length,5);assert.equal(group.effectiveDate,null);
  assert.equal(group.items.at(-1).status,'VERIFICATION_FAILED');assert.doesNotThrow(()=>recordedOutcome(group,'capital-flows'));
  const mixed=await collectFlowOutcomes(async id=>{
    if(id==='btc')return {...valid,status:'PENDING_SOURCE',error:'NOT_DUE'};
    if(id==='ewj')return {...valid,status:'RETAINED',error:'TRANSPORT'};
    return valid;
  });
  assert.equal(mixed.status,'PARTIAL');assert.equal(mixed.error,'TRANSPORT');
  const all=await collectFlowOutcomes(async()=>valid);assert.equal(all.status,'PUBLISHED');
  assert.match(all.dataHash,/^[a-f0-9]{64}$/);assert.doesNotThrow(()=>recordedOutcome(all,'capital-flows'));
});

test('cold, expired and warm public reads never acquire data or write; storage outage preserves the last verified cut',async()=>{
  const {makeFlowEditionReader}=await import('./read-flow-edition.ts');
  const h=harness();await h.run.observe();const record=h.record();
  let outage=false,reads=0,backups=0;
  const read=makeFlowEditionReader(()=>({read:async()=>{
    reads++;if(outage)throw Error('Storage interrupted');
    return record;
  }}),async()=>{backups++;return {...record.value.model,cutoffDate:'2026-11-25'};});
  for(let i=0;i<3;i++)assert.equal((await read('sp500')).cutoffDate,closing);
  outage=true;
  const retained=await read('sp500');assert.equal(retained.cutoffDate,closing);assert.match(retained.lastRefreshError,/could not be verified/);
  assert.equal(backups,0);assert.equal(reads,4);assert.equal(h.writes,1);
  const cold=makeFlowEditionReader(()=>({read:async()=>null}),async()=>({...record.value.model,cutoffDate:'2026-11-25'}));
  const bundled=await cold('sp500');assert.equal(bundled.cutoffDate,'2026-11-25');assert.match(bundled.lastRefreshError,/could not be verified/);
});

test('ETH T+1 at 07 UTC and BTC second sync distinguish a new archive from a current close',async()=>{
  const eth=harness('eth');eth.change({cut:'2026-11-30',time:Date.parse('2026-12-02T06:59:59Z')});
  const queued=await eth.run.observe();assert.equal(queued.status,'PENDING_SOURCE');assert.equal(queued.stages.published,true);
  eth.change({time:duringGrace});const due=await eth.run.observe();assert.equal(due.status,'RETAINED');assert.equal(due.error,'STALE');
  eth.change({cut:closing});const current=await eth.run.observe();assert.equal(current.status,'PUBLISHED');
  const btc=harness('btc');btc.change({cut:'2026-11-30',time:duringGrace});
  const first=await btc.run.observe();assert.equal(first.status,'PENDING_SOURCE');assert.equal(first.stages.published,true);
  btc.change({time:Date.parse('2026-12-02T10:00:00Z')});const overdue=await btc.run.observe();assert.equal(overdue.status,'RETAINED');
});

test('same-day recovery carries exact per-vehicle evidence, counts only fresh writes and cannot retry twice',async()=>{
  const groups=new Map();let version=0;let time=duringGrace+5000;
  const store={read:async id=>groups.has(id)?structuredClone(groups.get(id)):null,
    write:async(id,journal,etag)=>{assert.equal(etag,groups.get(id)?.etag??null);groups.set(id,{journal:structuredClone(journal),etag:String(++version)});},
    isConflict:()=>false};
  const options={process:'capital-flows',store,commit:'a'.repeat(40),schedulerClaim:true,targetSession:closing,now:()=>new Date(time)};
  const valid=await harness().run.observe();
  const primary=await runOperationalProcess(options,()=>collectFlowOutcomes(async id=>id==='ewj'
    ? {...valid,status:'PENDING_SOURCE',effectiveDate:'2026-11-30'} : valid));
  assert.equal(primary.status,'PENDING_SOURCE');assert.equal(primary.receiptPersisted,true);
  assert.equal(groups.get('capital-flows').journal.openIncident,null);
  assert.deepEqual(primary.items.map(i=>i.status),['PUBLISHED','PUBLISHED','PUBLISHED','PUBLISHED','PENDING_SOURCE']);
  time=Date.parse('2026-12-02T17:16:00Z');const checked=[];
  const recovery=await recoverOperationalFlows(options,primary.runId,(_started,previous,ids)=>{
    assert.deepEqual(ids,['ewj']);
    return collectFlowOutcomes(async id=>{checked.push(id);return {...valid,previousDate:closing,status:'UNCHANGED',stages:{...valid.stages,published:false}};},
      {ids,previousItems:previous.items});
  });
  assert.equal(recovery.status,'UNCHANGED');assert.equal(recovery.stages.published,false);assert.equal(recovery.effectiveDate,closing);
  assert.equal(recovery.previousDate,closing);assert.equal(recovery.receiptPersisted,true);
  assert.equal(recovery.retryOf,primary.runId);assert.deepEqual(recovery.retriedItems,['ewj']);assert.deepEqual(checked,['ewj']);
  assert.deepEqual(recovery.items.slice(0,4),primary.items.slice(0,4));
  const duplicate=await recoverOperationalFlows(options,primary.runId,()=>assert.fail('duplicate source check'));
  assert.equal(duplicate.duplicate,true);assert.equal(duplicate.runId,recovery.runId);assert.equal(groups.get('capital-flows').journal.recent.length,2);
});

test('incomplete prior coverage, repeated or unknown recovery targets are rejected before contacting a provider',async()=>{
  const valid=await harness().run.observe();const all=await collectFlowOutcomes(async()=>valid);
  for(const selection of [{previousItems:all.items.slice(1),ids:['ewj']},{previousItems:all.items,ids:[]},
    {previousItems:all.items,ids:['unknown']},{previousItems:all.items,ids:['ewj','ewj']}]){
    let calls=0;const actual=await collectFlowOutcomes(async()=>{calls++;return valid;},selection);
    assert.equal(calls,0);assert.equal(actual.status,'VERIFICATION_FAILED');assert.equal(actual.error,'INTEGRITY');
  }
});
