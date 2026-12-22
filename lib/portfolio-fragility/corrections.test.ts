import assert from "node:assert/strict";
import test from "node:test";
import { analyzePortfolio, covarianceStress, drawdownAnalysis, historicalReplay, portfolioRisk, sampleCovariance, simpleReturns, staticSharePath, type HistoryObservation } from "./engine.ts";
import { buildDemoHistory, HistoryImportError, parseHistoryCsv } from "./demo-data.ts";
import { activeHistory, initialSession, sessionReducer, type Session } from "./session.ts";

const history = (dates: string[], levels: number[], assetId = "A", metadata: Partial<HistoryObservation> = {}) =>
  dates.map((date, index): HistoryObservation => ({ assetId, date, value: levels[index], currency: "USD",
    returnBasis: "TOTAL_RETURN", source: "fixture", provenance: "fixture", ...metadata }));
const one = [{ assetId: "A", rawWeight: 1 }];
const five = ["2024-01-08", "2024-01-09", "2024-01-10", "2024-01-11", "2024-01-12"];
const daily = { frequency: "DAILY", calendar: "WEEKDAYS" } as const;
function dateRange(step: number, weekdays = false) {
  return Array.from({ length: 155 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i * step)))
    .filter((date) => !weekdays || ![0, 6].includes(date.getUTCDay())).slice(0, 101)
    .map((date) => date.toISOString().slice(0, 10));
}
function evaluate(rows: HistoryObservation[], holdings = one) {
  const result = analyzePortfolio(holdings, rows);
  assert.equal(result.status, "OK");
  if (result.status !== "OK" || result.history.status !== "OK") return assert.fail(JSON.stringify(result));
  return result.history;
}
const shocks = Array.from({ length: 100 }, (_, i) => (i % 2 ? 1 : -1) *
  0.239317 / Math.sqrt(252 * 100 / 99));
const levels = shocks.reduce((values, change) => [...values, values.at(-1)! * (1 + change)], [100]);

test("daily qualification keeps 252; weekly, monthly, seven-day and undeclared inputs keep path only", () => {
  const eligible = evaluate(history(dateRange(1, true), levels, "A", daily));
  assert.equal(eligible.risk.status, "OK");
  if (eligible.risk.status === "OK") assert.ok(Math.abs(eligible.risk.portfolio_volatility - 0.239317) < 1e-12);
  const inputs = [
    history(dateRange(7), levels, "A", { frequency: "WEEKLY" }),
    history(dateRange(7), levels, "A", daily),
    history(dateRange(30), levels, "A", { frequency: "MONTHLY" }),
    history(dateRange(1), levels, "A", { frequency: "DAILY", calendar: "EVERY_DAY" }),
    history(dateRange(1, true), levels),
  ];
  for (const rows of inputs) {
    const result = evaluate(rows);
    assert.equal(result.risk.status, "UNAVAILABLE");
    assert.equal(result.path.status, "OK");
    assert.equal(result.drawdown.status, "OK");
  }
});

test("declared closures differ from missing open sessions; mixed conventions qualify for no joint risk", () => {
  const original = dateRange(1, true);
  const closure = original[20];
  const dates = original.filter((date) => date !== closure);
  const incomplete = evaluate(history(dates, levels, "A", daily));
  assert.equal(incomplete.risk.status === "UNAVAILABLE" && incomplete.risk.observed.frequency_issue, "MISSING_SESSION");
  assert.equal(evaluate(history(dates, levels, "A", { ...daily, closedDates: [closure] })).risk.status, "OK");
  const mixed = evaluate([...history(original, levels, "A", daily), ...history(original, levels, "B", { frequency: "WEEKLY" })],
    [{ assetId: "A", rawWeight: 0.6 }, { assetId: "B", rawWeight: 0.4 }]);
  assert.equal(mixed.risk.status === "UNAVAILABLE" && mixed.risk.observed.frequency_issue, "UNQUALIFIED_CALENDAR");
});

