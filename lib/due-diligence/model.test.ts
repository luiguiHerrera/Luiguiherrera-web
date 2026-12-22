import assert from "node:assert/strict";
import test from "node:test";
import { checkCopy } from "./check-copy.ts";
import { reportPdf } from "./export.ts";
import {
  applicable, canConfirmMissingAuthorization, canMarkNA, dimensions, initialContext, jurisdictions, products,
  regulatoryContext, retainApplicable, review, servicesFor, setAnswer, states, type Answers, type CheckId, type Context,
} from "./model.ts";
import { reviewSources, sourceLink } from "./sources.ts";

const contexts: Context[] = products.flatMap(product => jurisdictions.flatMap(jurisdiction =>
  servicesFor(product).map(service => ({ product, jurisdiction, service }))));
const broker: Context = { product: "broker", jurisdiction: "es", service: "advice" };
const property: Context = { product: "property", jurisdiction: "es", service: "direct" };

test("all contexts start entirely pending with five dimensions and localized instructions", () => {
  assert.equal(applicable(initialContext).length, 0);
  for (const context of contexts) {
    const result = review(context, {});
    assert.ok(result.total.pending > 25);
    assert.equal(result.total.checked + result.total.na + result.total.discrepancy, 0);
    assert.equal(result.urgent.length + result.differences.length, 0);
    assert.equal(result.rows.length, result.total.pending);
    assert.deepEqual([...new Set(result.rows.map(row => row.check.dimension))], dimensions.slice());
    for (const { check } of result.rows) {
      for (const locale of ["es", "en"] as const) {
        const copy = checkCopy(check.id, locale, context);
        assert.ok(copy.title.length > 2 && copy.explanation.length > 10 && copy.action.length > 10);
      }
    }
    for (const key of reviewSources(context)) {
      assert.equal(sourceLink(key, "es").url, sourceLink(key, "en").url);
      assert.ok(sourceLink(key, "es").url.startsWith("https:"));
    }
  }
});

test("all allowed contexts distinguish MiFID, MiCA and unknown applicability", () => {
  for (const context of contexts) {
    const rules = regulatoryContext(context);
    const european = ["es", "eu"].includes(context.jurisdiction);
    assert.equal(rules.mica, european && context.service === "crypto-service");
    assert.equal(rules.mifid, european && ["orders", "advice", "discretionary"].includes(context.service));
    assert.ok(!rules.mica || !rules.mifid);
    assert.equal(applicable(context).some(check => check.id === "assessment"), rules.mifid);
    const authorization = review(context, { authorization: { state: "discrepancy" } });
    assert.ok(authorization.differences.includes("authorization"));
    assert.equal(authorization.urgent.length, 0);
    const confirmed = review(context, { authorization: { state: "discrepancy", basis: "independent" } });
    assert.equal(confirmed.urgent.includes("authorization"), canConfirmMissingAuthorization(context));
  }
});

test("no essential check can be marked not applicable and custody exceptions are scoped", () => {
  for (const context of contexts) {
    for (const row of applicable(context)) {
      const allowsNA = context.service === "direct" && ["custodian", "segregation"].includes(row.id);
      assert.equal(canMarkNA(row, context), allowsNA);
      const answers = setAnswer(context, {}, row.id, "na");
      assert.equal(review(context, answers).total.na, allowsNA ? 1 : 0);
      assert.equal(review(context, { [row.id]: { state: "na" } }).total.na, allowsNA ? 1 : 0);
    }
  }
});

test("each priority action survives a fully checked background in every context", () => {
  const critical: CheckId[] = ["beneficiary", "impersonation", "official-warning", "unlock", "credentials", "remote", "pressure"];
  for (const context of contexts) {
    const complete = Object.fromEntries(applicable(context).map(check => [check.id, { state: "checked" }])) as Answers;
    assert.equal(review(context, complete).urgent.length, 0);
    for (const id of critical) {
      const answers = setAnswer(context, complete, id, "discrepancy");
      assert.deepEqual(review(context, answers).urgent, [id]);
      assert.equal(review(context, answers).total.pending, 0);
      assert.ok(checkCopy(id, "en", context).action.length > 20);
    }
  }
});

test("context changes retain only equivalent answers and reset regulatory or product-specific claims", () => {
  const answers: Answers = {
    legal: { state: "checked", basis: "independent" }, unlock: { state: "discrepancy" },
    authorization: { state: "discrepancy", basis: "independent" }, assessment: { state: "checked" },
    mechanism: { state: "checked" }, territory: { state: "checked" },
  };
  assert.deepEqual(Object.keys(retainApplicable(broker, { ...broker, jurisdiction: "eu" }, answers)), ["legal", "mechanism", "unlock"]);
  assert.deepEqual(Object.keys(retainApplicable(broker, property, answers)), ["legal", "territory", "unlock"]);
  const custody = { custodian: { state: "na" } } satisfies Answers;
  assert.deepEqual(retainApplicable(property, { ...property, service: "pooled" }, custody), {});
  assert.deepEqual(retainApplicable(broker, initialContext, answers), {});
  assert.equal(setAnswer(broker, answers, "unlock", "pending").unlock, undefined);
});

test("generative totals and critical invariants hold across every product, jurisdiction and service", () => {
  let seed = 1979;
  for (const context of contexts) {
    const checks = applicable(context);
    for (let example = 0; example < 60; example++) {
      let answers: Answers = {};
      for (const { id } of checks) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        answers = setAnswer(context, answers, id, states[(seed >>> 16) % states.length], seed % 3 ? undefined : "independent");
      }
      const result = review(context, answers);
      assert.equal(Object.values(result.total).reduce((a, b) => a + b, 0), checks.length);
      assert.equal(result.total.pending, result.pending.length);
      assert.equal(result.total.discrepancy, result.urgent.length + result.differences.length);
      assert.ok(result.urgent.every(id => answers[id]?.state === "discrepancy"));
      for (const dimension of dimensions) {
        assert.equal(Object.values(result.byDimension[dimension]).reduce((a, b) => a + b, 0), checks.filter(check => check.dimension === dimension).length);
      }
    }
  }
});

test("both local reports carry the concrete findings, actions, sources, limits and valid offsets", () => {
  for (const locale of ["es", "en"] as const) {
    const report = reportPdf(broker, { unlock: { state: "discrepancy" }, beneficiary: { state: "checked", basis: "independent" } }, locale, new Date("2026-11-30T10:00:00.000Z"));
    assert.ok(report);
    assert.match(report, /^%PDF-1.4/);
    assert.match(report, /2026/);
    assert.ok(report.includes(locale === "es" ? "Acciones prioritarias" : "Priority actions"));
    assert.ok(report.includes(locale === "es" ? "Pago adicional para desbloquear retiros" : "Extra payment to unlock withdrawals"));
    assert.match(report, /https:\/\/www.cnmv.es\/portal\/advertencias/);
    const startXref = Number(report.match(/startxref\n(\d+)/)?.[1]);
    assert.equal(report.slice(startXref, startXref + 4), "xref");
    const numberedOffsets = Array.from(report.matchAll(/^(\d{10}) 00000 n /gm), ([, offset]) => Number(offset));
    numberedOffsets.forEach((offset, index) => assert.ok(report.slice(offset).startsWith(`${index + 1} 0 obj`)));
  }
  assert.equal(reportPdf(initialContext, {}, "es", new Date()), null);
});
