import { get, put } from '../operations/production-blob.ts';
import type {OperationalOutcome, OperationError, OperationStages} from '../operations/receipts.ts';
import {latestRiskSession} from './risk-history-source.ts';
import {acquireSectorBatch,requireCompleteSectorSnapshot,sectorModelSeed,type SectorBatch} from './adapters/sector-etfs.ts';
import {isSectorDate,SECTOR_ETFS,SectorDataUnavailableError,sectorObservationDate} from './adapters/sector-data-core.ts';
import {inspectSectorRecord,sectorSnapshotHash,type SectorPublication,type SectorPublicationStore} from './sector-retention.ts';
import {createPrivateSectorStore} from './private-sector-publication.ts';
import {sectorAcquisitionArchive,SectorProofError} from './sector-batch-proof.ts';

const symbols=SECTOR_ETFS.length;
const LEASE_MS=300_000;
const COOLDOWN_MS=30*60_000;
// Leaves time for the protected receipt and durable archive I/O in a 300-second function.
const ACQUISITION_MS=215_000;
const seedHash=sectorSnapshotHash(sectorModelSeed);

export type SectorEntitlement={reference:string;validThrough:string;dailyRequests:number;requestsPerMinute:number;
  automatedAcquisition:true;privateOriginals:true;publicDerivedResults:true};
function accessPolicy(value:string|undefined,day:string):SectorEntitlement|OperationError {
  try {
    const v=JSON.parse(value??'null') as SectorEntitlement|null;
    if(!v || typeof v.reference!=='string' || !/^[A-Za-z0-9._-]{1,80}$/.test(v.reference) || !isSectorDate(v.validThrough) || v.validThrough<day
      || v.automatedAcquisition!==true || v.privateOriginals!==true || v.publicDerivedResults!==true)return 'AUTHORIZATION';
    if(!Number.isSafeInteger(v.dailyRequests) || v.dailyRequests<symbols)return 'QUOTA';
    if(!Number.isSafeInteger(v.requestsPerMinute) || v.requestsPerMinute<=0 || delayFor(v)*10+symbols*8_000>ACQUISITION_MS)return 'CONFIGURATION';
    return v;
  }catch{return 'AUTHORIZATION';}
}
export function readSectorEntitlement(value:string|undefined,day:string):SectorEntitlement|null{
  const result=accessPolicy(value,day);
  return typeof result==='object'?result:null;
}
const delayFor=(entitlement:SectorEntitlement)=>Math.max(1200,Math.ceil(60_000/entitlement.requestsPerMinute));

type SectorJob={
  production:boolean;commit:string;keyPresent:boolean;entitlement:string|undefined;
  now:()=>number;store:SectorPublicationStore;
  acquire:(now:number,delayMs:number,beforeRequest:()=>void,transportRetry:boolean)=>Promise<SectorBatch>;
  archive:(hash:string,body:string)=>Promise<void>;
};

function sourceCategory(error:unknown):OperationError {
  if(error instanceof SectorProofError)return 'INTEGRITY';
  if(!(error instanceof SectorDataUnavailableError))return 'UNKNOWN';
  if(/HTTP 429/.test(error.message))return 'RATE_LIMIT';
  if(/quota/.test(error.message))return 'QUOTA';
  if(/HTTP 40[13]|entitlement/.test(error.message))return 'AUTHORIZATION';
  if(/timeout/i.test(error.message))return 'TIMEOUT';
  if(/transport|HTTP 5\d\d/.test(error.message))return 'TRANSPORT';
  if(/deadline/i.test(error.message))return 'TIMEOUT';
  if(/identity/i.test(error.message))return 'IDENTITY';
  if(/incomplete daily sessions/.test(error.message))return 'INTEGRITY';
  if(/stale/.test(error.message))return 'STALE';
  if(/incomplete|sessions$/.test(error.message))return 'PARTIAL_SOURCE';
  return 'INVALID_DATA';
}

