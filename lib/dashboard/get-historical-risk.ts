import "server-only";
import { unstable_cache } from "next/cache";
import seed from "./risk-history-seed.json";
import { fetchHistoricalRiskSource, metricsFromRiskHistory, RiskHistorySourceError, withoutRiskAcquisition, type RiskHistorySource } from "./risk-history-source";
import type { HistoricalRiskMetrics } from "./risk-metric-types";

export const HISTORICAL_RISK_CACHE_TAG = "dashboard-adjusted-risk-history-v1";

// Persist the validated adjusted closes and source hashes across requests and
// deployments, using the dashboard's existing hosted Next/Vercel Data Cache.
// A throwing refresh cannot replace its last successful history with a failure.
const loadHistoricalRisk = () => fetchHistoricalRiskSource();
const legacyKeys = [HISTORICAL_RISK_CACHE_TAG, "indicator-reference-v2"];
export const getCachedHistoricalRiskSource = unstable_cache(
  loadHistoricalRisk,
  legacyKeys,
  { revalidate: 86400, tags: [HISTORICAL_RISK_CACHE_TAG] },
);

export async function getHistoricalRiskMetrics(): Promise<HistoricalRiskMetrics> {
  if (process.env.VERCEL_ENV === "production") {
    const {getPublishedModel} = await import("./private-operation-edition");
    const published = await getPublishedModel("historical-risk");
    if (!published || published === "unavailable") {
      const read = unstable_cache(loadHistoricalRisk,legacyKeys,{revalidate:false,tags:[HISTORICAL_RISK_CACHE_TAG]});
      let previous: RiskHistorySource;
      try { previous = await withoutRiskAcquisition(read); }
      catch (error) {
        if (error instanceof Error && "digest" in error) throw error;
        previous = seed as RiskHistorySource;
      }
      return {...metricsFromRiskHistory(previous),updateStatus:"retained"};
    }
    if (published) {
      const {latestRiskSession} = await import("./risk-history-source");
      const {publishedOperationState} = await import("./public-operation-status");
      const state = await publishedOperationState("historical-risk", published.date, published.hash);
      return {...published.value, publicationHash:published.hash, updateStatus:state === "verified" && !published.retained && published.date === latestRiskSession() ? "current" : "retained"};
    }
  }
  try { return metricsFromRiskHistory(await getCachedHistoricalRiskSource()); }
  catch (error) {
    if (!(error instanceof RiskHistorySourceError)) throw error;
    // This immutable, SHA-verified AC raw archive is a last-valid cold-cache
    // history, never synthetic observations or a fresh-date replacement.
    return { ...metricsFromRiskHistory(seed as RiskHistorySource), updateStatus: "retained" };
  }
}

