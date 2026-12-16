import "server-only";
import { unstable_cache } from "next/cache.js";
import { hostedCacheLoader } from "./hosted-cache-loader";
import { buildMcClellanData, fetchMcClellanSource, McClellanSourceError } from "./mcclellan-source.mjs";
import { createDevelopmentSourceCache } from "./development-source-cache.mjs";

export const MCCLELLAN_CACHE_TAG = "dashboard-mcclellan-source-v1";
// Only validated, complete, calendar-closed candidates enter persistent Next/Vercel cache.
// A failed background refresh keeps the previous successful entry.
const readPersistentMcClellanSource = unstable_cache(
  hostedCacheLoader(() => fetchMcClellanSource()),
  [MCCLELLAN_CACHE_TAG, "closed-sessions"],
  { revalidate: process.env.NODE_ENV === "development" ? false : 3600, tags: [MCCLELLAN_CACHE_TAG] },
);
const getDevelopmentMcClellanSource = createDevelopmentSourceCache({
  load: () => fetchMcClellanSource(),
  readPrevious: () => readPersistentMcClellanSource(),
  isSourceError: error => error instanceof McClellanSourceError,
});
export const getCachedMcClellanSource = () => process.env.NODE_ENV === "development"
  ? getDevelopmentMcClellanSource("mcclellan")
  : readPersistentMcClellanSource();

export async function getMcClellanData() {
  if (process.env.VERCEL_ENV === "production") {
    const {getPublishedModel} = await import("./private-operation-edition");
    const published = await getPublishedModel("mcclellan");
    if (!published || published === "unavailable") {
      const {legacySlot} = await import("./legacy-operation-slot");
      const previous = await legacySlot<Awaited<ReturnType<typeof fetchMcClellanSource>>>([MCCLELLAN_CACHE_TAG,"closed-sessions"],MCCLELLAN_CACHE_TAG).catch(() => null);
      return previous ? {...buildMcClellanData(previous), retained:true} : null;
    }
    if (published) {
      const {latestRiskSession} = await import("./risk-history-source");
      const {publishedOperationState} = await import("./public-operation-status");
      const state = await publishedOperationState("mcclellan", published.date, published.hash);
      return {...published.value, retained:!!published.retained || state !== "verified", publicationHash:published.hash, stale:published.date < latestRiskSession()};
    }
  }
  try {
    // Freshness is evaluated at consumption time, independently of the cached calculation.
    return buildMcClellanData(await getCachedMcClellanSource());
  } catch (error) {
    if (!(error instanceof McClellanSourceError)) throw error;
    if (error.validatedSource) return buildMcClellanData(error.validatedSource);
    console.warn("[dashboard:mcclellan] Source unavailable; no fabricated fallback");
    return null;
  }
}