export async function executeSectorJob(job:SectorJob):Promise<OperationalOutcome> {
  const started=job.now(),asOf=new Date(started).toISOString(),day=asOf.slice(0,10),target=latestRiskSession(asOf);
  const seedCut=sectorObservationDate(sectorModelSeed.quantRisk.lastUpdated)!;
  const seed:SectorPublication={schemaVersion:1,kind:'published-risk',snapshot:sectorModelSeed,
    snapshotHash:seedHash,cutoffDate:seedCut,capturedAt:asOf,lastAttemptAt:asOf,state:'complete'};
  let previous:SectorPublication|null=seedCut<=target?seed:null;
  const stages:Partial<OperationStages>={sourceChecked:false,acquired:false,validated:false,persisted:false,published:false,readBack:false};
  const held=(error:OperationError,status?:OperationalOutcome['status']):OperationalOutcome=>({
    status:status??(previous?'RETAINED':'UNAVAILABLE'),previousDate:previous?.cutoffDate??null,
    effectiveDate:previous?.cutoffDate??null,dataHash:previous?.snapshotHash??null,stages:{...stages},error,
  });
  if(!job.production)return held('AUTHORIZATION','VERIFICATION_FAILED');
  let stored:Awaited<ReturnType<SectorPublicationStore['read']>>;
  try{stored=await job.store.read();}catch{
    return {status:'VERIFICATION_FAILED',effectiveDate:null,dataHash:null,stages,error:'STORAGE'};
  }
  const inspect=(p:SectorPublication)=>inspectSectorRecord(p,seedHash,job.now,requireCompleteSectorSnapshot,e=>e instanceof SectorDataUnavailableError);
  const storedState=stored&&inspect(stored.value);
  if(storedState==='invalid')return held('INTEGRITY','VERIFICATION_FAILED');
  if(stored && storedState==='valid')previous=stored.value;
  const base=stored?.value??previous;
  if(!base)return held('STALE','UNAVAILABLE');
  if(previous?.kind==='complete' && previous.cutoffDate===target && previous.state==='complete'){
    // Reusing an already admitted edition did not perform a fresh provider query.
    return held('NOT_DUE','PENDING_SOURCE');
  }
  const access=accessPolicy(job.entitlement,day);
  if(!job.keyPresent)return held('AUTHORIZATION');
  if(typeof access==='string')return held(access);
  if(!/^[a-f0-9]{40}$/.test(job.commit))return held('CONFIGURATION','VERIFICATION_FAILED');
  const attempt=base.attempt;
  if(attempt && (!isSectorDate(attempt.target)||!isSectorDate(attempt.day)||!Number.isSafeInteger(attempt.reservations)
    ||attempt.reservations<1||!Number.isSafeInteger(attempt.requestsReserved)||attempt.requestsReserved<symbols
    ||typeof attempt.retryable!=='boolean'||attempt.day>day || attempt.target>target
    ||!Array.isArray(attempt.budget)||!attempt.budget.length||attempt.budget.some(e=>!e||!Number.isSafeInteger(e.count)||e.count<symbols||
      e.count>symbols+1||!Number.isFinite(Date.parse(e.at))||Date.parse(e.at)>started)
    ||attempt.budget.reduce((sum,e)=>sum+e.count,0)!==attempt.requestsReserved))return held('INTEGRITY','VERIFICATION_FAILED');
  const age=started-Date.parse(base.lastAttemptAt);
  // An old writer did not count requests. Its same-day consumption cannot be reconstructed at rollout.
  if(stored && !attempt && age<86_400_000+LEASE_MS)return held('QUOTA');
  if(stored && (age<0 || (base.state==='refreshing' && age<LEASE_MS)))return held('CONFLICT');
  if(attempt?.target===target && (!attempt.retryable || attempt.reservations>=2 || age<COOLDOWN_MS))
    return held(attempt.retryable?'NOT_DUE':categoryOfPrior(base.lastRefreshError));
  const budget=(attempt?.budget??[]).filter(entry=>started-Date.parse(entry.at)<86_400_000+LEASE_MS);
  const requestedToday=budget.reduce((sum,entry)=>sum+entry.count,0);
  if(requestedToday+symbols>access.dailyRequests)return held('QUOTA');
  const transportRetry=requestedToday+symbols+1<=access.dailyRequests;
  const leased:SectorPublication={...base,state:'refreshing',lastAttemptAt:asOf,
    attempt:{target,day,requestsReserved:requestedToday+symbols+Number(transportRetry),budget:[...budget,{at:asOf,count:symbols+Number(transportRetry)}],reservations:attempt?.target===target?attempt.reservations+1:1,retryable:true}};
  let fence:string;
  try{fence=await job.store.write(leased,stored?.etag);}
  catch(error){return held(job.store.isConflict(error)?'CONFLICT':'STORAGE');}
  let mode:'source'|'archive'|'publish'='source',next:SectorPublication;
  let requests=0;
  try{
    const batch=await job.acquire(started,delayFor(access),()=>{
      if(job.now()-started>ACQUISITION_MS-8_000)throw new SectorDataUnavailableError('Sector acquisition deadline');
      if(++requests>symbols+Number(transportRetry))throw new SectorProofError('Request reservation exhausted');
      stages.sourceChecked=true;
    },transportRetry);
    stages.acquired=true;
    if(batch.end!==target || (previous && batch.end<previous.cutoffDate))throw new SectorProofError('Cutoff mismatch');
    requireCompleteSectorSnapshot(batch.snapshot,started);
    const acquiredAt=new Date(job.now()).toISOString();
    const evidence=sectorAcquisitionArchive(batch,acquiredAt,job.commit,{reference:access.reference,validThrough:access.validThrough,requests});
    stages.validated=true;
    mode='archive';
    await job.archive(evidence.link.manifestHash,evidence.body);
    next={schemaVersion:1,kind:'complete',snapshot:batch.snapshot,cutoffDate:target,snapshotHash:sectorSnapshotHash(batch.snapshot),
      state:'complete',lastAttemptAt:asOf,capturedAt:acquiredAt,attempt:{...leased.attempt!,retryable:false},acquisition:evidence.link};
    mode='publish';
    await job.store.write(next,fence);
    stages.persisted=true;stages.published=true;
  }catch(error){
    const category=error instanceof SectorProofError?'INTEGRITY':mode==='source'?sourceCategory(error):job.store.isConflict(error)?'CONFLICT':'STORAGE';
    const retryable=['TRANSPORT','TIMEOUT','STORAGE','STALE'].includes(category);
    const failed:SectorPublication={...leased,state:'complete',attempt:{...leased.attempt!,retryable},lastRefreshError:category};
    try{await job.store.write(failed,fence);}catch{
      return {status:'VERIFICATION_FAILED',previousDate:previous?.cutoffDate,effectiveDate:null,dataHash:null,
        stages:{...stages,persisted:null,published:null},error:'STORAGE'};
    }
    return held(category);
  }
  try{
    const cold=await job.store.read();
    if(!cold || inspect(cold.value)!=='valid' || cold.value.snapshotHash!==next.snapshotHash
      || cold.value.acquisition?.manifestHash!==next.acquisition!.manifestHash) throw new Error('Readback mismatch');
    stages.readBack=true;
  }catch{
    return {status:'VERIFICATION_FAILED',previousDate:previous?.cutoffDate??null,effectiveDate:next.cutoffDate,
      dataHash:next.snapshotHash,sourceRevision:next.acquisition!.manifestHash,stages,error:'READER'};
  }
  return {status:'PUBLISHED',previousDate:previous?.cutoffDate??null,effectiveDate:next.cutoffDate,
    dataHash:next.snapshotHash,sourceRevision:next.acquisition!.manifestHash,stages};
}

