import { neumaierSum, isIsoDate } from './engine.ts';
import { ASSET_ID, MAX_ASSET_ID } from './holdings-input.ts';
import { readAmount, validCashPosition, type PositionInput } from './ledger.ts';
import { validCurrency } from './intake.ts';
import { unresolved, type BrokerAudit } from './broker-types.ts';

export type ReconciliationStatus =
  | 'RECONCILED'
  | 'DIFFERENCE'
  | 'NAV_UNAVAILABLE'
  | 'INSUFFICIENT'
  | 'UNSUPPORTED';
function minorUnit(currency: string) {
  try {
    return (
      10 **
      -(
        new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
          .maximumFractionDigits ?? 2
      )
    );
  } catch {
    return 0.01;
  }
}
// Rounding uncertainty is capped at one half of a currency minor unit per source term.
// This avoids treating the unpadded integer "1000" as permission to ignore dollars.
function rounding(raw: string, unit: number) {
  const match = /^[+-]?\d+(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(raw.replaceAll(',', ''));
  const quantum = match ? 10 ** (Number(match[2] ?? 0) - (match[1]?.length ?? 0)) : unit;
  return Math.min(quantum, unit) / 2;
}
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
  const values: number[] = [],
    balances: number[] = [],
    liabilityValues: number[] = [],
    includedLines: number[] = [],
    includedIndices: number[] = [],
    addedIndices: number[] = [];
  const amended = new Set<number>();
  const repaired = new Set<number>(),
    keys = new Set<string>(),
    repeated = new Set<string>();
  const unrepresented = new Set<number>();
  const includedValues: number[] = [],
    cashDebts: number[] = [],
    shorts: number[] = [];
  const unit = minorUnit(reporting);
  let uncertainty = 0,
    invalidManual = false;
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
    const q = readAmount(p.quantity),
      price = readAmount(p.price),
      quoted = readAmount(p.marketValue);
    if (
      !validCashPosition(p) ||
      !ASSET_ID.test(asset) ||
      p.asset.length > MAX_ASSET_ID ||
      repeated.has(asset) ||
      !validCurrency(p.currency) ||
      !isIsoDate(asOf) ||
      (p.date && p.date !== asOf) ||
      (p.quantity && q === null) ||
      (p.price && (price === null || price <= 0)) ||
      (p.marketValue && quoted === null) ||
      (r?.asset && r.asset !== p.asset) ||
      (r?.currency && r.currency !== p.currency)
    ) {
      reject();
      continue;
    }
    const product = q !== null && price !== null ? q * price : null;
    const value = quoted ?? (p.unsupported ? null : product);
    const rate = p.currency === reporting ? 1 : readAmount(fx[p.currency] ?? '');
    const localUnit = minorUnit(p.currency);
    if (
      value === null ||
      !Number.isFinite(value) ||
      (q !== null && ((q > 0 && value <= 0) || (q === 0 && value !== 0))) ||
      rate === null ||
      rate <= 0 ||
      (product !== null && (!Number.isFinite(product) || (q !== 0 && product === 0))) ||
      (product !== null &&
        quoted !== null &&
        !p.unsupported &&
        Math.abs(quoted - product) >
          rounding(p.raw?.value ?? p.marketValue, localUnit) + 4 * Number.EPSILON * Math.abs(product))
    ) {
      reject();
      continue;
    }
    if (r?.original && r.status === 'INTERPRETED') {
      const original = r.original;
      const changed =
        (['quantity', 'price', 'marketValue'] as const).some(
          (k) => readAmount(p[k]) !== readAmount(original[k]),
        ) ||
        (!!original.date && original.date !== p.date);
      if (changed) amended.add(line);
    }
    const converted = value * rate;
    if (!Number.isFinite(converted) || (value !== 0 && converted === 0)) {
      reject();
      continue;
    }
    if (p.unsupported || value < 0) {
      unrepresented.add(line);
      reject();
      if (value < 0) {
        liabilityValues.push(converted);
        (asset.startsWith('CASH.') ? cashDebts : shorts).push(converted);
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
    uncertainty += rounding(p.raw?.value ?? p.marketValue, localUnit) * rate;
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
  const pos = neumaierSum(values),
    cash = neumaierSum(balances);
  const scope =
    !audit.unsupportedAccount &&
    validCurrency(reporting) &&
    (audit.nav === null || (!!audit.baseCurrency && !!audit.asOf)) &&
    (!audit.asOf || audit.asOf === asOf) &&
    (!audit.baseCurrency || audit.baseCurrency === reporting);
  const hasExtras = audit.adjustments.some((a) => a.value !== 0);
  const other = scope
    ? neumaierSum(audit.adjustments.filter((a) => a.category === 'other').map((a) => a.value))
    : null;
  const liabilities = scope
    ? neumaierSum([
        ...liabilityValues,
        ...audit.adjustments.filter((a) => a.category === 'liability').map((a) => a.value),
      ])
    : null;
  if (scope) for (const item of audit.adjustments) uncertainty += rounding(item.raw, unit);
  const reconstructed = scope && rows.length ? neumaierSum([pos, cash, other ?? 0, liabilities ?? 0]) : null;
  const declared = scope ? audit.nav : null;
  const delta = declared === null || reconstructed === null ? null : declared - reconstructed;
  const difference = delta !== null && Number.isFinite(delta) ? delta : null;
  const relative =
    difference !== null && declared !== null && declared !== 0 ? difference / Math.abs(declared) : null;
  const scale = Math.max(Math.abs(declared ?? 0), Math.abs(reconstructed ?? 0));
  const tolerance = uncertainty + rounding(audit.navRaw, unit) + 4 * Number.EPSILON * scale;
  const numericScale = Math.max(Math.abs(declared ?? 0), Math.abs(reconstructed ?? 0));
  const available =
    4 * Number.EPSILON * numericScale <= unit &&
    Number.isFinite(uncertainty) &&
    Number.isFinite(reconstructed) &&
    Number.isFinite(pos) &&
    Number.isFinite(cash) &&
    Number.isFinite(liabilities);
  const positionControls = audit.controls.filter((c) => c.kind === 'positions');
  const controls = [
    ...audit.controls
      .filter((c) => c.kind === 'cash')
      .map((c) => ({ ...c, actual: neumaierSum([cash, ...cashDebts]) })),
    ...(positionControls.length
      ? [
          {
            value: neumaierSum(positionControls.map((c) => c.value)),
            actual: neumaierSum([pos, ...shorts]),
            raw: '',
          },
        ]
      : []),
  ];
  const controlMismatch =
    scope &&
    controls.some(
      (c) =>
        Math.abs(c.value - c.actual) >
        uncertainty +
          rounding(c.raw, unit) +
          4 * Number.EPSILON * Math.max(Math.abs(c.value), Math.abs(c.actual)),
    );
  const unsupported =
    audit.unsupportedAccount ||
    hasExtras ||
    unrepresented.size > 0 ||
    audit.rows.some((r) => r.scope === 'snapshot' && r.status === 'UNSUPPORTED_INSTRUMENT');
  const status: ReconciliationStatus = audit.unsupportedAccount
    ? 'UNSUPPORTED'
    : !scope || !available || invalidManual || amended.size > 0 || blocked.size > unrepresented.size
      ? 'INSUFFICIENT'
      : (difference !== null && Math.abs(difference) > tolerance) || controlMismatch
        ? 'DIFFERENCE'
        : unsupported
          ? 'UNSUPPORTED'
          : declared === null
            ? 'NAV_UNAVAILABLE'
            : 'RECONCILED';
  const included = neumaierSum(includedValues);
  return {
    status,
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
    blockingRows: [...new Set([...blocked, ...amended])].sort((a, b) => a - b),
    includedLines,
    repairedLines: [...repaired],
    included: Number.isFinite(included) ? included : 0,
    completeEligible: status === 'RECONCILED' || status === 'NAV_UNAVAILABLE',
  };
}
