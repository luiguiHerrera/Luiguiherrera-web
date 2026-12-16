import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {isOperationJournal, operationLeaseMs, recoverOperationalFlows, runOperationalProcess} from './journal.ts';
import type {OperationStore} from './journal.ts';
import {authorizeProductionCron, decodeJournal, encodeJournal, executeHostedProcess, matchesBearer, readHostedJournal} from './hosted.ts';
import {flowEvidenceHash, recordedOutcome, scheduledDateFor, statusHttpCode, withinOperationSlot} from './receipts.ts';
import type {OperationJournal, OperationalOutcome, ProcessId} from './receipts.ts';

const sample:OperationalOutcome={status:'PUBLISHED',effectiveDate:'2026-12-01',previousDate:'2026-11-30',
  dataHash:'a'.repeat(64),stages:{sourceChecked:true,acquired:true,validated:true,persisted:true,published:true,readBack:true}};
const unchanged:OperationalOutcome={...sample,status:'UNCHANGED',stages:{...sample.stages,published:false,persisted:false}};
const conflict=Symbol('ETag conflict');
function setup(){
  let ms=Date.parse('2026-12-02T23:15:00Z');
  let version=0;
  let bytes:string|null=null;
  let failRead=false;
  let blockWriteAt=-1;
  let failReadAfterWriteAt=-1;
  let casConflicts=0;
  const store:OperationStore = {
    read:async p=>{
      if(failRead || version===failReadAfterWriteAt)throw Error('offline');
      return bytes===null?null:{journal:decodeJournal(bytes,p),etag:String(version)};
    },
    write:async (p,journal,etag)=>{
      if(version===blockWriteAt)throw Error('offline');
      if(casConflicts>0){casConflicts--;throw conflict;}
      if((bytes!==null?String(version):null)!==etag)throw conflict;
      assert.equal(journal.process,p);
      bytes=encodeJournal(journal); version++;
    },
    isConflict:e=>e===conflict,
  };
  const id:ProcessId='mcclellan';
  const options={store,process:id,targetSession:'2026-12-01',schedulerClaim:true,commit:'0'.repeat(40),now:()=>new Date(ms)};
  const run=(work:()=>Promise<OperationalOutcome>)=>runOperationalProcess(options,work);
  return {run,store,id,options,journal:()=>JSON.parse(bytes!).journal as OperationJournal,raw:()=>bytes,
    advance:(delta:number)=>{ms+=delta;}, blockRead:()=>{failRead=true;}, blockWrite:(v:number)=>{blockWriteAt=v;},
    blockReadAfterWrite:(v:number)=>{failReadAfterWriteAt=v;}, injectedConflicts:(v:number)=>{casConflicts=v;}};
}

