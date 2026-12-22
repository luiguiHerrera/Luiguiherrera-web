import {latestRiskSession} from "./risk-history-source.ts";
import {createHash} from 'node:crypto';
import {buildUnavailableSectorResult, sectorObservationDate, SectorObservationDateError} from './adapters/sector-data-core.ts';
import type {DashboardDataSource} from "./types.ts";
import type {SectorEtfsResult} from './adapters/sector-data-core.ts';

export const SECTOR_RETAINED_NOTE='Se conserva el último corte sectorial validado con su fecha original. Actualización pendiente.';
const DAY=86_400_000,LEASE=300_000;
const DATE_REPAIR = 'Stored sector publication has inconsistent observation dates';
export type SectorPublication={schemaVersion:1;kind:'complete'|'published-risk';snapshot:SectorEtfsResult;cutoffDate:string;snapshotHash:string;capturedAt:string;lastAttemptAt:string;state:'refreshing'|'complete';lastRefreshError?:string;attempt?:SectorAttempt;acquisition?:SectorAcquisitionLink};
export type SectorAttempt={target:string;day:string;reservations:number;requestsReserved:number;budget:{at:string;count:number}[];retryable:boolean};
export type SectorAcquisitionLink={schema:'sector-acquisition/1';manifestHash:string;sourceHashes:string[];start:string;end:string;observations:number};
export type SectorPublicationStore={read():Promise<{value:SectorPublication;etag:string}|null>;write(value:SectorPublication,etag?:string):Promise<string>;isConflict(error:unknown):boolean;isUnavailable(error:unknown):boolean};
type PublicationCache={get(key:string):Promise<unknown>;set(key:string,value:unknown,options:{ttl:number}):Promise<unknown>};
export const sectorSnapshotHash=(snapshot:SectorEtfsResult)=>createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
const dateOf=(snapshot:SectorEtfsResult)=>sectorObservationDate(snapshot?.quantRisk?.lastUpdated);

export function presentSectorPublication(record:SectorPublication,now=Date.now()):SectorEtfsResult {
  const retained=record.kind==='published-risk'||record.state==='refreshing'||!!record.lastRefreshError
    ||record.cutoffDate!==latestRiskSession(new Date(now).toISOString());
  const annotate=<T extends DashboardDataSource>(source:T):T=>({...source,
    dataStatus:retained?'delayed':'automated',refreshStatus:retained?'retained':'current',
    lastRefreshError:record.lastRefreshError,retrievedAt:record.kind === "published-risk" ? undefined : record.capturedAt,
    reliabilityNote:source.reliabilityNote+(retained?' '+SECTOR_RETAINED_NOTE:''),
  });
  return {module:record.snapshot.rotation?annotate(record.snapshot.module):record.snapshot.module,
    rotation:record.snapshot.rotation?{...record.snapshot.rotation,...annotate(record.snapshot.rotation)}:null,
    quantRisk:{...annotate(record.snapshot.quantRisk),sectorPublicationHash:record.snapshotHash}};
}

export function inspectSectorRecord(value: unknown, seedHash: string|null, now: () => number,
    validate: (snapshot:SectorEtfsResult,now:number,allowStale:boolean)=>SectorEtfsResult, isSourceError:(error:unknown)=>boolean): 'valid' | 'date-mismatch' | 'invalid' {
    const p = value as SectorPublication;
    if (p?.schemaVersion !== 1 || !['complete','published-risk'].includes(p.kind) || !['refreshing','complete'].includes(p.state)
        || !p.snapshot || !Number.isFinite(Date.parse(p.capturedAt)) || !Number.isFinite(Date.parse(p.lastAttemptAt))
        || sectorSnapshotHash(p.snapshot) !== p.snapshotHash) return 'invalid';
    if (p.kind === 'complete') {
      try { validate(p.snapshot, now(), true); }
      catch (error) {
        // This older writer derived its envelope date from the model. Only its
        // intact, identified date defect can be recovered via a new acquisition.
        const oldLabel = p.snapshot.quantRisk?.lastUpdated;
        const oldCut = typeof oldLabel === 'string' ? oldLabel.match(/\d{4}-\d{2}-\d{2}/)?.[0] : undefined;
        if (error instanceof SectorObservationDateError && p.cutoffDate === oldCut) return 'date-mismatch';
        if (isSourceError(error)) return 'invalid';
        throw error;
      }
    } else if (p.snapshotHash !== seedHash) return 'invalid';
    const date = dateOf(p.snapshot);
    return date && date === p.cutoffDate && date <= latestRiskSession(new Date(now()).toISOString()) ? 'valid' : 'invalid';
  }

