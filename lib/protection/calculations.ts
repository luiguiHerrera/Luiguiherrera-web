import { assets, cases, growthWeights, weights, type Asset, type Choice } from "./scenarios.ts";

function clamp(value: number, maximum: number) {
  return Number.isFinite(value) ? Math.min(Math.max(value, 0), maximum) : 0;
}

export function reserveCoverage(reserve: number, payment: number | null) {
  return {
    essentialMonths: reserve / cases.debt.essential,
    committedMonths: payment === null ? null : reserve / (cases.debt.essential + payment),
  };
}

export function debtOutcome(choice: Choice, share: number) {
  const d = cases.debt;
  const amortization = choice === 0 ? d.balance : choice === 1 ? 0 : Math.min(d.balance, d.savings * clamp(share, 100) / 100);
  const investment = choice === 1 ? d.savings : 0;
  const liquidity = d.savings - amortization - investment;
  const reserve = choice === 2 ? liquidity : Math.min(d.fund, liquidity);
  const remainingBalance = d.balance - amortization;
  const payment = remainingBalance === 0 ? 0 : amortization === 0 ? d.monthlyPayment : null;
  return {
    amortization, investment, liquidity, reserve, outsideReserve: liquidity - reserve, remainingBalance, payment,
    ...reserveCoverage(reserve, payment),
    freeMonthly: payment === null ? null : d.monthlyFreeAfterPayment + d.monthlyPayment - payment,
  };
}

export function offerOutcome(choice: Choice) {
  const o = cases.offer;
  const transferred = choice === 1 ? o.minimum : 0;
  return { transferred, capitalRetained: o.minimum - transferred, referral: transferred * o.referralRate / 100 };
}

export type PropertyInputs = { rent: number; payment: number; vacancy: number; extraMaintenance: number };

export function propertyOutcome(input: PropertyInputs) {
  const p = cases.property;
  const occupied = 12 - clamp(input.vacancy, 12);
  const rent = clamp(input.rent, 10_000_000);
  const payment = clamp(input.payment, 10_000_000);
  const annualMaintenance = p.taxAndMaintenance + clamp(input.extraMaintenance, 15_000_000);
  const annualOperatingCosts = p.hoa * 12 + annualMaintenance;
  const annualNetOperating = rent * occupied - annualOperatingCosts;
  const annualCashFlow = annualNetOperating - payment * 12;
  return {
    rent, payment, annualMaintenance, occupied, annualNetOperating, annualCashFlow,
    monthlyCashFlow: annualCashFlow / 12,
    vacancyCostMonthly: rent * (12 - occupied) / 12,
    grossYield: rent * 12 / p.price * 100,
    netYield: annualNetOperating / p.price * 100,
    liquidity: p.cash - p.downPayment,
    breakEvenRent: occupied === 0 ? null : (annualOperatingCosts + payment * 12) / occupied,
  };
}

export function recoveryPercent(lossPercent: number) {
  const drop = clamp(lossPercent, 100);
  return drop === 100 ? null : drop / (100 - drop) * 100;
}

export function etfOutcome(drop: number, exposure: number) {
  const e = cases.etf;
  const invested = e.capital * clamp(exposure, 100) / 100;
  const loss = invested * clamp(drop, 100) / 100;
  const lossPercent = loss / e.capital * 100;
  return {
    invested, cash: e.capital - invested, loss, remaining: e.capital - loss, lossPercent,
    toleranceMoney: e.capital * e.tolerance / 100,
    recovery: recoveryPercent(lossPercent), etfRecovery: recoveryPercent(drop),
  };
}

export function portfolioWeights(choice: Choice): Record<Asset, number> {
  if (choice === 1) return { ...weights };
  if (choice === 2) return { ...growthWeights };
  const targetCash = cases.portfolio.goal / cases.portfolio.capital * 100;
  const scale = (100 - targetCash) / (100 - weights.cash);
  return {
    sp500: weights.sp500 * scale, emerging: weights.emerging * scale, gold: weights.gold * scale,
    crypto: weights.crypto * scale, bonds: weights.bonds * scale, reit: weights.reit * scale, cash: targetCash,
  };
}

export function portfolioOutcome(allocation: Record<Asset, number>, shocks: Record<Asset, number>) {
  const p = cases.portfolio;
  const positions = assets.map(asset => {
    const amount = p.capital * allocation[asset] / 100;
    const shock = asset === "cash" ? 0 : clamp(shocks[asset], 100);
    const loss = amount * shock / 100;
    return { asset, weight: allocation[asset], amount, shock, loss };
  });
  const loss = positions.reduce((total, item) => total + item.loss, 0);
  const cash = p.capital * allocation.cash / 100;
  return {
    positions, cash, exposed: p.capital - cash, goalGap: Math.max(0, p.goal - cash), coverage: cash / p.goal * 100,
    loss, lossPercent: loss / p.capital * 100, remaining: p.capital - loss,
    toleranceMoney: p.capital * p.tolerance / 100,
  };
}
