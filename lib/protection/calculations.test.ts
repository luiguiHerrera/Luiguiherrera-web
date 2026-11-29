import assert from "node:assert/strict";
import test from "node:test";
import { debtOutcome, etfOutcome, offerOutcome, portfolioOutcome, portfolioWeights, propertyOutcome, recoveryPercent, reserveCoverage } from "./calculations.ts";
import { practiceCopy } from "./investment-practice-cases.ts";
import { convertMoney, presentMoney } from "./money.ts";
import { assets, cases, caseIds, currencies, defaultShocks, weights, type Choice } from "./scenarios.ts";

const equalWithin = (actual: number, expected: number, delta = 1e-8) =>
  assert.ok(Math.abs(actual - expected) < delta, `${actual} differs from ${expected}`);
const localSpace = (text: string) => text.replaceAll("\u00a0", " ").replaceAll("\u202f", " ");

test("all five reported currency conversions and signs are correct", () => {
  for (const [cop, usd] of [[25_000_000, 6_250], [20_000_000, 5_000], [600_000_000, 150_000], [4_200_000, 1_050], [80_000_000, 20_000]]) {
    assert.equal(convertMoney(cop, "COP", "USD"), usd);
    assert.equal(convertMoney(-cop, "COP", "USD"), -usd);
  }
  assert.equal(convertMoney(4_400, "COP", "EUR"), 1);
  assert.equal(convertMoney(1_000, "EUR", "USD"), 1_100);
  assert.equal(convertMoney(20_000, "USD", "COP"), 80_000_000);
  assert.equal(convertMoney(500_000, "USD", "COP"), 2_000_000_000);
});

test("display locale changes separators without changing amounts, units or rounding policy", () => {
  assert.equal(localSpace(presentMoney(25_000_000, "COP", "USD", "es")), "USD 6.250");
  assert.equal(localSpace(presentMoney(25_000_000, "COP", "USD", "en")), "USD 6,250");
  assert.match(localSpace(presentMoney(-1_933_333.3333, "COP", "USD", "es")), /^-USD 483,33$/);
  assert.match(localSpace(presentMoney(-1_933_333.3333, "COP", "USD", "en")), /^-USD 483\.33$/);
  assert.equal(localSpace(presentMoney(-1, "COP", "EUR", "es")), "EUR 0");
  for (const from of currencies) for (const to of currencies) {
    equalWithin(convertMoney(convertMoney(13_654.75, from, to), to, from), 13_654.75);
  }
});

test("reserve belongs to savings and allocation reconciles under all decisions and shares", () => {
  const choices: Choice[] = [0, 1, 2];
  for (const choice of choices) for (const share of [-5, 0, 1, 40, 80, 100, 120]) {
    const x = debtOutcome(choice, share);
    assert.equal(x.reserve + x.outsideReserve + x.amortization + x.investment, cases.debt.savings);
    assert.equal(x.remainingBalance + x.amortization, cases.debt.balance);
    assert.ok(x.reserve >= 0 && x.remainingBalance >= 0);
  }
  assert.deepEqual([debtOutcome(2, 40).reserve, debtOutcome(2, 40).remainingBalance], [15_000_000, 10_000_000]);
  equalWithin(reserveCoverage(cases.debt.fund, cases.debt.monthlyPayment).committedMonths!, 5 / 6.1);
});

test("partial prepayment does not infer a new payment or monthly flow", () => {
  const partial = debtOutcome(2, 40);
  assert.equal(partial.payment, null);
  assert.equal(partial.freeMonthly, null);
  assert.equal(partial.committedMonths, null);
  assert.equal(debtOutcome(0, 0).freeMonthly, 1_700_000);
  assert.equal(debtOutcome(1, 0).freeMonthly, 600_000);
  assert.equal(debtOutcome(1, 0).essentialMonths, 0);
  assert.equal(debtOutcome(2, 80).payment, 0);
});

