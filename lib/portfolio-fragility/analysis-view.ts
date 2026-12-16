import { analyzePortfolio, behaviourClusters, changeHolding, concentrationMetrics, correlationFromCovariance, directStress, historicalReplay, removeHolding, type Analysis, type HistoryObservation, type Holding, type ReplayWindowId, type Unavailable } from "./engine.ts";
import { observedCorrelations, observedCovarianceStress, observedDrawdown, observedRisk } from "./observed-metrics.ts";
import { scenarioMultipliers, scenarioValues, type Scenario } from "./session.ts";

type Historical = Extract<Analysis["history"], { status: "OK" }>;
type CandidateAnalysis = Omit<Analysis, "history"> & { history: Unavailable | (Historical & {
  metrics: ReturnType<typeof observedRisk> | Unavailable;
  pairs: ReturnType<typeof observedCorrelations>;
  recovery: ReturnType<typeof observedDrawdown>;
}) };

// analyzePortfolio propagates a history-alignment INVALID_INPUT to the top level, so a valid
// portfolio with a malformed history is indistinguishable from a malformed portfolio. Re-running the
// same entry point without history isolates the origin: if the portfolio alone analyses, the failure
// belongs in the history slot where every other history failure already lives.
export function analyzePortfolioForDisplay(
  holdings: readonly Holding[], history: readonly HistoryObservation[],
): CandidateAnalysis | Unavailable {
  const full = analyzePortfolio(holdings, history);
  if (full.status === "OK") {
    if (full.normalization.status !== "OK") return full.normalization;
    if (full.history.status !== "OK") return { ...full, history: full.history };
    const h = full.history; const { asset_ids: ids, normalized_weights: weights } = full.normalization;
    const metrics = h.covariance.status === "OK" ? observedRisk(ids, weights, h.covariance.covariance_annual) : h.covariance;
    const pairs = h.covariance.status === "OK" ? observedCorrelations(ids, h.covariance.covariance_annual) : h.covariance;
    const recovery = h.path.status === "OK" ? observedDrawdown(h.dates, h.path.wealth as number[]) : h.path;
    return { ...full, history: { ...h, metrics, pairs, recovery, risk: "risk" in metrics ? metrics.risk : metrics } };
  }
  if (!history.length) return full;
  const capitalOnly = analyzePortfolio(holdings, []);
  return capitalOnly.status === "OK" ? { ...capitalOnly, history: full } : full;
}

export function replayForDisplay(holdings: readonly Holding[], history: readonly HistoryObservation[], episode: ReplayWindowId):
  Unavailable | (Extract<ReturnType<typeof historicalReplay>, { status: "OK" }> & { recovery: ReturnType<typeof observedDrawdown> }) {
  const replay = historicalReplay(holdings, history, episode);
  if (replay.status !== "OK") return replay;
  return { ...replay, recovery: observedDrawdown(replay.dates as string[], replay.wealth as number[]) };
}

export function largestPositions(ids: string[], weights: number[]) {
  const weight = Math.max(...weights);
  return { ids: ids.filter((_, i) => weights[i] === weight), weight };
}

// Presentation facts are projected from the actual engine sample, never the full CSV row count.
export function historyEvidence(analysis: Analysis | Unavailable | null, rows: HistoryObservation[]) {
  if (!analysis || analysis.status !== "OK" || analysis.history.status !== "OK" || analysis.normalization.status !== "OK") return null;
  const h = analysis.history; const returns = h.returns;
  const count = h.covariance.status === "OK" ? h.covariance.observation_count : 0;
  const usedDates = count && returns.status === "OK" ? returns.dates.slice(-count) : [];
  const used = new Set(usedDates);
  const sample: { start: string; end: string }[] = [];
  for (let i = 1; i < h.dates.length; i++) {
    if (!used.has(h.dates[i])) continue;
    const tail = sample.at(-1);
    if (tail?.end === h.dates[i - 1]) tail.end = h.dates[i];
    else sample.push({ start: h.dates[i - 1], end: h.dates[i] });
  }
  const active = rows.filter((row) => analysis.normalization.status === "OK" && analysis.normalization.asset_ids.includes(row.assetId));
  return {
    start: sample[0]?.start, end: sample.at(-1)?.end, count, sample,
    candidateCount: Math.max(0, h.dates.length - 1),
    excludedCount: returns.status === "OK" ? returns.excluded_gap_end_dates.length : null,
    eligibleCount: returns.status === "OK" ? returns.dates.length : null,
    pathCount: h.dates.length, pathStart: h.dates[0], pathEnd: h.dates.at(-1),
    currency: h.currency, basis: h.returnBasis,
    sources: [...new Set(active.map((row) => row.source))], provenance: [...new Set(active.map((row) => row.provenance))],
    gaps: returns.status === "OK" ? returns.excluded_gap_end_dates : [], lowSample: count > 0 && count < 252,
    synthetic: active.some((row) => /synthetic|sint[eé]tic/i.test(row.source + " " + row.provenance)),
  };
}

export function scenarioResult(ids: string[], weights: number[], scenario: Scenario, historical: Analysis["history"] | null) {
  const shocks = scenarioValues(scenario, ids);
  const multipliers = scenarioMultipliers(scenario, ids);
  const direct = shocks ? directStress(ids, weights, shocks) : null;
  const covariance = historical?.status === "OK" && historical.covariance.status === "OK" && multipliers
    ? observedCovarianceStress(ids, weights, historical.covariance.covariance_annual, multipliers, scenario.lambda) : null;
  const stressedRisk = covariance?.status === "OK" ? covariance.metrics.risk : null;
  return { direct, covariance, stressedRisk };
}

export function experimentResult(analysis: Analysis | Unavailable | null, operation: "remove" | "change", selected: string, target: number, scenario: Scenario) {
  if (!analysis || analysis.status !== "OK" || analysis.normalization.status !== "OK") return null;
  const { asset_ids: ids, normalized_weights: weights } = analysis.normalization;
  const changed = operation === "remove" ? removeHolding(ids, weights, selected) : changeHolding(ids, weights, selected, target / 100);
  if (changed.status !== "OK") return { changed, concentration: null, risk: null, groups: null, stress: null, largest: null };
  const w = changed.normalized_weights; const h = analysis.history;
  const concentration = concentrationMetrics(ids, w);
  const riskMetrics = h.status === "OK" && h.covariance.status === "OK" ? observedRisk(ids, w, h.covariance.covariance_annual) : null;
  const risk = riskMetrics?.risk ?? null;
  // The kernel retains zero rows in counterfactuals. Project its active submatrix for groups only.
  const active = ids.map((id, i) => ({ id, i })).filter(({ i }) => w[i] > 0);
  let groups: ReturnType<typeof behaviourClusters> | null = null;
  if (h.status === "OK" && h.covariance.status === "OK") {
    const { covariance_daily, observation_count } = h.covariance;
    const activeIds = active.map(({ id }) => id);
    const submatrix = active.map(({ i }) => active.map(({ i: j }) => covariance_daily[i][j]));
    const correlation = correlationFromCovariance(activeIds, submatrix);
    groups = correlation.status === "OK"
      ? behaviourClusters(activeIds, active.map(({ i }) => w[i]), correlation.correlation, observation_count)
      : correlation;
  }
  return { changed, concentration, risk, riskMetrics, groups, largest: largestPositions(ids, w), stress: scenarioResult(ids, w, scenario, h) };
}
