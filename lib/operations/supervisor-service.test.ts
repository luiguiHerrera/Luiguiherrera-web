import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectOperations } from './supervisor-service.ts';
import { operationProcesses } from './receipts.ts';

test('private inspection cannot open a producer, cross the preview boundary or claim missing evidence as publication',async t=>{
  const secret='test-only-reader-password';
  const env = {OPERATIONS_READ_SECRET:secret, VERCEL_ENV:'production', VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),
    OPERATIONS_MONITOR_SINCE:'2026-12-01T10:00:00Z'};
  for (const [k,v] of Object.entries(env)) {
    const orig=process.env[k];
    process.env[k]=v;
    t.after(()=>{if(orig===undefined) delete process.env[k]; else process.env[k]=orig;});
  }
  const touched: string[]=[];
  const fake={
    now:()=> new Date('2026-12-03T09:47:00Z'),
    readJournal:async (id:string)=> {touched.push(id); if(id==='mcclellan') throw Error('private storage transport'); return null;},
    readPublic:async (locale:string)=> {touched.push(locale);throw Error('offline');},
    readIndependent:async ()=> {touched.push('statistical-levels');throw Error('offline');},
  };
  const path='https://example.test/api/operations/status';
  const req = new Request(path,{headers:{authorization:'Bearer '+secret}});
  assert.equal((await inspectOperations(new Request(path),fake)).status,401);
  const previousCron = process.env.CRON_SECRET;
  try {
    process.env.CRON_SECRET = secret;
    assert.equal((await inspectOperations(req,fake)).status,401);
    assert.deepEqual(touched,[]);
  } finally {
    if (previousCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previousCron;
  }
  assert.equal((await inspectOperations(new Request(path,{headers:{'user-agent':'vercel-cron/1.0'}}),fake)).status,401);
  process.env.VERCEL_ENV='preview';
  assert.equal((await inspectOperations(req,fake)).status,403);
  process.env.VERCEL_ENV='production';
  delete process.env.OPERATIONS_MONITOR_SINCE;
  assert.equal((await inspectOperations(req,fake)).status,503);
  assert.deepEqual(touched,[]);
  process.env.OPERATIONS_MONITOR_SINCE=env.OPERATIONS_MONITOR_SINCE;
  const response=await inspectOperations(req,fake);
  assert.equal(response.status,200);
  assert.match(response.headers.get('Cache-Control') ?? '',/no-store/);
  const report=await response.json();
  assert.equal(report.commit,env.VERCEL_GIT_COMMIT_SHA);
  assert.equal(report.processes.length,operationProcesses.length+1);
  assert.equal(report.vixSpot?.status,'UNVERIFIED');
  assert.equal(touched.length,operationProcesses.length+3);
  assert.equal(report.processes.find((p:{process:string})=>p.process==='mcclellan').status,'VERIFICATION_FAILED');
  assert.equal(report.processes.find((p:{process:string})=>p.process==='ofr-fsi').status,'MISSED');
  assert.deepEqual(new Set(touched),new Set(['es','en','statistical-levels',...operationProcesses]));
  assert.doesNotMatch(JSON.stringify(report),/password|private storage transport|offline/);
});
