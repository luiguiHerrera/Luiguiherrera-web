import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {runOperationalProcess} from '../lib/operations/journal.ts';
import {encodeJournal,decodeJournal} from '../lib/operations/hosted.ts';
import {operationalCheck} from '../lib/operations/supervisor.ts';
import {publishEdition} from '../lib/dashboard/operation-edition.ts';

const processId = 'mcclellan';
const commit = 'a'.repeat(40);
const startedMonitoring = new Date('2026-11-29T00:00:00Z');

test('synthetic two-session lifecycle distinguishes acquisition, persistence, independent visibility and verified recovery',async()=>{
  let journalBytes=null, journalVersion=0, publication=null, editionVersion=0, sourceCalls=0;
  let clock=new Date('2026-12-01T23:32:00Z');
  const journalStore={
    read:async()=>journalBytes && {journal:decodeJournal(journalBytes,processId),etag:String(journalVersion)},
    write:async(id,next,etag)=>{
      assert.equal(id,processId);
      assert.equal(etag,journalBytes?String(journalVersion):null);
      journalBytes=encodeJournal(next);
      journalVersion++;
    },
    isConflict:()=>false
  };
  const editionStore={
    read:async()=>publication && {edition:structuredClone(publication),etag:String(editionVersion)},
    write:async(next,etag)=>{
      assert.equal(etag,publication?String(editionVersion):undefined);
      publication=structuredClone(next);
      editionVersion++;
    }
  };
  const sample=(date,n)=>({date,value:[n, n+1],acquiredAt:clock.toISOString(),
    hash:createHash('sha256').update(date+':'+n).digest('hex')});
  const run=(target,restore)=>runOperationalProcess({
    store:journalStore,process:processId,commit,targetSession:target,schedulerClaim:true,now:()=>clock
  },async()=>publishEdition(editionStore,{target,initial:async()=>null,fetch:async()=>{sourceCalls++;return restore();}}));
  const readPages=edition=>({[processId]:{date:edition.date,hash:edition.hash,values:edition.value}});
  const inspect=async(es,en)=>operationalCheck(processId,clock,startedMonitoring,(await journalStore.read())?.journal??null,{es,en});
  const first=sample('2026-12-01',23);
  const initial=await run(first.date,()=>first);
  assert.equal(initial.status,'PUBLISHED');
  const initialPages=readPages(publication);
  assert.equal((await inspect(initialPages,initialPages)).checks.visibleEdition,true);
  const duplicate=await run(first.date,()=>assert.fail('duplicate reached source'));
  assert.ok(duplicate.duplicate);
  assert.equal(duplicate.runId,initial.runId);
  assert.equal(sourceCalls,1);
  clock=new Date('2026-12-02T23:32:00Z');
  const next=sample('2026-12-02',17);
  const retained=await run(next.date,()=>{throw Error('Source HTTP 503');});
  assert.equal(retained.status,'RETAINED');
  assert.equal(retained.error,'TRANSPORT');
  assert.equal(retained.effectiveDate,first.date);
  assert.equal((await editionStore.read()).edition.hash,first.hash);
  assert.equal((await inspect(initialPages,initialPages)).status,'RETAINED');
  // New instances reconstruct evidence solely by decoding the durable journal.
  clock=new Date('2026-12-02T23:46:00Z');
  const recovered=await run(next.date,()=>next);
  assert.equal(recovered.status,'PUBLISHED');
  const currentPages=readPages((await editionStore.read()).edition);
  const stale=await inspect(initialPages,initialPages);
  assert.equal(stale.cause,'PUBLIC_EDITION_MISMATCH');
  const split=await inspect(currentPages,initialPages);
  assert.equal(split.cause,'LOCALE_MISMATCH');
  const visible=await inspect(currentPages,currentPages);
  assert.equal(visible.status,'PUBLISHED');
  assert.equal(visible.visible,next.date);
  assert.equal(visible.checks.visibleParity,true);
  const durable=(await journalStore.read()).journal;
  assert.equal(durable.openIncident,null);
  assert.equal(durable.recoveries.at(-1).opened.runId,retained.runId);
  assert.equal(durable.recoveries.at(-1).recovered.runId,recovered.runId);
  assert.equal(sourceCalls,3);
  assert.equal(editionVersion,2);
});
