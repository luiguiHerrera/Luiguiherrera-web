import assert from "node:assert/strict";
import { createReadStream, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import {
  changeHolding, concentrationMetrics, dailySampleAdmission, covarianceStress, directStress, normalizeWeights,
  portfolioRisk, staticSharePath,
} from "../lib/portfolio-fragility/engine.ts";
import { observedCorrelations, observedCovarianceStress, observedDrawdown, observedRisk } from "../lib/portfolio-fragility/observed-metrics.ts";

const fixture = process.argv[2];
assert.ok(fixture, "Pass the independent NumPy JSONL corpus.");
assert.ok(process.argv[3] && process.argv[4], "Both the pinned baseline engine and complete Python JSONL corpus are required.");
const baseline = await import(pathToFileURL(process.argv[3]));
const python = createInterface({ input: createReadStream(process.argv[4]), crlfDelay: Infinity })[Symbol.asyncIterator]();
const maximum = {};
const stats = { cases: 0, constantCases: 0, candidateComparable: 0, crossLanguage: 0, baselineExecuted: baseline !== null, undefinedStressed: 0, undefinedAlternate: 0, legacyStressedRejected: 0, legacyComparable: 0 };
let caseId = "";
const digest = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const references = {
  web: process.env.GITHUB_SHA ?? null,
  auditedWeb: "be3d7e1d950042249d1d9576b75034da4ed00f18",
  python: "35284e9a5d59489e2bc449bccd98f91c52695598",
  baseline: "32476dfbd36860e38b775d1c60e3a06280941705",
};
const sha256 = {
  oracle: digest(fixture), pythonOutput: digest(process.argv[4]), baselineEngine: digest(process.argv[3]),
  frozen: digest(new URL("../lib/portfolio-fragility/fixtures/pfl-conformance-fixture-contract-v0.1.json", import.meta.url)),
  candidate: digest(new URL("../lib/portfolio-fragility/fixtures/pfl-observed-metrics-0.1.0-rc.1.json", import.meta.url)),
};
const tolerances = { general: { absolute: 1e-10, relative: 1e-9 }, weights: { absolute: 1e-12, relative: 1e-12 }, identities: { absolute: 1e-10 } };
function report(divergences) {
  console.log(JSON.stringify({ seed: 20261130, references, sha256, tolerances, ...stats, maximumAbsoluteErrors: maximum, divergences }, null, 2));
}
process.on("uncaughtException", error => {
  report([{ case: caseId || null, message: String(error.message ?? error) }]);
  console.error(error);
  process.exit(1);
});

function close(label, actual, expected, identity = false) {
  assert.ok(Number.isFinite(actual) && Number.isFinite(expected), `${caseId} ${label}: non-finite`);
  const absolute = Math.abs(actual - expected);
  maximum[label] = Math.max(maximum[label] ?? 0, absolute);
  const tolerance = identity ? 1e-10 : label.includes("weight") || label === "HHI" || label === "effective"
    ? 1e-12 + 1e-12 * Math.abs(expected) : 1e-10 + 1e-9 * Math.abs(expected);
  assert.ok(absolute <= tolerance, `${caseId} ${label}: ${actual} vs ${expected}`);
}
function vector(label, actual, expected) {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, i) => close(label, value, expected[i]));
}
function ok(result) {
  assert.equal(result.status, "OK", `${caseId} ${JSON.stringify(result)}`);
  return result;
}
function checkRisk(result, expected, label) {
  if (!expected) {
    assert.equal(result.reason_code, "ZERO_PORTFOLIO_VOLATILITY", caseId);
    return;
  }
  const risk = ok(result);
  close(label + " variance", risk.portfolio_variance, expected.variance);
  close(label + " volatility", risk.portfolio_volatility, expected.volatility);
  vector(label + " marginal", risk.marginal_contribution, expected.marginal);
  vector(label + " component", risk.component_contribution, expected.component);
  vector(label + " percentage", risk.percentage_contribution, expected.percentage);
  close(label + " diversification", risk.diversification_ratio, expected.diversification);
  close("Euler component", risk.component_contribution.reduce((a, b) => a + b), risk.portfolio_volatility, true);
  close("Euler percentage", risk.percentage_contribution.reduce((a, b) => a + b), 1, true);
  assert.ok(risk.diversification_ratio >= 1 - 1e-10, caseId);
}
function compareStructure(label, web, reference) {
  if (typeof reference === "number") return close(label, web, reference);
  if (Array.isArray(reference)) {
    assert.ok(Array.isArray(web), `${caseId} ${label}`);
    assert.equal(web.length, reference.length, `${caseId} ${label}`);
    return reference.forEach((value, i) => compareStructure(label, web[i], value));
  }
  if (reference === null || typeof reference !== "object") {
    assert.equal(web, reference, `${caseId} ${label}`);
    return;
  }
  assert.ok(web && typeof web === "object", `${caseId} ${label}`);
  if ("status" in reference) {
    assert.equal(web.status, reference.status, `${caseId} ${label}`);
    if (reference.status !== "OK") {
      assert.equal(web.reason_code, reference.reason_code, `${caseId} ${label}`);
      return;
    }
  }
  for (const key of Object.keys(reference)) compareStructure(`${label}.${key}`, web[key], reference[key]);
}

