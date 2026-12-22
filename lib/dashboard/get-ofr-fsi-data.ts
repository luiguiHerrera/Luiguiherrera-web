import { AsyncLocalStorage } from "node:async_hooks";
import { unstable_cache } from "next/cache";
import { hostedCacheLoader } from "./hosted-cache-loader";
import published from "./ofr-fsi-published.json";
import { parseOfrFsiCsv, OfrFsiDataError, type OfrFsiSnapshot } from "./ofr-fsi";
import { compareOfrHistory, ofrHandover, refreshOfrFsiSnapshot } from "./ofr-fsi-source";

export const OFR_FSI_CACHE_TAG = "ofr-fsi-publication-v1";
export const ofrSeed: OfrFsiSnapshot = {
  dataset: parseOfrFsiCsv(published.csv), retrievedAt: published.retrievedAt,
  sourceHash: published.sourceHash, refreshStatus: "current",
};

/** A successful source response is checked against the hosted publication, or
 * the reviewed bundled history when storage is empty. Failed callbacks never
 * write over a valid publication. The status slot also bounds retries. */
export async function getOfrFsiData(): Promise<OfrFsiSnapshot> {
  if (process.env.VERCEL_ENV === "production") {
    const {getPublishedModel} = await import("./private-operation-edition");
    const {ofrObservationStatus} = await import("./operations-targets");
    const asOf = new Date().toISOString();
    const published = await getPublishedModel("ofr-fsi");
    if (!published || published === "unavailable" || published.date < ofrSeed.dataset.observations.at(-1)!.date) {
      const { legacySlot } = await import("./legacy-operation-slot");
      const previous = await legacySlot<OfrFsiSnapshot>([OFR_FSI_CACHE_TAG,"full-history"],OFR_FSI_CACHE_TAG).catch(() => null);
      const snapshot = ofrHandover(ofrSeed, previous, asOf);
      const cut = snapshot.dataset.observations.at(-1)!.date;
      return {...snapshot, observationStatus:ofrObservationStatus(cut, asOf), refreshStatus:"retained",lastRefreshError:"Hosted publication could not be verified"};
    }
    const {publishedOperationState} = await import("./public-operation-status");
    const state = await publishedOperationState("ofr-fsi", published.date, published.hash);
    const observationStatus = ofrObservationStatus(published.date, asOf);
    if (published.retained || state === "retained" || state === "unverified") {
      return {...published.value, observationStatus, refreshStatus:"retained", lastRefreshError:"Latest update could not be verified"};
    }
    return {...published.value, observationStatus, refreshStatus:observationStatus};
  }
  return getLegacyOfrFsi();
}
export async function getLegacyOfrFsi(): Promise<OfrFsiSnapshot> {
  const requestContext = AsyncLocalStorage.snapshot();
  let attempt: Promise<OfrFsiSnapshot> | undefined;
  let previous = ofrSeed;
  let status = { failed: true };
  let lookupOnly = false;
  const download = (): Promise<OfrFsiSnapshot> => {
    if (lookupOnly) throw new OfrFsiDataError("No cached OFR publication");
    return attempt ??= (async () => {
      const candidate = await refreshOfrFsiSnapshot(previous);
      if (candidate.refreshStatus !== "current") return candidate;
      // A newer refresh may have finished while the source was in transit. Read
      // the persistent slot from the request context (nested Next caches bypass
      // storage) immediately before accepting this response.
      const latest = await requestContext(lastPublication);
      if (latest.sourceHash === previous.sourceHash) return candidate;
      const changes = compareOfrHistory(latest.dataset, candidate.dataset);
      return changes ? { ...candidate, changes: { ...changes, previousHash: latest.sourceHash } } :
        { ...latest, refreshStatus: "retained" as const, lastRefreshError: "Official source could not be refreshed" };
    })();
  };
  // Both lookups use the same persistent publication slot. A
  // no-expiry lookup reads the last entry without refreshing or manufacturing
  // a seed entry. The hourly lookup can still trigger revalidation.
  const refreshPublication = async () => {
    if (status.failed && !attempt) throw new OfrFsiDataError("OFR retry deferred; retaining cached publication");
    const candidate = await download();
    if (candidate.refreshStatus !== "current") throw new OfrFsiDataError("OFR refresh failed; retaining cached publication");
    return candidate;
  };
  const readPublication = (revalidate: number | false) => unstable_cache(hostedCacheLoader(refreshPublication), [OFR_FSI_CACHE_TAG, "full-history"],
    { revalidate, tags: [OFR_FSI_CACHE_TAG] })();
  async function lastPublication(): Promise<OfrFsiSnapshot> {
    lookupOnly = true;
    try { return await readPublication(false); }
    catch (error) { if (!(error instanceof OfrFsiDataError)) throw error; return ofrSeed; }
    finally { lookupOnly = false; }
  }
  previous = await lastPublication();
  const readStatus = unstable_cache(hostedCacheLoader(async () => {
    const candidate = await download();
    return { failed: candidate.refreshStatus !== "current" };
  }), [OFR_FSI_CACHE_TAG, "refresh-status"], { revalidate: 3600, tags: [OFR_FSI_CACHE_TAG] });
  status = await readStatus();
  const publication = await readPublication(status.failed && !attempt ? false : 3600).catch(error => {
    if (!(error instanceof OfrFsiDataError)) throw error;
    return { ...previous, refreshStatus: "retained" as const, lastRefreshError: "Official source could not be refreshed" };
  });
  return status.failed ? { ...publication, refreshStatus: "retained", lastRefreshError: "Official source could not be refreshed" } : publication;
}
