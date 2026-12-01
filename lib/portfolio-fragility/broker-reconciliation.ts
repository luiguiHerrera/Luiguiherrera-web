import { isIsoDate } from './engine.ts';
import { ASSET_ID, MAX_ASSET_ID } from './holdings-input.ts';
import { validCashPosition, type PositionInput } from './ledger.ts';
import { validCurrency } from './intake.ts';
import { unresolved, type BrokerAudit } from './broker-types.ts';

import {
  asNumber,
  assessedMark,
  compareDecimals,
  compareMoney,
  convertMoney,
  moneyRepresentable,
  moneyTerm,
  positive,
  readDecimal,
  sameDecimalText,
  sourceMoneyTerm,
  sumMoney,
  type MoneyTerm,
} from './ledger-money.ts';
import { reconcileClasses, type BrokerClassDetail } from './broker-class-controls.ts';

export type ReconciliationStatus =
  | 'RECONCILED'
  | 'DIFFERENCE'
  | 'NAV_UNAVAILABLE'
  | 'INSUFFICIENT'
  | 'UNSUPPORTED';
export function reconcileBroker(
  audit: BrokerAudit,
  rows: readonly PositionInput[],
  asOf: string,
  reporting: string,
  fx: Readonly<Record<string, string>>,
) {
  const witnesses = new Map(audit.rows.map((r) => [r.line, r]));
  const blocked = new Set(
    audit.rows.filter((r) => r.scope === 'snapshot' && unresolved(r)).map((r) => r.line),
  );
  const values: MoneyTerm[] = [],
    balances: MoneyTerm[] = [],
    liabilityValues: MoneyTerm[] = [];
  const includedLines: number[] = [],
    includedIndices: number[] = [],
    addedIndices: number[] = [];
  const includedValues: MoneyTerm[] = [];
  const classDetails: BrokerClassDetail[] = [];
  const amended = new Set<number>(),
    repaired = new Set<number>();
  const keys = new Set<string>(),
    repeated = new Set<string>();
  const unrepresented = new Set<number>();
  let invalidManual = false;
  for (const p of rows) {
    const key = p.asset.trim().toUpperCase();
    if (keys.has(key)) repeated.add(key);
    keys.add(key);
  }
  for (const [index, p] of rows.entries()) {
    const asset = p.asset.trim().toUpperCase();
    const line = p.sourceLine ?? 0,
      r = witnesses.get(line);
    const reject = () => {
      if (line) blocked.add(line);
      else invalidManual = true;
    };
    if (r?.scope === 'snapshot' && unresolved(r) && !r.repairable) {
      if (r.status === 'UNSUPPORTED_INSTRUMENT') unrepresented.add(line);
      else continue;
    }
    const q = readDecimal(p.quantity),
      price = readDecimal(p.price);
    if (
      !validCashPosition(p) ||
      !ASSET_ID.test(asset) ||
      p.asset.length > MAX_ASSET_ID ||
      repeated.has(asset) ||
      !validCurrency(p.currency) ||
      !isIsoDate(asOf) ||
      (p.date && p.date !== asOf) ||
      (p.quantity && q === null) ||
      (p.price && !positive(price)) ||
      (r?.asset && r.asset !== p.asset) ||
      (r?.currency && r.currency !== p.currency) ||
      (r?.providerClass !== undefined && r.providerClass !== p.identity?.assetClass)
    ) {
      reject();
      continue;
    }
    // Derivatives may have a non-unit multiplier. Their separately declared market
    // value is still an economic line in the bridge, even when outside portfolio scope.
    const native = p.unsupported
      ? moneyTerm(p.marketValue, p.currency)
      : asset.startsWith('CASH.')
        ? moneyTerm(p.marketValue || p.quantity, p.currency)
        : assessedMark(q, p.price, p.marketValue, p.currency);
    const rate = readDecimal(p.currency === reporting ? '1' : (fx[p.currency] ?? ''));
    if (
      !native ||
      !moneyRepresentable(native.amount, p.currency) ||
      !positive(rate) ||
      (q &&
        ((q.coefficient > BigInt(0) && !positive(native.amount)) ||
          (q.coefficient === BigInt(0) && native.amount.coefficient !== BigInt(0))))
    ) {
      reject();
      continue;
    }
    const converted = convertMoney(native, rate);
    if (!moneyRepresentable(converted.amount, reporting)) {
      reject();
      continue;
    }
    if (r?.original && r.status === 'INTERPRETED') {
      const original = r.original;
      const changed =
        !sameDecimalText(p.quantity, original.quantity) ||
        (['price', 'marketValue'] as const).some((key) => {
          if (!sameDecimalText(p[key], original[key])) return true;
          const before = moneyTerm(original[key], p.currency),
            after = moneyTerm(p[key], p.currency);
          return !!before && !!after && compareDecimals(before.budget, after.budget) !== 0;
        }) ||
        (!!original.date && original.date !== p.date);
      if (changed) amended.add(line);
    }
    const value = asNumber(native.amount);
    if (p.unsupported || value < 0) {
      unrepresented.add(line);
      reject();
      if (value < 0) {
        liabilityValues.push(converted);
      } else values.push(converted);
    } else if (!blocked.has(line) || r?.repairable) {
      if (r?.repairable) {
        blocked.delete(line);
        repaired.add(line);
      }
      if (asset.startsWith('CASH.')) balances.push(converted);
      else values.push(converted);
      if (line) includedLines.push(line);
      else addedIndices.push(index);
      includedIndices.push(index);
      includedValues.push(converted);
    }
    classDetails.push({
      line,
      asset,
      providerClass: p.identity?.assetClass ?? '',
      currency: p.currency,
      native,
      converted,
      rate,
    });
  }
  const includedSet = new Set(includedLines);
  for (const r of audit.rows) {
    if (
      r.scope === 'snapshot' &&
      r.status === 'INTERPRETED' &&
      (r.reason === 'cash' || r.reason === 'position') &&
      !includedSet.has(r.line) &&
      !unrepresented.has(r.line)
    )
      blocked.add(r.line);
  }
  const positionTerm = sumMoney(values),
    cashTerm = sumMoney(balances);
  const pos = asNumber(positionTerm.amount),
    cash = asNumber(cashTerm.amount);
  const scope =
    !audit.unsupportedAccount &&
    validCurrency(reporting) &&
    (audit.nav === null || (!!audit.baseCurrency && !!audit.asOf)) &&
    (!audit.asOf || audit.asOf === asOf) &&
    (!audit.baseCurrency || audit.baseCurrency === reporting);
  const hasExtras = audit.adjustments.some((a) => a.value !== 0);
  const otherParts: MoneyTerm[] = [];
  for (const item of audit.adjustments) {
    const term = sourceMoneyTerm(item.raw, reporting);
    if (!term) {
      blocked.add(item.line);
      continue;
    }
    (item.category === 'other' ? otherParts : liabilityValues).push(term);
  }
  const otherTerm = sumMoney(otherParts),
    liabilityTerm = sumMoney(liabilityValues);
  const other = scope ? asNumber(otherTerm.amount) : null;
  const liabilities = scope ? asNumber(liabilityTerm.amount) : null;
  const totalTerm = sumMoney([positionTerm, cashTerm, otherTerm, liabilityTerm]);
  const reconstructed = scope && rows.length ? asNumber(totalTerm.amount) : null;
  const declared = scope ? audit.nav : null;
  const navTerm = declared === null ? null : sourceMoneyTerm(audit.navRaw, reporting);
  const navComparison =
    navTerm && reconstructed !== null ? compareMoney(totalTerm, navTerm, reporting) : null;
  const difference = navComparison?.difference ?? null,
    relative = navComparison?.relative ?? null;
  const tolerance = navComparison?.tolerance ?? null;
  const available =
    reconstructed !== null &&
    (declared === null || !!navComparison?.available) &&
    [totalTerm, positionTerm, cashTerm, otherTerm, liabilityTerm].every((t) =>
      moneyRepresentable(t.amount, reporting),
    );
  const classes = reconcileClasses(audit, rows, classDetails, scope);
  const navStatus: ReconciliationStatus =
    !scope || !available
      ? 'INSUFFICIENT'
      : declared === null
        ? 'NAV_UNAVAILABLE'
        : navComparison?.match
          ? 'RECONCILED'
          : 'DIFFERENCE';
  const unsupported =
    audit.unsupportedAccount ||
    hasExtras ||
    unrepresented.size > 0 ||
    audit.rows.some((r) => r.scope === 'snapshot' && r.status === 'UNSUPPORTED_INSTRUMENT');
  const status: ReconciliationStatus = audit.unsupportedAccount
    ? 'UNSUPPORTED'
    : !scope || !available || invalidManual || amended.size > 0 || blocked.size > unrepresented.size
      ? 'INSUFFICIENT'
      : navStatus === 'DIFFERENCE' || classes.status === 'DIFFERENCE'
        ? 'DIFFERENCE'
        : unsupported
          ? 'UNSUPPORTED'
          : classes.status === 'INSUFFICIENT'
            ? 'INSUFFICIENT'
            : navStatus;
  const included = asNumber(sumMoney(includedValues).amount);
  return {
    status,
    navStatus,
    classStatus: classes.status,
    classControls: classes.checks,
    uncoveredClassLines: classes.uncoveredLines,
    positions: Number.isFinite(pos) ? pos : null,
    cash: Number.isFinite(cash) ? cash : null,
    other,
    liabilities,
    reconstructed: available ? reconstructed : null,
    declared,
    difference,
    relative: relative !== null && Number.isFinite(relative) ? relative : null,
    tolerance: Number.isFinite(tolerance) ? tolerance : null,
    amendedLines: [...amended],
    includedIndices,
    addedIndices,
    blockingRows: [
      ...new Set([
        ...blocked,
        ...amended,
        ...classes.checks
          .filter((c) => c.status === 'DIFFERENCE' || c.status === 'AMBIGUOUS')
          .map((c) => c.line),
      ]),
    ].sort((a, b) => a - b),
    includedLines,
    repairedLines: [...repaired],
    included: Number.isFinite(included) ? included : 0,
    completeEligible: status === 'RECONCILED' || status === 'NAV_UNAVAILABLE',
  };
}