export function createSectorPublicationReader({store,cache,seed,load,readLegacy,validate,isSourceError,now=Date.now}:{
  store:SectorPublicationStore;cache:PublicationCache;seed:SectorEtfsResult|null;
  load:()=>Promise<SectorEtfsResult>;readLegacy?:()=>Promise<SectorEtfsResult>;
  validate:(snapshot:SectorEtfsResult,now:number,allowStale:boolean)=>SectorEtfsResult;
  isSourceError:(error:unknown)=>boolean;now?:()=>number;
}) {
  let pending:Promise<SectorEtfsResult>|undefined;
  const seedHash=seed?sectorSnapshotHash(seed):null;
  const inspect=(value:unknown)=>inspectSectorRecord(value,seedHash,now,validate,isSourceError);
  const valid = (value:unknown):value is SectorPublication => inspect(value) === 'valid';
  const cachedRead=async()=>{try{return await cache.get('publication');}catch(error){if(error instanceof Error&&'digest' in error)throw error;return null;}};
  const cachedWrite=async(record:SectorPublication)=>{try{await cache.set('publication',record,{ttl:3600});}catch(error){if(error instanceof Error&&'digest' in error)throw error;/* The file is authoritative. */}};
  async function read():Promise<SectorEtfsResult> {
    const instant=now(),asOf=new Date(instant).toISOString();
    const seedCut=seed && dateOf(seed);
    const backup: SectorPublication | undefined = seed && seedCut && seedCut <= latestRiskSession(asOf)
      ? {schemaVersion:1,kind:'published-risk',snapshot:seed,cutoffDate:seedCut,snapshotHash:seedHash!,capturedAt:asOf,lastAttemptAt:asOf,state:'complete'}
      : undefined;
    const cached=await cachedRead();
    if(valid(cached)){
      const age=instant-Date.parse(cached.lastAttemptAt);
      if(age<(cached.state==='refreshing'?LEASE:DAY))return presentSectorPublication(cached,instant);
    }
    let stored:{value:SectorPublication;etag:string}|null;
    try{stored=await store.read();}catch(error){
      if(!store.isUnavailable(error))throw error;
      if(valid(cached))return presentSectorPublication({...cached,lastRefreshError:'Sector storage temporarily unavailable'},instant);
      if(backup)return presentSectorPublication({...backup,lastRefreshError:'Sector storage temporarily unavailable'},instant);
      return buildUnavailableSectorResult('Sector storage unavailable and no validated backup');
    }
    const storedStatus = stored && inspect(stored.value);
    const repairRecord = storedStatus === 'date-mismatch' ? stored!.value : undefined;
    const fallback = valid(cached) ? cached : backup;
    const retainedOrUnavailable = (reason:string) => fallback
      ? presentSectorPublication({...fallback,lastRefreshError:reason},instant) : buildUnavailableSectorResult(reason);
    if (repairRecord?.lastRefreshError === DATE_REPAIR) {
      const age = instant - Date.parse(repairRecord.lastAttemptAt);
      if (age >= 0 && age < (repairRecord.state === 'refreshing' ? LEASE : DAY)) return retainedOrUnavailable(DATE_REPAIR);
    }
    if(storedStatus === 'invalid'){
      // Never overwrite an unreadable or corrupt last-good file with a reconstruction.
      if(backup)return presentSectorPublication({...backup,lastRefreshError:'Stored sector publication failed validation'},instant);
      return buildUnavailableSectorResult('No validated sector backup');
    }
    if(stored && !repairRecord){
      const age=instant-Date.parse(stored.value.lastAttemptAt);
      if(age<(stored.value.state==='refreshing'?LEASE:DAY)){await cachedWrite(stored.value);return presentSectorPublication(stored.value,instant);}
    }
    let previous=repairRecord ? fallback : stored?.value;
    if(!previous && !repairRecord && readLegacy){
      try{const snapshot=validate(await readLegacy(),instant,true);previous={schemaVersion:1,kind:'complete',snapshot,
        cutoffDate:dateOf(snapshot)!,snapshotHash:sectorSnapshotHash(snapshot),capturedAt:asOf,lastAttemptAt:asOf,state:'complete'};
      }catch(error){if(!isSourceError(error))throw error;}
    }
    previous ??= backup;
    // Reserve the daily attempt before contacting the provider. The file CAS
    // coalesces independent instances, languages and deployments, not just one process.
    let leaseEtag:string|undefined;
    const leaseBase = repairRecord ?? previous;
    if(leaseBase){
      const lease={...leaseBase,lastAttemptAt:asOf,state:'refreshing' as const,...(repairRecord && {lastRefreshError:DATE_REPAIR})};
      try{leaseEtag=await store.write(lease,stored?.etag);if(!repairRecord)await cachedWrite(lease);}
      catch(error){
        if(store.isConflict(error)){const latest=await store.read();if(latest&&valid(latest.value)){await cachedWrite(latest.value);return presentSectorPublication(latest.value,instant);}}
        if(!store.isUnavailable(error)&&!store.isConflict(error))throw error;
        return previous ? presentSectorPublication({...previous,lastRefreshError:'Sector storage temporarily unavailable'},instant) : retainedOrUnavailable('Sector storage temporarily unavailable');
      }
    }
    let candidate:SectorPublication;
    try{
      const snapshot=validate(await load(),instant,false),cutoffDate=dateOf(snapshot)!;
      if(previous && cutoffDate < previous.cutoffDate) throw new SectorPublicationRegressionError('Sector provider cutoff moved backwards');
      if(previous?.kind === 'complete' && cutoffDate === previous.cutoffDate) {
        const updated = new Map(snapshot.rotation!.sectors.map(sector => [sector.etfTicker, sector.dailyReturns.length]));
        if(previous.snapshot.rotation!.sectors.some(sector => (updated.get(sector.etfTicker) ?? 0) < sector.dailyReturns.length)) {
          throw new SectorPublicationRegressionError('Sector revision shortened the history of the same closing session');
        }
      }
      candidate={schemaVersion:1,kind:'complete',snapshot,cutoffDate,snapshotHash:sectorSnapshotHash(snapshot),
        capturedAt:new Date(now()).toISOString(),lastAttemptAt:asOf,state:'complete'};
    }catch(error){
      if(!isSourceError(error)&&!(error instanceof SectorPublicationRegressionError))throw error;
      // Only scheduling metadata can change on an inconsistent old archive.
      // Its source bytes and hash survive failed repairs and are never served.
      const last = repairRecord ?? previous;
      if(!last)return buildUnavailableSectorResult('Sector source unavailable and no validated backup');
      candidate={...last,lastAttemptAt:asOf,state:'complete',lastRefreshError:repairRecord ? DATE_REPAIR : error instanceof Error?error.message:'Sector refresh unavailable'};
    }
    try{
      await store.write(candidate,leaseEtag??stored?.etag);
      if (repairRecord && candidate.lastRefreshError) return retainedOrUnavailable(DATE_REPAIR);
      await cachedWrite(candidate);
      return presentSectorPublication(candidate,instant);
    }
    catch(error){
      if(store.isConflict(error)){const latest=await store.read();if(latest&&valid(latest.value))return presentSectorPublication(latest.value,instant);}
      if(!store.isUnavailable(error)&&!store.isConflict(error))throw error;
      return previous?presentSectorPublication({...previous,lastRefreshError:'Sector storage temporarily unavailable'},instant):buildUnavailableSectorResult('Sector publication could not be saved');
    }
  }
  return ()=>pending??=(read().finally(()=>{pending=undefined;}));
}
class SectorPublicationRegressionError extends Error {}

