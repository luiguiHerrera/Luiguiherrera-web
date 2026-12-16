import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {acquireSectorBatch,requireCompleteSectorSnapshot,sectorModelSeed} from './adapters/sector-etfs.ts';
import {SECTOR_ETFS,SectorDataUnavailableError} from './adapters/sector-data-core.ts';
import {createSectorReadView,type SectorPublication} from './sector-retention.ts';
import {executeSectorJob,readSectorEntitlement} from './sector-scheduled.ts';
import {riskSessionDates,latestRiskSession} from './risk-history-source.ts';
import {proveSectorBatch} from './sector-batch-proof.ts';
import {recordedOutcome} from '../operations/receipts.ts';

const valid=JSON.stringify({reference:'test-grant',validThrough:'2026-12-31',dailyRequests:25,requestsPerMinute:5,
  automatedAcquisition:true,privateOriginals:true,publicDerivedResults:true});
const start=Date.parse('2026-12-01T23:15:00Z');
const sha='a'.repeat(40);
type Inputs=Parameters<typeof executeSectorJob>[0];
function payload(sym:string,now:number) {
  const idx=SECTOR_ETFS.findIndex(e=>e.symbol===sym), target=latestRiskSession(new Date(now).toISOString());
  const dates=riskSessionDates('2026-04-01',target).slice(-100);
  return {'Meta Data':{'2. Symbol':sym},'Time Series (Daily)':Object.fromEntries(dates.map((date,i)=>[
    date,{'4. close':((12500+150*idx+2*i+((i*41+idx*17+i*i*3)%89))/100).toFixed(2)}]))};
}
function fixture() {
  let now=start, version=0,calls=0,reads=0,down=false,corruptAfterCommit=false;
  let row:{value:SectorPublication;etag:string}|null=null;
  const originals=new Map<string,string>();
  const cache={get:async()=>null,set:async()=>{}};
  const store={read:async()=>{reads++;if(down)throw Error('offline');const r=structuredClone(row);
    if(corruptAfterCommit && r?.value.acquisition)r.value.snapshotHash='bad';return r;},
    write:async(value:SectorPublication,etag?:string)=>{if(down)throw Error('offline');if(row?.etag!==etag)throw Error('conflict');
      row={value:structuredClone(value),etag:String(++version)};return row.etag;},
    isConflict:(e:unknown)=>e instanceof Error&&e.message==='conflict',isUnavailable:(e:unknown)=>e instanceof Error&&e.message==='offline'};
  let response=(s:string)=>Response.json(payload(s,now));
  const options:Inputs={production:true,commit:sha,keyPresent:true,entitlement:valid,store,now:()=>now,
    acquire:(t,delay,before,transportRetry)=>acquireSectorBatch({now:t,apiKey:'mock-only',delayMs:delay,beforeRequest:before,
      sleep:async()=>{},transportRetry,fetcher:async url=>{calls++;return response(new URL(String(url)).searchParams.get('symbol')!);}}),
    archive:async(h,b)=>{originals.set(h,b);}};
  const run=async(o:Partial<Inputs>={})=>{const outcome=await executeSectorJob({...options,...o});recordedOutcome(outcome,'sector-models');return outcome;};
  const newReader=()=>createSectorReadView({store,cache,seed:sectorModelSeed,validate:requireCompleteSectorSnapshot,
    isSourceError:e=>e instanceof SectorDataUnavailableError,now:()=>now});
  return {options,run,newReader,originals,read:()=>structuredClone(row),counts:()=>({version,calls,reads}),clock:(t:number)=>{now=t;},
    server:(f:typeof response)=>{response=f;},down:()=>{down=true;},breakReadback:()=>{corruptAfterCommit=true;}};
}
test('real production reader stays passive before and after close; scheduled acquisition advances the same-day cut and survives cold read',async()=>{
  const h=fixture();h.clock(Date.parse('2026-12-01T14:00:00Z'));
  const early=await h.newReader()();assert.match(early.quantRisk.lastUpdated,/2026-11-25/);
  assert.equal(h.counts().calls,0);assert.equal(h.counts().version,0);
  h.clock(start);const published=await h.run();assert.equal(published.status,'PUBLISHED');assert.equal(published.stages?.readBack,true);
  assert.equal(published.previousDate,'2026-11-25');assert.equal(published.effectiveDate,'2026-12-01');
  assert.equal(h.counts().calls,11);const record=h.read()!.value;
  assert.equal(record.acquisition?.observations,100);assert.equal(record.acquisition?.sourceHashes.length,11);
  const proof=JSON.parse(h.originals.get(published.sourceRevision!)!);
  for(const [i,file] of proof.manifest.files.entries())assert.equal(createHash('sha256').update(Buffer.from(proof.originals[i].base64,'base64').toString('utf8')).digest('hex'),file.sha256);
  const cold=await h.newReader()();assert.equal(cold.quantRisk.sectorPublicationHash,published.dataHash);
  assert.ok(Math.abs(cold.quantRisk.ewmaVolAnnualized!-0.67379186604922585787)<1e-11);
  assert.ok(Math.abs(cold.quantRisk.garchVolForecast!-0.67437843457272297067)<1e-11);
  const duplicate=await h.run();assert.equal(duplicate.error,'NOT_DUE');assert.equal(duplicate.stages?.sourceChecked,false);assert.equal(h.counts().calls,11);
});
test('preview, missing or expired agreement, absent key and insufficient allocation call no provider',async()=>{
  for(const change of [{production:false},{entitlement:undefined},{entitlement:valid.replace('2026-12-31','2026-11-30')},
    {entitlement:valid.replace('"dailyRequests":25','"dailyRequests":10')},{keyPresent:false},{entitlement:valid.replace('test-grant','')}]) {
    const h=fixture(),result=await h.run(change);assert.equal(result.error,change.entitlement?.includes('"dailyRequests":10')?'QUOTA':'AUTHORIZATION');assert.equal(h.counts().calls,0);
    assert.equal(h.counts().version,0);if(change.production===false)assert.equal(h.counts().reads,0);
  }
  assert.equal(readSectorEntitlement(valid.replace('"requestsPerMinute":5','"requestsPerMinute":1'),'2026-12-01'),null);
});
test('concurrent hosts reserve a single acquisition; a stale writer cannot replace a successor',async()=>{
  const h=fixture(), first=h.run(),second=h.run();
  const outcomes=await Promise.all([first,second]);assert.equal(outcomes.filter(x=>x.status==='PUBLISHED').length,1);assert.equal(h.counts().calls,11);
  let release!:()=>void,opened!:()=>void;
  const h2=fixture(),gate=new Promise<void>(r=>{release=r;}),active=new Promise<void>(r=>{opened=r;});
  const firstJob=h2.run({acquire:async(...a)=>{opened();await gate;return h2.options.acquire(...a);}});
  await active;h2.clock(start+31*60_000);assert.equal((await h2.run()).status,'PUBLISHED');const saved=h2.read();
  release();assert.notEqual((await firstJob).status,'PUBLISHED');assert.deepEqual(saved,h2.read());
});
test('quota, HTTP auth errors, identity and incomplete data retain seed and never retry under same target',async()=>{
  for (const [kind,expected] of [['quota','QUOTA'],['identity','IDENTITY'],['http','AUTHORIZATION'],['malformed','INVALID_DATA'],['429','RATE_LIMIT'],['prefix','INTEGRITY']]){
    const h=fixture();h.server(s=>{
      if(kind==='quota')return Response.json({Information:'rate limit'});
      if(kind==='identity')return Response.json(payload('XXXX',start));
      if(kind==='http'||kind==='429')return new Response('',{status:kind==='429'?429:403});
      if(kind==='malformed')return new Response('broken');
      const p=payload(s,start);if(s==='XLK')delete p['Time Series (Daily)'][Object.keys(p['Time Series (Daily)'])[0]];return Response.json(p);
    });
    const first=await h.run();assert.equal(first.error,expected);assert.equal(first.status,'RETAINED');assert.equal(first.effectiveDate,'2026-11-25');
    const before=h.counts().calls;h.clock(start+3600_000);await h.run();assert.equal(h.counts().calls,before);
  }
});
test('recoverable network error uses only its reserved extra request; too-small remaining quota stops a second batch',async()=>{
  const h=fixture();let fail=true;h.server(s=>{if(fail){fail=false;return new Response('',{status:502});}return Response.json(payload(s,start));});
  assert.equal((await h.run()).status,'PUBLISHED');assert.equal(h.counts().calls,12);
  const one=fixture();one.server(()=>new Response('',{status:503}));
  const agreement=valid.replace('"dailyRequests":25','"dailyRequests":11');
  assert.equal((await one.run({entitlement:agreement})).error,'TRANSPORT');one.clock(start+3600_000);
  assert.equal((await one.run({entitlement:agreement})).error,'QUOTA');assert.equal(one.counts().calls,1);
});
test('failed archive, storage outage, cold readback and independent-oracle mutations cannot certify a recovery',async()=>{
  const h=fixture();const failed=await h.run({archive:async()=>{throw Error('offline');}});
  assert.equal(failed.status,'RETAINED');assert.equal(failed.error,'STORAGE');assert.equal(h.read()!.value.cutoffDate,'2026-11-25');
  h.down();assert.equal((await h.run()).status,'VERIFICATION_FAILED');assert.equal((await h.newReader()()).quantRisk.garchVolForecast,sectorModelSeed.quantRisk.garchVolForecast);
  const blockedByStorage=await h.run();assert.equal(blockedByStorage.effectiveDate,null);assert.equal(blockedByStorage.dataHash,null);
  const read=fixture();read.breakReadback();assert.equal((await read.run()).error,'READER');
  const mut=fixture();const batch=await mut.options.acquire(start,1200,()=>{},false);
  for(const change of ['hash','model','duplicate date','duplicate close']){const corrupted=structuredClone(batch);
    if(change==='hash')corrupted.sources[0].sha256='0'.repeat(64);
    else if(change==='model')corrupted.snapshot.quantRisk.ewmaVolAnnualized!+=1e-5;
    else {
      const file=corrupted.sources[0];
      const text=Buffer.from(file.raw,'base64').toString('utf8');
      const original=change==='duplicate date'?text.replace(/("20\d{2}-\d{2}-\d{2}":\{"4\. close":"[^"]+"\})/,'$1,$1')
        :text.replace(/("4\. close":"[^"]+")/,'$1,$1');
      assert.notEqual(text,original);file.raw=Buffer.from(original).toString('base64');
      file.sha256=createHash('sha256').update(original).digest('hex');
    }
    assert.throws(()=>proveSectorBatch(corrupted));}
});