function categoryOfPrior(raw:string|undefined):OperationError {
  return ['RATE_LIMIT','QUOTA','AUTHORIZATION','INTEGRITY','IDENTITY','INVALID_DATA','PARTIAL_SOURCE',
    'STORAGE','TIMEOUT','TRANSPORT','STALE','UNKNOWN'].includes(raw??'')?raw as OperationError:'UNKNOWN';
}

async function archiveSectorOriginals(hash:string,body:string){
  const path=`dashboard-sectors/production/acquisitions/${hash}.json`;
  await put(path,body,{access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:'application/json',
    abortSignal:AbortSignal.timeout(8_000)});
  const stored=await get(path,{access:'private',useCache:false,headers:{'Accept-Encoding':'identity'},abortSignal:AbortSignal.timeout(8_000)});
  if(!stored || stored.statusCode!==200 || stored.blob.size!==Buffer.byteLength(body) || !stored.stream
    || (await new Response(stored.stream).text())!==body)throw new SectorProofError('Original archive readback mismatch');
}

export async function runScheduledSectorRefresh():Promise<OperationalOutcome>{
  const key=process.env.ALPHA_VANTAGE_API_KEY;
  return executeSectorJob({production:process.env.VERCEL_ENV==='production',commit:process.env.VERCEL_GIT_COMMIT_SHA??'',
    keyPresent:!!key,entitlement:process.env.ALPHA_VANTAGE_SECTOR_ENTITLEMENT,now:Date.now,
    store:createPrivateSectorStore('production'),archive:archiveSectorOriginals,
    acquire:(now,delayMs,beforeRequest,transportRetry)=>acquireSectorBatch({apiKey:key!,now,delayMs,beforeRequest,transportRetry})});
}