// Public reads can serve an existing archive, a validated cache, or the dated bundled output.
// There is deliberately no acquisition callback in this interface.
export function createSectorReadView({store,cache,seed,validate,isSourceError,now=Date.now}:
    Pick<Parameters<typeof createSectorPublicationReader>[0],'store'|'cache'|'seed'|'validate'|'isSourceError'|'now'>) {
  const seedHash=seed && sectorSnapshotHash(seed);
  let lastRead:SectorPublication|undefined;
  let pending:Promise<SectorEtfsResult>|undefined;
  async function read():Promise<SectorEtfsResult> {
    const instant=now(), asOf=new Date(instant).toISOString();
    const available=(v:unknown):v is SectorPublication=>inspectSectorRecord(v,seedHash,()=>instant,validate,isSourceError)==='valid';
    let reason='No complete sector archive';
    try {
      const current=await store.read();
      if(current && available(current.value)) {
        if(lastRead && current.value.cutoffDate < lastRead.cutoffDate && available(lastRead)) {
          return presentSectorPublication({...lastRead,lastRefreshError:'Sector archive returned an older closing session'},instant);
        }
        if(current.value.snapshotHash!==lastRead?.snapshotHash) {
          try { await cache.set('publication',current.value,{ttl:3600}); }
          catch(error){ if(error instanceof Error && 'digest' in error)throw error; }
        }
        lastRead=current.value;
        return presentSectorPublication(current.value,instant);
      }
      if(current)reason='Stored sector publication failed validation';
    } catch(error) {
      if(!store.isUnavailable(error))throw error;
      reason='Sector storage temporarily unavailable';
    }
    if(available(lastRead))return presentSectorPublication({...lastRead,lastRefreshError:reason},instant);
    try {
      const prior=await cache.get('publication');
      if(available(prior)){
        lastRead=prior;
        return presentSectorPublication({...prior,lastRefreshError:reason},instant);
      }
    } catch(error){ if(error instanceof Error && 'digest' in error)throw error; }
    const cut=seed && dateOf(seed);
    return seed && seedHash && cut && cut<=latestRiskSession(asOf)
      ? presentSectorPublication({schemaVersion:1,kind:'published-risk',snapshot:seed,snapshotHash:seedHash,cutoffDate:cut,
          state:'complete',capturedAt:asOf,lastAttemptAt:asOf,lastRefreshError:reason},instant)
      : buildUnavailableSectorResult(reason);
  }
  // Concurrent requests share the read, so an earlier response cannot overwrite a newer close.
  return ()=>pending??=(read().finally(()=>{pending=undefined;}));
}
