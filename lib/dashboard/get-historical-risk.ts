import "server-only";
import { unstable_cache } from "next/cache";
import seed from "./risk-history-seed.json";
import publishedCut from "./risk-published-20261218.json";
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

// This is the last public SPY/absorption pair from e6cb4320, including its original references.
const handover = publishedCut as HistoricalRiskMetrics;
function coversHandover(metrics: HistoricalRiskMetrics) {
  return metrics.spy.status === "available" && metrics.absorption.status === "available" &&
    Number.isFinite(metrics.spy.var95) && Number.isFinite(metrics.spy.es95) && Number.isFinite(metrics.absorption.ratio) &&
    (metrics.spy.lastUpdated ?? "") >= publishedCut.spy.lastUpdated &&
    metrics.spy.lastUpdated === metrics.absorption.lastUpdated;
}

// The cross-deployment cache contains JSON from older releases. Check its shape
// before invoking the typed model, which checks provenance and the price windows.
function hasCachedHistoryShape(source: RiskHistorySource | null | undefined) {
  const isPriceSeries = (prices: RiskHistorySource["spy"]) =>
    Array.isArray(prices) && prices.every(point => typeof point?.date === "string" && Number.isFinite(point.close));
  return source?.schema === "dashboard-adjusted-risk-history.v1" &&
    typeof source.cutoffDate === "string" && typeof source.acquiredAt === "string" &&
    Array.isArray(source.provenance) && source.provenance.every(entry =>
      typeof entry?.symbol === "string" && typeof entry.sha256 === "string" && entry.adjustedClose === true) &&
    isPriceSeries(source.spy) && Array.isArray(source.sectors) &&
    source.sectors.every(sector => typeof sector?.symbol === "string" && isPriceSeries(sector.prices));
}

// Keep the legacy cache key and loader. A cold read cannot acquire from Yahoo.
export async function readRetainedRiskHistory(asOf?: string) {
  const read = unstable_cache(loadHistoricalRisk,legacyKeys,{revalidate:false,tags:[HISTORICAL_RISK_CACHE_TAG]});
  let source: RiskHistorySource;
  try { source = await withoutRiskAcquisition(read); }
  catch (error) {
    if (error instanceof Error && "digest" in error) throw error;
    return null;
  }
  if (!hasCachedHistoryShape(source)) return null;
  try {
    const metrics = metricsFromRiskHistory(source,asOf);
    return coversHandover(metrics) ? {source,metrics} : null;
  } catch (error) {
    if (error instanceof RiskHistorySourceError && !("digest" in error)) return null;
    throw error;
  }
}

export async function getHistoricalRiskMetrics(): Promise<HistoricalRiskMetrics> {
  if (process.env.VERCEL_ENV === "production") {
    const {getPublishedModel} = await import("./private-operation-edition");
    const published = await getPublishedModel("historical-risk");
    if (!published || published === "unavailable") {
      const previous = await readRetainedRiskHistory();
      return previous ? {...previous.metrics,updateStatus:"retained"} : handover;
    }
    if (published) {
      if (!coversHandover(published.value)) return handover;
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