test("referral shows a single illustrative payment, without modelling offered returns", () => {
  assert.deepEqual(offerOutcome(1), { transferred: 20_000, capitalRetained: 0, referral: 600 });
  assert.deepEqual(offerOutcome(2), { transferred: 0, capitalRetained: 20_000, referral: 0 });
});

test("property annual cash flow reconciles independently against monthly components", () => {
  const x = propertyOutcome(cases.property);
  assert.equal(x.annualNetOperating, 27_200_000);
  assert.equal(x.annualCashFlow, -23_200_000);
  equalWithin(x.monthlyCashFlow, -1_933_333.3333333333);
  equalWithin(x.breakEvenRent!, 62_800_000 / 11);
  equalWithin(x.grossYield, 7.2);
  equalWithin(x.netYield, 4.533333333333333);
  assert.equal(x.liquidity, 40_000_000);
});

test("property sensitivity, break-even and full vacancy use annual costs", () => {
  const p = cases.property;
  const start = propertyOutcome(p);
  assert.equal(propertyOutcome({ ...p, vacancy: 2 }).annualCashFlow, start.annualCashFlow - p.rent);
  assert.equal(propertyOutcome({ ...p, extraMaintenance: 1_000_000 }).annualCashFlow, start.annualCashFlow - 1_000_000);
  assert.equal(propertyOutcome({ ...p, payment: 0 }).annualCashFlow, start.annualNetOperating);
  assert.equal(propertyOutcome({ ...p, vacancy: 12 }).breakEvenRent, null);
  equalWithin(propertyOutcome({ ...p, rent: start.breakEvenRent! }).monthlyCashFlow, 0);
});

test("ETF money loss, exposure, recovery and zero/full-loss boundaries", () => {
  const full = etfOutcome(30, 100);
  assert.deepEqual([full.loss, full.remaining, full.toleranceMoney], [24_000_000, 56_000_000, 12_000_000]);
  equalWithin(full.recovery!, 42.857142857142854);
  assert.equal(etfOutcome(30, 50).lossPercent, 15);
  assert.equal(etfOutcome(70, 0).loss, 0);
  assert.equal(recoveryPercent(0), 0);
  assert.equal(recoveryPercent(100), null);
  assert.equal(etfOutcome(100, 100).remaining, 0);
  assert.equal(etfOutcome(100, 50).recovery, 100);
});

test("portfolio allocations add to 100; cash covers the intended share, never inferred from bonds or gold", () => {
  const current = portfolioOutcome(weights, defaultShocks);
  assert.equal(current.cash, 50_000);
  assert.equal(current.exposed, 450_000);
  assert.equal(current.goalGap, 100_000);
  assert.equal(current.toleranceMoney, 90_000);
  assert.equal(current.loss, 100_250);
  equalWithin(current.lossPercent, 20.05);
  for (const choice of [0, 1, 2] as const) {
    const allocation = portfolioWeights(choice);
    equalWithin(Object.values(allocation).reduce((sum, value) => sum + value, 0), 100);
    const cash = portfolioOutcome(allocation, defaultShocks).cash;
    assert.equal(cash, [150_000, 50_000, 25_000][choice]);
  }
  assert.equal(portfolioOutcome(portfolioWeights(0), defaultShocks).goalGap, 0);
});

test("zero and full portfolio shocks preserve nominal cash", () => {
  const zero = Object.fromEntries(assets.map(asset => [asset, 0])) as Record<typeof assets[number], number>;
  const all = Object.fromEntries(assets.map(asset => [asset, 100])) as typeof zero;
  assert.equal(portfolioOutcome(weights, zero).loss, 0);
  assert.equal(portfolioOutcome(weights, all).remaining, 50_000);
  assert.equal(portfolioOutcome(weights, all).lossPercent, 90);
});

test("both languages cover all three decisions for every canonical case", () => {
  for (const locale of ["es", "en"] as const) for (const id of caseIds) {
    assert.equal(practiceCopy[locale][id].decisions.length, 3);
    for (const decision of practiceCopy[locale][id].decisions) {
      assert.ok(Object.values(decision).every(Boolean));
    }
  }
});
