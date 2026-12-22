import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { analyzePortfolioForDisplay } from "./analysis-view.ts";
import { dailySampleAdmission, type HistoryObservation } from "./engine.ts";
import { OBSERVED_METRICS_VERSION, observedCorrelations, observedCovarianceStress, observedDrawdown, observedRisk } from "./observed-metrics.ts";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/pfl-observed-metrics-0.1.0-rc.1.json", import.meta.url), "utf8"));
const close = (actual: number, expected: number) => {
  assert.ok(Number.isFinite(actual));
  const allowed = expected && Math.abs(expected) < 1e-50 ? Math.abs(expected) * 1e-9 : 1e-10 + 1e-9 * Math.abs(expected);
  assert.ok(Math.abs(actual - expected) <= allowed, `${actual} != ${expected}`);
};
const ok = <T extends { status: string }>(value: T) => {
  assert.equal(value.status, "OK");
  return value as Extract<T, { status: "OK" }>;
};

test("candidate fixture has the explicit identity", () => assert.equal(fixture.contract, OBSERVED_METRICS_VERSION));

for (const item of fixture.riskVectors) {
  test(item.id, () => {
    const { ids, weights, covariance, stress } = item;
    const correlations = ok(observedCorrelations(ids, covariance));
    correlations.matrix.forEach((row, i) => row.forEach((value, j) => {
      if (item.correlation[i][j] === null) assert.equal(value, null);
      else close(value!, item.correlation[i][j]);
    }));
    const risk = observedRisk(ids, weights, covariance);
    close(ok(risk.volatility).value, item.volatility);
    if (item.percentage === null) {
      assert.equal(risk.percentage.status, "UNAVAILABLE");
      assert.equal(risk.diversification.status, "UNAVAILABLE");
      assert.equal(risk.marginal.status, "UNAVAILABLE");
      assert.equal(risk.component.status, "UNAVAILABLE");
    } else {
      ok(risk.percentage).value.forEach((value, i) => close(value, item.percentage[i]));
      close(ok(risk.diversification).value, item.diversification);
    }
    if (!stress) return;
    const result = ok(observedCovarianceStress(ids, weights, covariance, stress.multipliers, stress.convergence));
    close(result.stressed_portfolio_volatility, stress.volatility);
    result.stressed_covariance.forEach((row, i) => row.forEach((value, j) => {
      close(value, stress.covariance[i][j]);
      assert.equal(value, result.stressed_covariance[j][i]);
      if (result.stressed_covariance[i][i] === 0) assert.equal(result.stressed_correlation[i][j], null);
    }));
    if (stress.diversification === null) assert.equal(result.metrics.diversification.status, "UNAVAILABLE");
    else close(ok(result.metrics.diversification).value, stress.diversification);
  });
}

for (const item of fixture.drawdownVectors) {
  test(item.id, () => {
    const actual = ok(observedDrawdown(fixture.drawdownDates, item.wealth));
    close(actual.maximum_drawdown, item.depth);
    assert.equal(actual.recovery_status, item.state);
    assert.deepEqual([actual.peak_date, actual.trough_date, actual.recovery_date], item.dates);
    assert.deepEqual([actual.time_to_trough, actual.recovery_time, actual.total_underwater].map(value => value?.calendar_days ?? null), item.days);
  });
}

for (const item of fixture.calendarVectors) {
  test(item.id, () => {
    const ids = item.declarations.map((_: unknown, i: number) => String(i));
    const rows = item.declarations.map((decl: {frequency: HistoryObservation["frequency"]; calendar: HistoryObservation["calendar"]; closed_dates?: string[]}, i: number) => ({
      assetId: ids[i], frequency: decl.frequency, calendar: decl.calendar, closedDates: decl.closed_dates,
    })) as HistoryObservation[];
    assert.equal(dailySampleAdmission(ids, rows, item.dates)?.observed.frequency_issue ?? null, item.issue);
  });
}

test("materially indefinite, non-finite and impossible constant rows are rejected", () => {
  for (const matrix of [
    [[1, -.7, -.7], [-.7, 1, -.7], [-.7, -.7, 1]],
    [[0, 1, 0], [1, 1, 0], [0, 0, 1]],
    [[1, Infinity, 0], [Infinity, 1, 0], [0, 0, 1]],
  ]) assert.equal(observedCorrelations(["A","B","C"], matrix).status, "UNAVAILABLE");
});

test("100 admitted daily returns preserve cash and qualify risk independently from clusters", () => {
  const dates: string[] = [];
  for (let offset = 0; dates.length < 101; offset++) {
    const date = new Date(Date.UTC(2024, 0, 1 + offset));
    if (date.getUTCDay() > 0 && date.getUTCDay() < 6) dates.push(date.toISOString().slice(0, 10));
  }
  const rate = .239317 * Math.sqrt(99 / (100 * 252));
  let level = 100;
  const holdings = [{ assetId: "ASSET", rawWeight: 60 }, { assetId: "CASH", rawWeight: 40 }];
  const rows = dates.flatMap((date, i): HistoryObservation[] => {
    if (i) level *= 1 + (i % 2 ? rate : -rate);
    const metadata = { date, currency: "USD", returnBasis: "TOTAL_RETURN", source: "fixture", provenance: "synthetic", frequency: "DAILY", calendar: "WEEKDAYS" } as const;
    return [{ ...metadata, assetId: "ASSET", value: level }, { ...metadata, assetId: "CASH", value: 100 }];
  });
  const analysis = ok(analyzePortfolioForDisplay(holdings, rows));
  const history = ok(analysis.history);
  assert.equal(ok(history.covariance).observation_count, 100);
  assert.deepEqual(ok(history.pairs).matrix, [[1, null], [null, null]]);
  assert.equal(history.clustering.status, "UNAVAILABLE");
  close(ok(history.risk).portfolio_volatility, .1435902);
  assert.equal(history.path.status, "OK");
  assert.equal(history.recovery.status, "OK");
  const short = ok(ok(analyzePortfolioForDisplay(holdings, rows.slice(0, 10))).history);
  assert.equal(short.covariance.status, "UNAVAILABLE");
  assert.equal(short.recovery.status, "OK");
});
