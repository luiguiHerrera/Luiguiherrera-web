import assert from "node:assert/strict";
import test from "node:test";
import { coverageForSeries } from "./coverage.ts";
import { chartScale } from "./chart-scale.ts";
import { buildDemoHistory } from "./demo-data.ts";
import { contextualCsv } from "./export-csv.ts";
import { analyzePortfolioForDisplay, experimentResult, historyEvidence } from "./analysis-view.ts";
import type { HistoryObservation } from "./engine.ts";
import { createFormatters } from "./format.ts";
import { neutralScenario } from "./session.ts";

const row = (date: string, rest?: Partial<HistoryObservation>): HistoryObservation => ({
  date, assetId: "X", value: 100, currency: "USD", returnBasis: "TOTAL_RETURN", source: "audit", provenance: "audit",
  frequency: "DAILY", calendar: "WEEKDAYS", ...rest,
});

test("the demo has four covered ranges and three real gaps, without filling any valuations", () => {
  const history = buildDemoHistory();
  const demo = coverageForSeries(history.filter(record => record.assetId === "GLD"));
  assert.deepEqual(demo.intervals, [
    { start: "2007-10-09", end: "2009-03-09" },
    { start: "2020-02-19", end: "2020-03-23" },
    { start: "2022-01-03", end: "2022-12-30" },
    { start: "2025-01-02", end: "2026-02-20" },
  ]);
  assert.equal(demo.uncovered.length, 3);
  assert.equal(demo.expected! - demo.absent!, demo.dates.length);
  assert.equal(demo.missing.length, 0);
});

test("weekends and declared closures are not absences; unknown schedules show dates only", () => {
  const days = ["2024-01-05","2024-01-09","2024-01-11","2024-01-29"];
  const qualified = coverageForSeries(days.map(date => row(date, {closedDates:["2024-01-08"]})));
  assert.deepEqual(qualified.closed, ["2024-01-08"]);
  assert.deepEqual(qualified.missing, ["2024-01-10"]);
  assert.equal(qualified.uncovered.length, 1);
  assert.equal(qualified.intervals[0].end, "2024-01-09");
  const unknown = coverageForSeries(days.map(date => row(date, { frequency: undefined })));
  assert.deepEqual(unknown.dates, days);
  assert.deepEqual(unknown.intervals, []);
  assert.equal(unknown.expected, null);
});

test("one transform aligns bars, ticks and zero across signed, degenerate and extreme domains", () => {
  const s = chartScale([-0.25, 1.5, null, 0]);
  assert.equal(s.zero, s.ticks[1].position);
  assert.ok(s.zero < 15);
  assert.equal(s.range(0, -0.25).width, s.zero);
  assert.equal(s.range(0, 1.5).left, s.zero);
  assert.equal(chartScale([null, 0]).zero, 0);
  assert.equal(chartScale([-2, -1]).zero, 100);
  assert.equal(chartScale([1, 2]).zero, 0);
  assert.equal(chartScale([-Number.MAX_VALUE, Number.MAX_VALUE]).zero, 50);
  assert.deepEqual(chartScale([-Number.MAX_VALUE, Number.MAX_VALUE]).range(-Number.MAX_VALUE, Number.MAX_VALUE), {left:0,width:100});
});

test("CSV context is rectangular and preserves numeric values, undefined cells and formula safety", () => {
  const value = 1.2345678912345678;
  const result = contextualCsv("pfl-risk", ["Asset","Value","Undefined","Zero"], [["=1+1",value,null,0]], undefined,
    {module:"RISK",nature:"SYNTHETIC",hypothetical:true}, "2026-11-30T15:00:00.000Z");
  assert.equal(result.filename, "pfl-risk-SYNTHETIC.csv");
  const [header, data] = result.content.split("\r\n");
  assert.equal(header.split(",").length, data.split(",").length);
  assert.match(data, new RegExp(`^"'=1\\+1",${String(value)},,0,"DATA","SYNTHETIC"`));
  assert.match(data, /"HYPOTHETICAL"/);
  for (const language of ["es","en"] as const) assert.notEqual(createFormatters(language).visiblePct(1e-18), createFormatters(language).visiblePct(0));
});

test("removing the constant holding independently restores groups without changing the sample", () => {
  const assets = ["ALPHA","BETA","CASH","GAMMA"];
  const history: HistoryObservation[] = [];
  const start = Date.UTC(2024,0,1);
  for (let i = 0, t = 0; t < 100; i++) {
    const date = new Date(start + i * 86_400_000);
    if ([0,6].includes(date.getUTCDay())) continue;
    assets.forEach((assetId, j) => history.push(row(date.toISOString().slice(0,10), {
      assetId, value: assetId === "CASH" ? 100 : 100 + t / 2 + 2 * Math.sin(t * .4 + j / 4),
    })));
    t++;
  }
  const analysis = analyzePortfolioForDisplay(assets.map(assetId => ({assetId,rawWeight:25})), history);
  assert.equal(analysis.status, "OK");
  assert.equal(analysis.history.status, "OK");
  assert.equal(analysis.history.clustering.status, "UNAVAILABLE");
  const before = JSON.stringify(analysis.history.covariance);
  const alternate = experimentResult(analysis, "remove", "CASH", 0, neutralScenario());
  assert.equal(alternate?.groups?.status, "OK");
  assert.equal(alternate.groups.holding_count, 3);
  assert.ok(!alternate.groups.clusters.some(group => group.asset_ids.includes("CASH")));
  assert.equal(JSON.stringify(analysis.history.covariance), before);
  assert.equal(experimentResult(analysis, "remove", "ALPHA", 0, neutralScenario())?.groups?.status, "UNAVAILABLE");
  const window = historyEvidence(analysis, history)!;
  assert.equal(window.pathCount, 100);
  assert.equal(window.candidateCount, 99);
  assert.equal(window.count, 99);
  assert.equal(window.excludedCount, 0);
});
