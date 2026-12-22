import 'server-only';
import {createHash} from 'node:crypto';
import { BlobPreconditionFailedError, BlobError } from '@vercel/blob';
import { get, put } from '../operations/production-blob.ts';
import type {DurableFlowArchive,DurableFlowStore} from './durable-flow-publication.mjs';

const byteLimit=8_000_000;
const digest=(bytes:string)=>createHash('sha256').update(bytes).digest('hex');
const strongEtag=(value:unknown):value is string=>typeof value==='string' && /^"[^"\r\n]+"$/.test(value);

function decodeArchive(body:string) {
  if(Buffer.byteLength(body)>byteLimit)throw new Error('Private flow history too large');
  const parsed=JSON.parse(body);
  const {storageVersion,archiveHash,...archive}=parsed;
  // Deployed v1 objects predate content digests. Their first authorized write upgrades them.
  if(storageVersion!==undefined || archiveHash!==undefined) {
    if(storageVersion!==2 || archiveHash!==digest(JSON.stringify(archive)))throw new Error('Private flow history integrity failed');
  }
  return {value:archive as DurableFlowArchive,legacyFormat:storageVersion===undefined};
}

export function privateFlowStore(id:'eth'|'ewj'|'btc'|'gold'|'sp500'):DurableFlowStore {
  // Preview builds can exercise persistence without mutating the production file.
  const environment=process.env.VERCEL_ENV === 'production' ? 'production'
    : process.env.VERCEL_ENV === 'preview' ? 'preview' : 'development';
  const pathname=`dashboard-flows/${environment}/${id}-history-v1.json`;
  return {
    async read() {
      // Brotli/gzip responses carry a weak W/ ETag, which If-Match must reject.
      // Read the identity representation so the version token can guard the write.
      const response=await get(pathname,{access:'private',useCache:false,headers:{'Accept-Encoding':'identity'},abortSignal:AbortSignal.timeout(8000)});
      if(!response)return null;
      if(response.statusCode!==200||!response.stream)throw new Error('Private flow history could not be read');
      if(!strongEtag(response.blob.etag))throw new Error('Unusable private flow version');
      if((response.blob.size??0)>byteLimit)throw new Error('Private flow history too large');
      return {...decodeArchive(await new Response(response.stream).text()),etag:response.blob.etag};
    },
    async write(value,etag) {
      if(etag!==undefined && !strongEtag(etag))throw new Error('Unusable private flow version');
      const body=JSON.stringify({...value,storageVersion:2,archiveHash:digest(JSON.stringify(value))});
      if(Buffer.byteLength(body)>byteLimit)throw new Error('Private flow history too large');
      await put(pathname,body,{access:'private',addRandomSuffix:false,
        allowOverwrite:Boolean(etag),...(etag?{ifMatch:etag}:{}),contentType:'application/json',
        cacheControlMaxAge:60,abortSignal:AbortSignal.timeout(8000)});
    },
    isConflict:error=>error instanceof BlobPreconditionFailedError
      ||error instanceof BlobError&&/already exists/i.test(error.message),
  };
}

