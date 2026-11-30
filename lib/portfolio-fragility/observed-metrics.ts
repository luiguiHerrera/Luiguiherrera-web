import {
  compensatedDot, drawdownAnalysis, neumaierSum, unavailable, validateCovariance, validateWeights,
  type Unavailable,
} from "./engine.ts";

export const OBSERVED_METRICS_VERSION = "pfl-observed-metrics/0.1.0-rc.1";

type Metric<T> = { status: "OK"; value: T } | Unavailable;
const observed = <T>(value: T): Metric<T> => ({ status: "OK", value });

export function observedRisk(
  ids: readonly string[], weights: readonly number[], covariance: readonly (readonly number[])[],
) {
  const fail = (risk: Unavailable, volatility: Metric<number> = risk) => ({
    volatility, marginal: risk, component: risk, percentage: risk, diversification: risk, risk,
  });
  const error = validateWeights(ids, weights) ?? validateCovariance(ids, covariance);
  if (error) return fail(unavailable("INVALID_INPUT", error, [...ids]));
  const timesWeights = covariance.map(row => compensatedDot(row, weights));
  const rawVariance = compensatedDot(weights, timesWeights);
  if (!Number.isFinite(rawVariance) || rawVariance < -1e-15) {
    return fail(unavailable("INVALID_INPUT", "Portfolio variance is outside the supported numeric range.", [...ids]));
  }
  const variance = Math.max(0, rawVariance);
  const sigma = Math.sqrt(variance);
  const volatility = observed(sigma);
  if (sigma <= 1e-15) {
    return fail(unavailable("ZERO_PORTFOLIO_VOLATILITY", "Normalized risk metrics require portfolio volatility above 1e-15.", [...ids]), volatility);
  }
  const marginal = timesWeights.map(value => value / sigma);
  const component = marginal.map((value, i) => weights[i] * value);
  const percentage = component.map(value => value / sigma);
  const diversification = neumaierSum(weights.map((weight, i) => weight * Math.sqrt(covariance[i][i]))) / sigma;
  const invalid = unavailable("INVALID_INPUT", "Risk metric is outside the finite numeric range.", [...ids]);
  return {
    volatility,
    marginal: marginal.every(Number.isFinite) ? observed(marginal) : invalid,
    component: component.every(Number.isFinite) ? observed(component) : invalid,
    percentage: percentage.every(Number.isFinite) ? observed(percentage) : invalid,
    diversification: Number.isFinite(diversification) ? observed(diversification) : invalid,
    risk: [...marginal, ...component, ...percentage, diversification].every(Number.isFinite) ? {
      status: "OK" as const, covariance_times_weights: timesWeights, portfolio_variance: variance,
      portfolio_volatility: sigma, marginal_contribution: marginal, component_contribution: component,
      percentage_contribution: percentage, diversification_ratio: diversification, quality_flags: [] as string[],
    } : invalid,
  };
}

export function observedCorrelations(ids: readonly string[], covariance: readonly (readonly number[])[]) {
  const error = validateCovariance(ids, covariance);
  if (error) return unavailable("INVALID_INPUT", error, [...ids]);
  const sigma = covariance.map((row, i) => Math.sqrt(row[i]));
  const matrix = ids.map(() => ids.map<number | null>(() => null));
  for (let i = 0; i < ids.length; i++) {
    if (sigma[i] === 0) continue;
    matrix[i][i] = 1;
    for (let j = i + 1; j < ids.length; j++) {
      if (sigma[j] === 0) continue;
      const value = (covariance[i][j] / Math.min(sigma[i], sigma[j])) / Math.max(sigma[i], sigma[j]);
      // Covariance validation already rejected material bound violations. Snap only
      // the dimensionless last-bit residue, leaving the source covariance unchanged.
      matrix[i][j] = matrix[j][i] = Math.max(-1, Math.min(1, value));
    }
  }
  return {
    status: "OK" as const,
    matrix,
    undefined_asset_ids: ids.filter((_, i) => sigma[i] === 0),
  };
}

