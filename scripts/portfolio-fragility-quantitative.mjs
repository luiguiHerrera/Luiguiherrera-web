import assert from "node:assert/strict";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import {
  changeHolding, concentrationMetrics, covarianceStress, directStress, normalizeWeights,
  portfolioRisk, staticSharePath,
} from "../lib/portfolio-fragility/engine.ts";
import { observedCorrelations, observedCovarianceStress, observedRisk } from "../lib/portfolio-fragility/observed-metrics.ts";

const fixture = process.argv[2];
assert.ok(fixture, "Pass the independent NumPy JSONL corpus.");
const baseline = process.argv[3] ? await import(pathToFileURL(process.argv[3])) : null;
const python = process.argv[4] ? createInterface({ input: createReadStream(process.argv[4]), crlfDelay: Infinity })[Symbol.asyncIterator]() : null;
const maximum = {};
const stats = { cases: 0, constantCases: 0, candidateComparable: 0, crossLanguage: 0, baselineExecuted: baseline !== null, undefinedStressed: 0, undefinedAlternate: 0, legacyStressedRejected: 0, legacyComparable: 0 };
let caseId = "";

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
function comparePython(web, reference) {
  assert.equal(web.status, reference.status, caseId);
  if (web.status !== "OK") {
    assert.equal(web.reason_code, reference.reason_code, caseId);
    return;
  }
  for (const key of ["portfolio_variance","portfolio_volatility","diversification_ratio"]) close("cross " + key, web[key], reference[key]);
  for (const key of ["marginal_contribution","component_contribution","percentage_contribution"]) vector("cross " + key, web[key], reference[key]);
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
  const candidateAlternate = observedRisk(ids, alternate, c.covariance).risk;
  checkRisk(candidateAlternate, c.alternate_risk, "candidate alternate");
  if (python) {
    const row = await python.next();
    assert.ok(!row.done, caseId);
    const reference = JSON.parse(row.value);
    assert.equal(reference.id, c.id, caseId);
    comparePython(observedBase.risk, reference.base);
    comparePython(candidate.metrics.risk, reference.stress);
    comparePython(candidateAlternate, reference.alternate);
    stats.crossLanguage++;
  }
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
if (python) assert.ok((await python.next()).done, "Unexpected extra Python comparison rows.");
assert.equal(stats.cases, 10_000);
console.log(JSON.stringify({ seed: 20261130, ...stats, maximumAbsoluteErrors: maximum }, null, 2));
