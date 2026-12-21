import "server-only";
import { get, put } from '../operations/production-blob.ts';
import {unstable_cache} from "next/cache";
import {hostedCacheLoader} from "./hosted-cache-loader";
import {DataAttemptError, hashData, type Edition, type EditionStore, type ModelPublications} from "./operation-edition";

export const PUBLISHED_MODELS_TAG = "dashboard-operation-edition-v1";
export const editionTag = (id: keyof ModelPublications) => PUBLISHED_MODELS_TAG + "-" + id;

export function productionEditionStore<K extends keyof ModelPublications>(id: K): EditionStore<ModelPublications[K]> {
  const pathname = 'dashboard-publication/production/' + id + '-v1.json';
  function guard() {
    if (process.env.VERCEL_ENV !== "production") throw new Error("Production edition access denied");
  }
  return {
    async read() {
      guard();
      const reply = await get(pathname,{access:"private",useCache:false,headers:{"Accept-Encoding":"identity"},abortSignal:AbortSignal.timeout(6000)});
      if (!reply) return null;
      if (reply.statusCode !== 200 || !reply.stream || !reply.blob.etag || /^W\//i.test(reply.blob.etag) || reply.blob.size > 6_000_000) throw new Error("Invalid edition response");
      let envelope;
      try { envelope = JSON.parse(await new Response(reply.stream).text()); }
      catch (error) {
        if (error instanceof SyntaxError) throw new DataAttemptError("INTEGRITY");
        throw error;
      }
      const e = envelope?.edition;
      const model = e?.value;
      let modelDate: unknown, modelHash: unknown;
      if (id === "ofr-fsi") {
        const last = Array.isArray(model?.dataset?.observations) ? model.dataset.observations.at(-1) : null;
        modelDate = Number.isFinite(last?.fsi) ? last.date : null;
        modelHash = model?.sourceHash;
      } else if (id === "mcclellan") {
        modelDate = model?.cutoffDate;
        modelHash = model?.publicationHash;
      } else {
        modelDate = model?.spy?.lastUpdated === model?.absorption?.lastUpdated ? model?.spy?.lastUpdated : null;
        modelHash = model?.publicationHash;
      }
      if (envelope?.schema !== 1 || envelope.id !== id || !e || e.hash !== modelHash || e.date !== modelDate || !/^[0-9a-f]{64}$/.test(e.hash) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(e.date) || !Number.isFinite(Date.parse(e.acquiredAt)) ||
          hashData(JSON.stringify(e)) !== envelope.checksum) throw new DataAttemptError("INTEGRITY");
      return {edition:e as Edition<ModelPublications[K]>,etag:reply.blob.etag};
    },
    async write(edition, etag) {
      guard();
      const body = JSON.stringify({schema:1,id,edition,checksum:hashData(JSON.stringify(edition))});
      if (Buffer.byteLength(body) > 6_000_000) throw new Error("Edition too large");
      await put(pathname,body,{access:"private",addRandomSuffix:false,allowOverwrite:Boolean(etag),...(etag ? {ifMatch:etag} : {}),
        contentType:"application/json",cacheControlMaxAge:60,abortSignal:AbortSignal.timeout(8000)});
    },
  };
}

type PublicationId = keyof ModelPublications;
type ReadEdition<K extends PublicationId> = Edition<ModelPublications[K]> & {retained?: true};
const warm = new Map<PublicationId, {deployment: string; edition: Edition<ModelPublications[PublicationId]>}>();

export async function getPublishedModel<K extends PublicationId>(id: K): Promise<ReadEdition<K> | null | "unavailable"> {
  if (process.env.VERCEL_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return null;
  const deployment = process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "";
  const memory = warm.get(id);
  const known = deployment && memory?.deployment === deployment ? memory.edition as Edition<ModelPublications[K]> : null;
  const read = unstable_cache(hostedCacheLoader(async () => (await productionEditionStore(id).read())?.edition ?? null),
    [editionTag(id)], {revalidate:86400,tags:[editionTag(id)]});
  try {
    const current = await read();
    if (known && (!current || current.date < known.date || current.date === known.date && current.acquiredAt < known.acquiredAt)) {
      return {...known,retained:true};
    }
    if (current && deployment) warm.set(id,{deployment,edition:current});
    return current;
  } catch (error) {
    if (error instanceof Error && "digest" in error) throw error;
    if (known) return {...known,retained:true};
    return "unavailable";
  }
}