test("cash retains its capital, covariance and path; v0.1 joint risk remains correlation-gated", () => {
  const dates = dateRange(1, true);
  const sample = evaluate([...history(dates, levels, "A", daily), ...history(dates, levels.map(() => 100), "CASH", daily)],
    [{ assetId: "A", rawWeight: 0.6 }, { assetId: "CASH", rawWeight: 0.4 }]);
  assert.equal(sample.covariance.status, "OK");
  assert.equal(sample.path.status, "OK");
  assert.equal(sample.correlation.status === "UNAVAILABLE" && sample.correlation.reason_code, "DEGENERATE_CORRELATION");
  assert.equal(sample.risk.status === "UNAVAILABLE" && sample.risk.reason_code, "DEGENERATE_CORRELATION");
  if (sample.covariance.status === "OK") {
    assert.deepEqual(sample.covariance.covariance_annual[1], [0, 0]);
    const raw = portfolioRisk(["A", "CASH"], [0.6, 0.4], sample.covariance.covariance_annual);
    assert.equal(raw.status, "OK");
    if (raw.status === "OK") assert.ok(Math.abs(raw.portfolio_volatility - 0.1435902) < 1e-12);
  }
  const flat = evaluate(history(dates, levels.map(() => 100), "A", daily));
  assert.equal(flat.covariance.status === "OK" && flat.covariance.volatility_annual[0], 0);
  assert.equal(flat.drawdown.status === "OK" && flat.drawdown.maximum_drawdown, 0);
});

test("short aligned histories keep the static path and observed -18.181818% drawdown", () => {
  const result = evaluate(history(five, [100, 110, 90, 95, 120]));
  assert.equal(result.covariance.status === "UNAVAILABLE" && result.covariance.reason_code, "INSUFFICIENT_OBSERVATIONS");
  assert.equal(result.drawdown.status, "OK");
  if (result.drawdown.status === "OK") {
    assert.ok(Math.abs(Number(result.drawdown.maximum_drawdown) + 2 / 11) < 1e-12);
    assert.equal(result.drawdown.recovery_date, five[4]);
  }
});

test("equal peaks, tied troughs, threshold recovery and an open underwater period preserve reference timing", () => {
  const dates = [...five, "2024-01-15", "2024-01-16", "2024-01-17"];
  const result = drawdownAnalysis(dates, [100, 100, 80, 80, 100 - 2e-11, 105, 90, 91]);
  assert.equal(result.status, "OK");
  if (result.status === "OK") {
    assert.equal(result.peak_date, five[1]); assert.equal(result.trough_date, five[2]);
    assert.equal(result.recovery_date, five[4]);
    assert.equal((result.underwater_periods as { end_date: string | null }[]).at(-1)?.end_date, null);
  }
});

test("replay distinguishes missing cover, known inception, and inconsistent metadata", () => {
  const dates = ["2022-03-01", "2022-03-02", "2022-03-03"];
  const scenario = "INFLATION_RATES_2022";
  const partial = historicalReplay(one, history(dates, [100, 110, 90]), scenario);
  assert.equal(partial.status === "UNAVAILABLE" && partial.reason_code, "MISSING_EPISODE_COVERAGE");
  assert.deepEqual(partial.status === "UNAVAILABLE" && partial.observed.unknown_inception_asset_ids, ["A"]);
  const inception = historicalReplay(one, history(dates, [100, 110, 90], "A", { inceptionDate: dates[0] }), scenario);
  assert.equal(inception.status === "UNAVAILABLE" && inception.reason_code, "ASSET_NOT_EXIST");
  const contradictory = historicalReplay(one, history(dates, [100, 110, 90], "A", { inceptionDate: dates[1] }), scenario);
  assert.equal(contradictory.status === "UNAVAILABLE" && contradictory.reason_code, "INVALID_INPUT");
});

