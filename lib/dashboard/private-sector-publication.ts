import { BlobError, BlobPreconditionFailedError } from '@vercel/blob';
import { get, put } from '../operations/production-blob.ts';
import {getCache} from '@vercel/functions';
import {createSectorReadView} from './sector-retention.ts';
import type {SectorPublication, SectorPublicationStore} from './sector-retention.ts';

class SectorStorageError extends Error {}
const strong=(etag:unknown):etag is string=>typeof etag==='string' && etag.length>0 && etag!=='*' && !/^W\//i.test(etag) && !/[\r\n]/.test(etag);
const transportFailure=(error:unknown)=>error instanceof Error&&!("digest" in error)
  &&(error.name==='AbortError'||error.name==='TimeoutError'||error instanceof TypeError&&error.message==='fetch failed');
export function createPrivateSectorStore(environment:'production'|'preview', transport={get,put}){
  const path=`dashboard-sectors/${environment}/last-valid-v1.json`;
  const store:SectorPublicationStore={
    async read(){
      try{
        const response=await transport.get(path,{access:'private',useCache:false,headers:{'Accept-Encoding':'identity'},abortSignal:AbortSignal.timeout(8000)});
        if(!response)return null;
        if(response.statusCode!==200||!response.stream||!strong(response.blob.etag)||(response.blob.size??0)>4_000_000)throw new SectorStorageError('Sector archive unreadable');
        return {value:await new Response(response.stream).json() as SectorPublication,etag:response.blob.etag};
      }catch(error){if(error instanceof BlobError||error instanceof SyntaxError||transportFailure(error))throw new SectorStorageError('Sector archive temporarily unavailable');throw error;}
    },
    async write(value,etag){
      if(etag!==undefined && !strong(etag))throw new SectorStorageError('Sector archive version unreadable');
      try{const response=await transport.put(path,JSON.stringify(value),{access:'private',addRandomSuffix:false,allowOverwrite:!!etag,
        ...(etag?{ifMatch:etag}:{}),contentType:'application/json',cacheControlMaxAge:60,abortSignal:AbortSignal.timeout(8000)});
        if(!strong(response.etag))throw new SectorStorageError('Sector write version unreadable');return response.etag;}
      catch(error){if(error instanceof BlobPreconditionFailedError||error instanceof BlobError&&/already exists/i.test(error.message))throw error;
        if(error instanceof BlobError||transportFailure(error))throw new SectorStorageError('Sector archive temporarily unavailable');throw error;}
    },
    isConflict:error=>error instanceof BlobPreconditionFailedError||error instanceof BlobError&&/already exists/i.test(error.message),
    isUnavailable:error=>error instanceof SectorStorageError,
  };
  return store;
}

export function createPrivateSectorPublication(options:Omit<Parameters<typeof createSectorReadView>[0],'store'|'cache'>){
  const environment=process.env.VERCEL_ENV==='production'?'production':'preview';
  const store = createPrivateSectorStore(environment);
  const readStore = environment === 'production' ? {...store, read:async () => {
    const {unstable_cache} = await import('next/cache.js');
    const {operationStatusTag} = await import('../operations/status-tag.ts');
    return unstable_cache(store.read.bind(store), ['sector-public-archive-v1'],
      {revalidate:86400,tags:[operationStatusTag('sector-models')]})();
  }} : store;
  const read = createSectorReadView({...options,store:readStore,
    cache:getCache({namespace:`dashboard-sectors-${environment}-v1`})});

  return async () => {
    const snapshot = await read();
    const model = snapshot.quantRisk;
    if (environment !== 'production' || model.refreshStatus !== 'current' || !model.sectorPublicationHash) return snapshot;
    const {publishedOperationState} = await import('./public-operation-status');
    const {sectorObservationDate} = await import('./adapters/sector-data-core.ts');
    const date = sectorObservationDate(model.lastUpdated);
    const state = date && await publishedOperationState('sector-models', date, model.sectorPublicationHash);
    if (state === 'verified' || state === 'pending') return snapshot;
    const held = {dataStatus:'delayed' as const, refreshStatus:'retained' as const,
      lastRefreshError:'Latest scheduled check could not be verified'};
    return {...snapshot, module:{...snapshot.module,...held}, quantRisk:{...model,...held},
      rotation:snapshot.rotation && {...snapshot.rotation,...held}};
  };
}