test('RUNNING is durable before acquisition; a simultaneous duplicate never calls a provider',async()=>{
  const h=setup();
  let resolve!:()=>void;
  const wait=new Promise<void>(r=>{resolve=r;});
  let bothStarted!:()=>void;
  const started=new Promise<void>(r=>{bothStarted=r;});
  let count=0;
  const work=async()=>{count++;bothStarted(); await wait;return sample;};
  const first=h.run(work);
  await started;
  assert.equal(h.journal().recent[0].status,'RUNNING');
  const second=await h.run(work);
  assert.equal(second.status,'RUNNING');assert.ok(second.duplicate);
  resolve();
  const qualified=await first;
  assert.equal(qualified.runId,second.runId);assert.ok(qualified.receiptPersisted);assert.equal(count,1);
  assert.equal(qualified.status,'PUBLISHED');assert.equal(h.journal().lastPublished?.dataHash,sample.dataHash);
  const completedDuplicate=await h.run(async()=>{assert.fail('duplicate provider request');});
  assert.equal(completedDuplicate.runId,qualified.runId);assert.ok(completedDuplicate.duplicate);
});
test('CAS conflict on cold creation is bounded and never enables an unreserved acquisition',async()=>{
  const h=setup();h.injectedConflicts(4);
  const r=await h.run(async()=>{assert.fail('CAS never succeeded');});
  assert.equal(r.error,'CONFLICT');assert.equal(r.status,'VERIFICATION_FAILED');assert.equal(h.raw(),null);
});
test('unreadable storage and failed admission of the start leave the provider untouched',async()=>{
  for(const action of ['read','write']){
    const h=setup();
    if(action==='read')h.blockRead();else h.blockWrite(0);
    const r=await h.run(async()=>{assert.fail('unreserved acquisition');});
    assert.equal(r.status,'VERIFICATION_FAILED');assert.equal(r.error,'STORAGE');assert.equal(r.receiptPersisted,false);
  }
  const h=setup();
  const missingCommit=await runOperationalProcess({...h.options,commit:null},async()=>{assert.fail();});
  assert.equal(missingCommit.error,'CONFIGURATION');assert.equal(h.raw(),null);
});
test('an acquisition interrupted after start can be reclaimed; a late writer cannot close the replacement',async()=>{
  const h=setup();
  let finish!:()=>void,signal!:()=>void;
  const armed=new Promise<void>(r=>{signal=r;});
  const pause=new Promise<void>(r=>{finish=r;});
  const first=h.run(async()=>{signal();await pause;return sample;});
  await armed;h.advance(operationLeaseMs+1);
  const replacement=await h.run(async()=>sample);
  finish();
  const stale=await first;
  assert.equal(stale.error,'CONFLICT');assert.equal(replacement.status,'PUBLISHED');
  const j=h.journal();
  assert.equal(j.recent.length,2);assert.equal(j.recent[0].error,'INTERRUPTED');
  assert.equal(j.recoveries[0].opened.runId,stale.runId);assert.equal(j.lastPublished?.runId,replacement.runId);
});
test('a failed finish or read-back never claims persisted operational evidence',async()=>{
  const a=setup();a.blockWrite(1);
  const failed=await a.run(async()=>sample);
  assert.equal(failed.status,'VERIFICATION_FAILED');assert.equal(failed.receiptPersisted,false);
  assert.equal(a.journal().recent[0].status,'RUNNING');
  const b=setup();b.blockReadAfterWrite(2);
  const unreadable=await b.run(async()=>sample);
  assert.equal(unreadable.status,'VERIFICATION_FAILED');assert.equal(unreadable.receiptPersisted,false);
  assert.equal(b.journal().lastPublished?.status,'PUBLISHED');
});
test('same-day transient failures allow at most one retry after a delay; forbidden reasons cannot retry',async()=>{
  const h=setup();let calls=0;
  const transient=async():Promise<OperationalOutcome>=>{calls++;return {status:'FAILED',error:'TRANSPORT'};};
  await h.run(transient);assert.ok((await h.run(transient)).duplicate);
  h.advance(operationLeaseMs+1);assert.equal((await h.run(transient)).duplicate,false);
  h.advance(operationLeaseMs+1);assert.ok((await h.run(transient)).duplicate);assert.equal(calls,2);
  for(const error of ['QUOTA','RATE_LIMIT','METHOD','IDENTITY','INTEGRITY','AUTHORIZATION'] as const){
    const fixed=setup();
    await fixed.run(async()=>({status:'FAILED',error}));
    fixed.advance(2*operationLeaseMs);
    assert.ok((await fixed.run(async()=>{assert.fail('uncapped retry');})).duplicate);
  }
});
test('recent evidence is bounded while an outstanding incident and the last qualified cut outlive rotation',async()=>{
  const h=setup(),day=86_400_000;
  const first=await h.run(async()=>sample);
  h.advance(day);
  const incident=await h.run(async()=>({status:'RETAINED',effectiveDate:'2026-12-01',error:'TIMEOUT'}));
  for(let n=0;n<43;n++){h.advance(day);await h.run(async()=>({status:'PENDING_SOURCE'}));}
  assert.equal(h.journal().recent.length,40);assert.equal(h.journal().openIncident?.runId,incident.runId);
  assert.equal(h.journal().lastPublished?.runId,first.runId);
  h.advance(day);
  const recovered=await h.run(async()=>unchanged);
  assert.equal(h.journal().openIncident,null);assert.equal(h.journal().recoveries[0].recovered.runId,recovered.runId);
  for(let n=0;n<10;n++){
    h.advance(day);await h.run(async()=>({status:'FAILED',error:'STORAGE'}));
    h.advance(day);await h.run(async()=>sample);
  }
  assert.equal(h.journal().recoveries.length,8);
});
test('malformed dates, unverifiable successes, secrets in unexpected fields and unsupported asset IDs are rejected or redacted',async()=>{
  for(const data of [{...sample,effectiveDate:'2026-02-29'}, {...sample,dataHash:'https://example.invalid/?token=TEST_ONLY'},
    {...sample,stages:{sourceChecked:true}}, {status:'UNCHANGED',effectiveDate:'2026-12-01'},
    {status:'RETAINED'}, {status:'PARTIAL',items:[{id:'unknown',status:'FAILED'}]}] as OperationalOutcome[]){
    const h=setup();const r=await h.run(async()=>data);
    assert.equal(r.status,'VERIFICATION_FAILED');assert.equal(r.error,'INTEGRITY');
    assert.doesNotMatch(h.raw()!,/token=TEST_ONLY/);
  }
  const h=setup();
  const r=await h.run(async()=>({...sample,url:'https://example.invalid/?key=NEVERSTORE'}));
  assert.equal(r.status,'PUBLISHED');assert.doesNotMatch(h.raw()!,/NEVERSTORE|https:/);
  const x=setup();
  assert.equal((await x.run(async()=>{throw Error('https://invalid/?key=NEVERSTORE');})).status,'FAILED');
  assert.doesNotMatch(x.raw()!,/NEVERSTORE/);
});
test('incomplete financial evidence cannot close an incident, including inside flow receipts',async()=>{
  for (const bad of [
    {...sample,stages:{...sample.stages,readBack:undefined}},
    {...sample,stages:{...sample.stages,readBack:false}},
    {...unchanged,dataHash:null},
    {...unchanged,stages:{...unchanged.stages,readBack:null}},
    {...unchanged,stages:{...unchanged.stages,readBack:false}},
  ]) {
    const h=setup();
    const opened=await h.run(async()=>({status:'FAILED',error:'INTEGRITY'}));
    h.advance(86_400_000);
    const attempt=await h.run(async()=>bad);
    assert.equal(attempt.status,'VERIFICATION_FAILED');
    assert.equal(attempt.error,'INTEGRITY');
    assert.equal(h.journal().lastVerified,null);
    assert.equal(h.journal().openIncident?.runId,opened.runId);
    assert.deepEqual(h.journal().recoveries,[]);
    assert.throws(()=>recordedOutcome({status:'PARTIAL',items:[{...bad,id:'btc'}]},'capital-flows'));
    const cold=h.journal();
    cold.recent[1]={...cold.recent[1],...bad,stages:{...cold.recent[1].stages,...bad.stages},error:null} as typeof cold.recent[number];
    assert.throws(()=>decodeJournal(encodeJournal(cold),h.id));
  }
});
test('successful flow receipts require five individually successful vehicles and the actual common cut',()=>{
  const items=(['sp500','gold','btc','eth','ewj'] as const).map(id=>({...sample,id}));
  const published={...sample,items,dataHash:flowEvidenceHash(items)};
  const equal={...unchanged,items,dataHash:published.dataHash};
  for (const group of [sample,{...published,items:items.slice(1)},equal,
    {...published,dataHash:'b'.repeat(64)},
    {...published,items:[...items.slice(0,4),{...items[4],status:'PENDING_SOURCE' as const}]},
    {...published,items:items.map(item=>({...item,effectiveDate:'2026-11-30'}))}]) {
    assert.throws(()=>recordedOutcome(group,'capital-flows'));
  }
  assert.doesNotThrow(()=>recordedOutcome(published,'capital-flows'));
  const selective=[...items.slice(0,4),{...unchanged,id:'ewj' as const}];
  assert.doesNotThrow(()=>recordedOutcome({...equal,items:selective},'capital-flows',['ewj']));
  assert.throws(()=>recordedOutcome({...published,items:selective},'capital-flows',['ewj']));
});
test('pending flow group cannot hide a missing, invalid, duplicated or failed member',()=>{
  const items=(['sp500','gold','btc','eth'] as const).map(id=>({...sample,id}));
  const waiting={id:'ewj' as const,status:'PENDING_SOURCE' as const,effectiveDate:'2026-11-30'};
  const pending:OperationalOutcome={status:'PENDING_SOURCE',items:[...items,waiting]};
  assert.doesNotThrow(()=>recordedOutcome(pending,'capital-flows'));
  for(const subset of [undefined,items,[...items,{...sample,id:'ewj' as const}],
    [...items,items[0]],[...items,{...waiting,error:'INTEGRITY' as const}],
    [...items.slice(1),{id:'sp500' as const,status:'FAILED' as const},waiting]]) {
    assert.throws(()=>recordedOutcome({...pending,items:subset},'capital-flows'));
  }
});
test('outdated readback and manual requests cannot resolve a later scheduled incident',async()=>{
  for(const manual of [true,false]){
    const h=setup();
    const opened=await h.run(async()=>({status:'RETAINED',error:'STALE',effectiveDate:'2026-11-30'}));
    h.advance(86_400_000);
    const valid=await runOperationalProcess({...h.options,schedulerClaim:!manual},
      async()=>({...unchanged,effectiveDate:manual?'2026-12-01':'2026-11-30'}));
    assert.equal(valid.status,'UNCHANGED');
    assert.equal(h.journal().openIncident?.runId,opened.runId);
    assert.equal(h.journal().recoveries.length,0);
    h.advance(86_400_000);
    const recovery=await h.run(async()=>unchanged);
    assert.equal(h.journal().openIncident,null);
    assert.equal(h.journal().recoveries[0].recovered.runId,recovery.runId);
    const cold=h.journal();
    cold.recoveries[0].recovered=cold.recent[1];
    assert.throws(()=>decodeJournal(encodeJournal(cold),h.id));
  }
});
test('item evidence preserves separate data dates and never upgrades the aggregate',()=>{
  const partial=recordedOutcome({status:'PARTIAL',items:[{id:'sp500',...sample},
    {id:'ewj',status:'RETAINED',effectiveDate:'2026-11-27',error:'STALE'}]},'capital-flows');
  assert.equal(partial.status,'PARTIAL');assert.deepEqual(partial.stages.published,null);
  assert.deepEqual(partial.items?.map(i=>[i.id,i.status,i.effectiveDate]),[
    ['sp500','PUBLISHED','2026-12-01'],['ewj','RETAINED','2026-11-27']]);
});
test('a fresh reader verifies the private envelope and refuses malformed state even with recalculated SHA',async()=>{
  const h=setup();await h.run(async()=>sample);
  const cold=decodeJournal(h.raw()!,h.id);assert.equal(cold.lastPublished?.effectiveDate,'2026-12-01');
  assert.throws(()=>decodeJournal(h.raw()!.replaceAll('2026-12-01','2026-12-02'),h.id));
  assert.throws(()=>decodeJournal(h.raw()!,'ofr-fsi'));
  const invalid=structuredClone(cold); invalid.recent[0].finishedAt='2000-01-01T00:00:00Z';
  const encoded=JSON.stringify({sha256:createHash('sha256').update(JSON.stringify(invalid)).digest('hex'),journal:invalid});
  assert.throws(()=>decodeJournal(encoded,h.id));assert.equal(isOperationJournal({},h.id),false);
});
test('UTC slot for delayed historical risk stays on preceding scheduled date across midnight',()=>{
  for(const id of ['historical-risk','sector-models'] as const) {
    assert.equal(scheduledDateFor(id,new Date('2026-12-03T22:59:59Z')),'2026-12-02');
    assert.equal(scheduledDateFor(id,new Date('2026-12-03T23:02Z')),'2026-12-03');
    assert.equal(scheduledDateFor(id,new Date('2026-12-03T00:14Z')),'2026-12-02');
    assert.equal(withinOperationSlot(id,'2026-12-02',Date.parse('2026-12-03T00:14:59.999Z')),true);
    assert.equal(withinOperationSlot(id,'2026-12-02',Date.parse('2026-12-03T00:15Z')),false);
  }
  assert.equal(scheduledDateFor('ofr-fsi',new Date('2026-12-03T17:02Z')),'2026-12-03');
  assert.equal(scheduledDateFor('historical-risk',new Date('2026-12-03T23:15Z')),'2026-12-03');
  assert.equal(scheduledDateFor('mcclellan',new Date('2027-01-01T00:01Z')),'2026-12-31');
});
test('preview blocks writes and provider access even with a valid bearer and scheduler user-agent',async t=>{
  const previous=process.env.VERCEL_ENV,secret=process.env.CRON_SECRET;
  t.after(()=>{if(previous===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=previous;
    if(secret===undefined)delete process.env.CRON_SECRET;else process.env.CRON_SECRET=secret;});
  process.env.VERCEL_ENV='preview';process.env.CRON_SECRET='test-only';
  const request=new Request('https://example.invalid/',{headers:{authorization:'Bearer test-only','user-agent':'vercel-cron/1.0'}});
  assert.equal(authorizeProductionCron(request)?.status,403);
  const r=await executeHostedProcess('ofr-fsi',null,request,async()=>{assert.fail('preview must not run a producer');});
  assert.equal(r.error,'AUTHORIZATION');await assert.rejects(readHostedJournal('ofr-fsi'));
  process.env.VERCEL_ENV='production';
  assert.equal(authorizeProductionCron(request),null);
  const spoof=new Request('https://example.invalid/',{headers:{'user-agent':'vercel-cron/1.0'}});
  assert.equal(authorizeProductionCron(spoof)?.status,401);
  assert.equal(matchesBearer(spoof,undefined),false);
});
test('HTTP success alone is never sufficient and incomplete results are visible to the scheduler',()=>{
  assert.equal(statusHttpCode('PUBLISHED'),200);assert.equal(statusHttpCode('UNCHANGED'),200);
  assert.equal(statusHttpCode('PENDING_SOURCE'),202);
  for(const s of ['PARTIAL','FAILED','RETAINED','MISSED','VERIFICATION_FAILED','UNAVAILABLE'] as const)assert.equal(statusHttpCode(s),503);
});
test('private journal requests identity representation; a weak ETag can never be used for a conditional write',async()=>{
  const {createOperationStore}=await import('./hosted.ts');
  const h=setup();await h.run(async()=>sample);const payload=h.raw()!;
  const calls:string[]=[];
  let etag='W/"test-version"';
  const client:Parameters<typeof createOperationStore>[0]={
    get:async(path,options)=>{
      assert.equal(path,'dashboard-operations/production/v1/mcclellan.json');
      assert.equal(options.useCache,false);assert.equal(new Headers(options.headers).get('accept-encoding'),'identity');
      calls.push('read');
      return {statusCode:200,stream:new Response(payload).body!,headers:new Headers(),blob:{
        etag,size:payload.length,url:'',downloadUrl:'',pathname:path,contentDisposition:'',contentType:'application/json',
        cacheControl:'private',uploadedAt:new Date(),}};
    },
    put:async(path,body,options)=>{
      assert.equal(options?.ifMatch,etag);assert.equal(options?.allowOverwrite,true);assert.equal(body,payload);
      calls.push('write');return {url:'',downloadUrl:'',pathname:path,contentType:'application/json',contentDisposition:'',etag};
    },
  };
  const writer=createOperationStore(client);
  await assert.rejects(writer.read('mcclellan'));
  await assert.rejects(writer.write('mcclellan',h.journal(),etag));
  etag='"test-version"';
  const original=await writer.read('mcclellan');assert.ok(original);
  await writer.write('mcclellan',original.journal,original.etag);
  assert.deepEqual(calls,['read','read','write']);
});
test('a stored receipt with extra sensitive fields cannot be exposed or written back, even under a self-declared envelope hash',async()=>{
  const h=setup();await h.run(async()=>sample);
  for (const extra of ['authorization','url']) {
    const j=h.journal();
    Object.assign(j.recent[0],{[extra]:'local-fixture-private-value'});
    assert.throws(()=>decodeJournal(encodeJournal(j),h.id));
  }
});
test('a write acknowledgement without a readable start is not permission to acquire data',async()=>{
  const h=setup();h.blockReadAfterWrite(1);
  const r=await h.run(async()=>{assert.fail('provider must not be called without a confirmed start');});
  assert.equal(r.status,'VERIFICATION_FAILED');assert.equal(r.error,'STORAGE');assert.equal(r.receiptPersisted,false);
});
test('a malformed or untrusted journal is an integrity failure and never starts a new blank history',async()=>{
  const h=setup();
  const invalidStore:OperationStore={...h.store,read:async()=>{decodeJournal('broken','mcclellan');return null;}};
  const r=await runOperationalProcess({...h.options,store:invalidStore},async()=>{assert.fail();});
  assert.equal(r.error,'INTEGRITY');assert.equal(r.status,'VERIFICATION_FAILED');assert.equal(h.raw(),null);
});

function flowRecoveryTest(){
  const h=setup();
  h.advance(-16*3_600_000);
  const options={...h.options,process:'capital-flows' as const};
  const items:OperationalOutcome['items']=[
    {id:'sp500',...sample},{id:'btc',...sample},
    {id:'gold',status:'RETAINED',effectiveDate:'2026-11-30',error:'QUOTA'},
    {id:'eth',status:'RETAINED',effectiveDate:'2026-11-30',error:'INTEGRITY'},
    {id:'ewj',status:'PENDING_SOURCE',effectiveDate:'2026-11-30'}];
  return {h, options, items,
    first:()=>runOperationalProcess(options,async()=>({status:'PARTIAL',items,error:'PARTIAL_SOURCE'})),
    afternoon:()=>h.advance(10*3_600_000)};
}
test('the afternoon recovery cannot invent the morning acquisition, override a different UUID, or act outside the scheduled window',async()=>{
  const {h,first,options,afternoon}=flowRecoveryTest();
  const noWork=async()=>{assert.fail('provider cannot be requested');};
  assert.equal(await recoverOperationalFlows(options,'absent',noWork),null);
  const primary=await first();
  assert.equal(await recoverOperationalFlows(options,primary.runId,noWork),null);
  afternoon();
  assert.equal(await recoverOperationalFlows(options,'unrelated',noWork),null);
  assert.equal(await recoverOperationalFlows({...options,schedulerClaim:false},primary.runId,noWork),null);
  h.advance(24*3_600_000);
  assert.equal(await recoverOperationalFlows(options,primary.runId,noWork),null);
  assert.equal(h.journal().recent.length,1);
});
test('afternoon CAS recovers only eligible IDs and preserves all earlier evidence; a duplicate cannot start a third run',async()=>{
  const {h,first,options,afternoon,items}=flowRecoveryTest();
  const morning=await first();afternoon();
  let active!:()=>void,release!:()=>void;
  const started=new Promise<void>(r=>{active=r;});
  const pause=new Promise<void>(r=>{release=r;});
  const recovery=recoverOperationalFlows(options,morning.runId,async (claim,receipt,ids)=>{
    assert.deepEqual(ids,['ewj']);assert.equal(receipt.runId,morning.runId);assert.equal(claim.retryOf,morning.runId);
    assert.deepEqual(claim.retriedItems,['ewj']);active();await pause;return {status:'PARTIAL',items};
  });
  await started;
  const duplicate=await recoverOperationalFlows(options,morning.runId,async()=>{assert.fail();});
  assert.equal(duplicate?.status,'RUNNING');assert.equal(duplicate?.duplicate,true);
  release();const done=await recovery;
  assert.ok(done?.receiptPersisted);assert.equal(done.retryOf,morning.runId);
  const third=await recoverOperationalFlows(options,morning.runId,async()=>{assert.fail();});
  assert.equal(third?.runId,done.runId);assert.equal(h.journal().recent.length,2);
  assert.equal(h.journal().recent[0].status,'PARTIAL');
  assert.deepEqual(h.journal().recent[1].retriedItems,['ewj']);
  assert.ok(isOperationJournal(h.journal(),'capital-flows'));
});
test('healthy, unauthorised or integrity-blocked morning members do not qualify; delayed and transient members do',async()=>{
  for (const reason of ['IDENTITY','METHOD','RATE_LIMIT','QUOTA','AUTHORIZATION','INTEGRITY','INVALID_DATA','TRANSPORT','STALE','TIMEOUT','STORAGE'] as const){
    const {h,options,afternoon,items}=flowRecoveryTest();
    const morning=await runOperationalProcess(options,async()=>({status:'PARTIAL',items:items.map(i=>i.id==='ewj'?{...i,status:'RETAINED',error:reason}:i)}));
    afternoon();
    let called=0;
    const r=await recoverOperationalFlows(options,morning.runId,async (_,__,ids)=>{
      called++;assert.deepEqual(ids,['ewj']);return {status:'PARTIAL',items};
    });
    const permitted=['STALE','TIMEOUT','TRANSPORT','STORAGE'].includes(reason);
    assert.equal(called,Number(permitted));assert.equal(Boolean(r),permitted);assert.equal(h.journal().recent.length,permitted?2:1);
  }
  const {options,afternoon,items}=flowRecoveryTest();
  const successes=items.map(i=>({...sample,id:i.id}));
  const good=await runOperationalProcess(options,async()=>({...sample,items:successes,dataHash:flowEvidenceHash(successes)}));
  assert.equal(good.status,'PUBLISHED');
  afternoon();
  assert.equal(await recoverOperationalFlows(options,good.runId,async()=>{assert.fail();}),null);
});

test('selective recovery accepts early Hobby invocations and the existing grace, and rejects both outside boundaries',async()=>{
  for(const [clock,allowed] of [['16:59:59.999',false],['17:00:00',true],['17:02:00',true],['17:59:59',true],
    ['18:14:59.999',true],['18:15:00',false]] as const) {
    const {h,first,options,items}=flowRecoveryTest();
    const morning=await first();
    h.advance(Date.parse('2026-12-02T'+clock+'Z') - Date.parse(morning.startedAt));
    let calls=0;
    const run=await recoverOperationalFlows(options,morning.runId,async(_start,_previous,ids)=>{
      calls++;assert.deepEqual(ids,['ewj']);return {status:'PARTIAL',items};
    });
    assert.equal(calls,Number(allowed),clock);
    assert.equal(run?.retryOf??null,allowed?morning.runId:null,clock);
  }
});

test('a selective retry cannot replace a nonretryable failed item with fabricated financial proof',async()=>{
  const {h,options,first,afternoon,items}=flowRecoveryTest();
  const morning=await first();afternoon();
  const fabricated=items.map(item=>({...sample,id:item.id}));
  const recovery=await recoverOperationalFlows(options,morning.runId,async(_start,_previous,ids)=>{
    assert.deepEqual(ids,['ewj']);
    return {...sample,items:fabricated,dataHash:flowEvidenceHash(fabricated)};
  });
  assert.equal(recovery?.status,'VERIFICATION_FAILED');
  assert.equal(recovery?.error,'INTEGRITY');
  assert.equal(h.journal().openIncident?.runId,morning.runId);
  assert.equal(h.journal().recoveries.length,0);
});