test("indefinite inputs and floating overflow fail closed; valid singular and zero exposures pass", () => {
  const invalid = [[1, 0.9, 0.9], [0.9, 1, -0.9], [0.9, -0.9, 1]];
  assert.equal(portfolioRisk(["A", "B", "C"], [0.25, 0.25, 0.5], invalid).status, "UNAVAILABLE");
  assert.equal(covarianceStress(["A", "B", "C"], [0.25, 0.25, 0.5], [1, 1, 1], invalid, [1, 1, 1], 0.35).status, "UNAVAILABLE");
  assert.equal(portfolioRisk(["A", "B"], [0.5, 0.5], [[1, 1], [1, 1]]).status, "OK");
  assert.equal(portfolioRisk(["A", "B"], [0.5, 0.5], [[1, 0], [0, 0]]).status, "OK");
  assert.equal(covarianceStress(["A"], [1], [1e308], [[1]], [99], 0).status, "UNAVAILABLE");
  assert.equal(covarianceStress(["A", "B"], [0.5, 0.5], [1e-200, 1], [[1, 1], [1, 1]], [1, 1], 0).status, "UNAVAILABLE");
  assert.equal(sampleCovariance(["A"], [[1e308], [-1e308]], 2).status, "UNAVAILABLE");
  assert.equal(simpleReturns(five.slice(0, 2), [[1e-320], [1e308]]).status, "UNAVAILABLE");
  assert.equal(staticSharePath(["A"], [1], five, [1, 2, 3, 4, 5].map((x) => [x * 1e-320])).status, "UNAVAILABLE");
});

test("CSV rejects undeclared grammars with the physical line and field", () => {
  const header = "date,asset,value,currency,return_basis";
  for (const lexical of ["0x64", "0b1100100", "0o144", "NaN", "Infinity", "1e+999", "1e-999", "-5"]) {
    assert.throws(() => parseHistoryCsv(`${header}\n\n2024-01-08,A,${lexical},EUR,TOTAL_RETURN`),
      (error: unknown) => error instanceof HistoryImportError && error.issue.code === "decimal" && error.issue.row === 3 && error.issue.field === "value");
  }
  assert.equal(parseHistoryCsv(header + "\n2024-01-08,A,1.1e2,EUR,TOTAL_RETURN")[0].value, 110);
  assert.throws(() => parseHistoryCsv(header + "\n2024-01-08,A,100,ZZZ,TOTAL_RETURN"),
    (error: unknown) => error instanceof HistoryImportError && error.issue.code === "currency");
});

const step = sessionReducer;
function commit(state: Session, text: string) {
  return step(step(step(state, { type: "draft", draft: { ...state.draft, text } }), { type: "preview" }), { type: "commit" });
}

test("clearing synthetic data detaches it, reactivates personal history on commit and ignores stale reads after reset", () => {
  let state = step(commit(initialSession("en"), "A 10\nB 90"), { type: "import-start" });
  const rows = history(five, [100, 110, 90, 95, 120]);
  const dataset = { rows, kind: "local", name: "sample.csv" } as const;
  state = step(state, { type: "import-success", request: state.importRequest, dataset });
  state = step(step(state, { type: "demo", history: buildDemoHistory() }), { type: "clear-history" });
  assert.deepEqual(activeHistory(state), []);
  assert.strictEqual(state.importedHistory?.rows, rows);
  state = commit(state, "A 10\nB 90");
  assert.strictEqual(activeHistory(state), rows);
  state = step(state, { type: "import-start", request: 25 });
  state = step(state, { type: "import-start", request: 26 });
  assert.strictEqual(step(state, { type: "import-success", request: 25, dataset }), state);
  const cancelled = step(state, { type: "cancel-import" });
  assert.strictEqual(step(cancelled, { type: "import-success", request: 26, dataset }), cancelled);
  const ended = step(state, { type: "end-session", locale: "en" });
  assert.strictEqual(step(ended, { type: "import-success", request: 26, dataset }), ended);
  assert.equal(ended.draft.text, ""); assert.equal(ended.committed, null); assert.equal(ended.importedHistory, null);
});

test("experiment starts at normalized weight, only applies on command and resets on a new composition", () => {
  let state = commit(initialSession("en"), "A 10\nB 90\nC 0");
  assert.equal(state.experiment.target, 10); assert.equal(state.appliedExperiment, null);
  state = step(state, { type: "experiment", experiment: { ...state.experiment, selected: "B" } });
  assert.equal(state.experiment.target, 90);
  state = step(state, { type: "experiment", experiment: { ...state.experiment, target: 0 } });
  assert.equal(state.appliedExperiment, null);
  state = step(state, { type: "apply-experiment" });
  assert.equal(state.appliedExperiment?.target, 0);
  assert.equal(state.committed?.rows.find((row) => row.assetId === "B")?.normalized, 0.9);
  state = commit(state, "A 50\nB 50");
  assert.equal(state.experiment.target, 50); assert.equal(state.appliedExperiment, null);
});