export function observedCovarianceStress(
  ids: readonly string[], weights: readonly number[], covariance: readonly (readonly number[])[],
  multipliers: readonly number[], convergence: number,
) {
  const error = validateWeights(ids, weights);
  if (error || multipliers.length !== ids.length ||
      multipliers.some(value => !Number.isFinite(value) || value < 0) ||
      !Number.isFinite(convergence) || convergence < 0 || convergence > 1) {
    return unavailable("INVALID_INPUT", error ?? "Volatility stress inputs are invalid.", [...ids]);
  }
  const correlations = observedCorrelations(ids, covariance);
  if (correlations.status !== "OK") return correlations;
  const sigma = covariance.map((row, i) => Math.sqrt(row[i]) * multipliers[i]);
  if (sigma.some((value, i) => !Number.isFinite(value * value) ||
      (covariance[i][i] > 0 && multipliers[i] > 0 && value * value === 0))) {
    return unavailable("INVALID_INPUT", "Stressed variances exceed the representable numeric range.", [...ids]);
  }
  const matrix = ids.map(() => ids.map(() => 0));
  const stressedCorrelation = ids.map(() => ids.map<number | null>(() => null));
  for (let i = 0; i < ids.length; i++) {
    if (sigma[i] === 0) continue;
    for (let j = i; j < ids.length; j++) {
      const original = correlations.matrix[i][j];
      if (sigma[j] === 0 || original === null) continue;
      const converged = i === j ? 1 : (1 - convergence) * original + convergence;
      stressedCorrelation[i][j] = stressedCorrelation[j][i] = converged;
      matrix[i][j] = matrix[j][i] = sigma[i] * converged * sigma[j];
    }
  }
  const metrics = observedRisk(ids, weights, matrix);
  if (metrics.volatility.status !== "OK") return metrics.volatility;
  return {
    status: "OK" as const,
    stressed_covariance: matrix,
    stressed_correlation: stressedCorrelation,
    stressed_asset_volatility: sigma,
    stressed_portfolio_volatility: metrics.volatility.value,
    metrics,
  };
}

type Duration = { calendar_days: number; observations: number };
function duration(dates: readonly string[], from: number, to: number): Duration {
  return {
    calendar_days: (Date.parse(dates[to]) - Date.parse(dates[from])) / 86_400_000,
    observations: to - from,
  };
}

export function observedDrawdown(dates: readonly string[], wealth: readonly number[]) {
  const legacy = drawdownAnalysis(dates, wealth);
  if (legacy.status !== "OK") return legacy;
  const underwater = legacy.underwater_periods as {
    originating_peak_date: string; start_date: string; trough_date: string; end_date: string | null; depth: number;
  }[];
  const drawdown = legacy.drawdown as number[];
  const selected = underwater.find(period => Math.abs(period.depth - Number(legacy.maximum_drawdown)) <= 1e-12);
  if (!selected) {
    return {
      status: "OK" as const, recovery_status: "NO_DRAWDOWN" as const, drawdown,
      maximum_drawdown: Number(legacy.maximum_drawdown), peak_date: null, trough_date: null,
      recovery_date: null, time_to_trough: null, recovery_time: null, total_underwater: null, underwater_periods: underwater,
    };
  }
  const peak = dates.indexOf(selected.originating_peak_date);
  const trough = dates.indexOf(selected.trough_date);
  const recovered = selected.end_date !== null;
  const end = recovered ? dates.indexOf(selected.end_date!) : dates.length - 1;
  return {
    status: "OK" as const,
    recovery_status: recovered ? "RECOVERED" as const : "NOT_RECOVERED_BY_AS_OF" as const,
    drawdown, maximum_drawdown: Number(legacy.maximum_drawdown), peak_date: selected.originating_peak_date,
    trough_date: selected.trough_date, recovery_date: selected.end_date,
    time_to_trough: duration(dates, peak, trough), recovery_time: recovered ? duration(dates, trough, end) : null,
    total_underwater: duration(dates, peak, end), underwater_periods: underwater,
  };
}
