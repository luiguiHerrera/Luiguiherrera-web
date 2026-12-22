import { BlobError, BlobPreconditionFailedError } from '@vercel/blob';
import { get, put } from '../operations/production-blob.ts';
import type { VxRecord } from './vx-publication.ts';

const strongEtag = (etag: unknown): etag is string => typeof etag === "string" && /^"[^"\r\n]+"$/.test(etag);
const transportError = (e: unknown) => e instanceof BlobError ||
  e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError' || e.message === 'fetch failed');
export function privateVxStore(environment: 'production' | 'preview') {
  const path = `dashboard-vx/${environment}/last-valid-v1.json`;
  return {
    async read() {
      const response = await get(path, {access:'private', useCache:false, headers:{'Accept-Encoding':'identity'}, abortSignal:AbortSignal.timeout(6000)});
      if (!response) return null;
      if (response.statusCode !== 200 || !response.stream || !strongEtag(response.blob.etag) || response.blob.size > 65536) throw new RangeError('Unreadable VX publication');
      return {value: await new Response(response.stream).json() as VxRecord, etag:response.blob.etag};
    },
    async write(record: VxRecord, etag?: string) {
      if (etag !== undefined && !strongEtag(etag)) throw new RangeError("Unusable VX archive version");
      await put(path, JSON.stringify(record), {access:'private', addRandomSuffix:false, allowOverwrite:!!etag,
        ...(etag ? {ifMatch:etag} : {}), contentType:'application/json', cacheControlMaxAge:60, abortSignal:AbortSignal.timeout(6000)});
    },
    conflict: (e: unknown) => e instanceof BlobPreconditionFailedError || e instanceof BlobError && /already exists/i.test(e.message),
    unavailable: (e: unknown) => !(e instanceof BlobPreconditionFailedError || e instanceof BlobError && /already exists/i.test(e.message)) &&
      (transportError(e) || e instanceof SyntaxError || e instanceof RangeError),
  };
}