for await (const line of createInterface({ input: createReadStream(fixture), crlfDelay: Infinity })) {
  const c = JSON.parse(line);
  caseId = String(c.id);
  stats.cases++;
  const ids = c.raw.map((_, i) => "A" + String(i).padStart(2, "0"));
  const raw = ids.map((assetId, i) => ({ assetId, rawWeight: c.raw[i] }));
  const weights = ok(normalizeWeights(raw)).normalized_weights;
  assert.ok(weights.every((weight) => weight >= 0), caseId);
  close("weight sum", weights.reduce((a, b) => a + b), 1, true);
  vector("weights", weights, c.weights);
  vector("weights scale", ok(normalizeWeights(raw.map((h) => ({ ...h, rawWeight: h.rawWeight * 128 })).reverse())).normalized_weights, weights);
  const capital = ok(concentrationMetrics(ids, weights));
  close("HHI", capital.hhi, c.hhi);
  close("effective", capital.effective_holdings, c.effective);
  const risk = portfolioRisk(ids, weights, c.covariance);
  checkRisk(risk, c.risk, "base");
  const observedBase = observedRisk(ids, weights, c.covariance);
  checkRisk(observedBase.risk, c.risk, "candidate base");
  const pairwise = ok(observedCorrelations(ids, c.covariance));
  if (c.volatility.includes(0)) stats.constantCases++;
  pairwise.matrix.forEach((row, i) => row.forEach((value, j) => {
    if (!c.volatility[i] || !c.volatility[j]) assert.equal(value, null, caseId);
    else close("candidate correlation", value, c.correlation[i][j]);
  }));
  const permuted = c.permutation;
  const value = portfolioRisk(ids, permuted.map((i) => weights[i]), permuted.map((i) => permuted.map((j) => c.covariance[i][j])));
  close("permutation variance", ok(value).portfolio_variance, ok(risk).portfolio_variance);
  const direct = ok(directStress(ids, weights, c.shock));
  close("direct stress", direct.portfolio_stress_return, c.stress_return);
  const stressed = ok(covarianceStress(ids, weights, c.volatility, c.correlation, c.multiplier, c.convergence));
  const matrix = stressed.stressed_covariance;
  for (const [i, row] of matrix.entries()) {
    vector("stressed covariance", row, c.stressed[i]);
    row.forEach((x, j) => assert.equal(x, matrix[j][i], caseId));
  }
  const stressedRisk = portfolioRisk(ids, weights, matrix);
  if (!c.stressed_risk) stats.undefinedStressed++;
  checkRisk(stressedRisk, c.stressed_risk, "stressed");
  const candidate = ok(observedCovarianceStress(ids, weights, c.covariance, c.multiplier, c.convergence));
  candidate.stressed_covariance.forEach((row, i) => {
    vector("candidate stressed covariance", row, c.stressed[i]);
    row.forEach((value, j) => assert.equal(value, candidate.stressed_covariance[j][i], caseId));
  });
  checkRisk(candidate.metrics.risk, c.stressed_risk, "candidate stressed");
  if (c.stressed_risk) {
    close("candidate stressed volatility", candidate.stressed_portfolio_volatility, c.stressed_risk.volatility);
    if (c.convergence === 1) close("candidate convergence ratio", candidate.metrics.diversification.value, 1, true);
  }
  if (c.convergence === 1 && stressedRisk.status === "OK") close("convergence diversification", stressedRisk.diversification_ratio, 1, true);
  const alternate = ok(changeHolding(ids, weights, ids[0], c.target)).normalized_weights;
  vector("counterfactual weight", alternate, c.alternate);
  if (!c.alternate_risk) stats.undefinedAlternate++;
  checkRisk(portfolioRisk(ids, alternate, c.covariance), c.alternate_risk, "alternate");
  const candidateAlternate = observedRisk(ids, alternate, c.covariance);
  checkRisk(candidateAlternate.risk, c.alternate_risk, "candidate alternate");
  const row = await python.next();
  assert.ok(!row.done, `${caseId}: Python corpus ended before the NumPy corpus`);
  const reference = JSON.parse(row.value);
  assert.equal(reference.id, c.id, caseId);
  compareStructure("cross base", observedBase, reference.base);
  compareStructure("cross pairs", pairwise, reference.pairs);
  compareStructure("cross stress", candidate, reference.stress);
  compareStructure("cross alternate", candidateAlternate, reference.alternate);
  const drawdown = observedDrawdown(c.history.dates, c.history.wealth);
  compareStructure("oracle drawdown", drawdown, { ...c.history.summary, drawdown: c.history.drawdown, maximum_drawdown: c.history.maximum_drawdown });
  compareStructure("cross drawdown", drawdown, reference.drawdown);
  const declaration = c.history.declarations[0];
  const admission = dailySampleAdmission(["A"], [{assetId:"A", frequency:declaration.frequency, calendar:declaration.calendar, closedDates:declaration.closed_dates}], c.history.dates);
  const issue = admission?.observed.frequency_issue ?? null;
  assert.equal(issue, c.history.calendar_issue, `${caseId}: NumPy calendar case`);
  assert.equal(issue, reference.calendar, `${caseId}: Python calendar case`);
  stats.crossLanguage++;
  const dates = ["2024-01-08", "2024-01-09", "2024-01-10"];
  const levels = dates.map((_, t) => ids.map((__, i) => (i + 1) * 2 ** t + 0.25 * t));
  const path = ok(staticSharePath(ids, weights, dates, levels));
  const rescaled = ok(staticSharePath(ids, weights, dates, levels.map((row) => row.map((x, i) => x * 2 ** (i - 8)))));
  vector("path scale", rescaled.wealth, path.wealth);
  if (baseline && c.stressed_risk) {
    const older = baseline.covarianceStress(ids, weights, c.volatility, c.correlation, c.multiplier, c.convergence);
    const recomputed = older.status === "OK" && baseline.portfolioRisk(ids, weights, older.stressed_covariance);
    if (!recomputed || recomputed.status !== "OK") stats.legacyStressedRejected++;
    else {
      stats.legacyComparable++;
      stats.candidateComparable++;
      close("candidate vs previous volatility", candidate.stressed_portfolio_volatility, recomputed.portfolio_volatility);
      close("legacy comparable volatility", recomputed.portfolio_volatility, stressedRisk.portfolio_volatility);
    }
  }
}
assert.ok((await python.next()).done, "Unexpected extra Python comparison rows.");
assert.equal(stats.cases, 10_000);
assert.equal(stats.crossLanguage, 10_000);
assert.equal(stats.baselineExecuted, true);
assert.ok(stats.legacyComparable > 0);
report([]);
