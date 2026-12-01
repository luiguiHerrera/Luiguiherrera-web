import { isIsoDate, normalizeWeights } from './engine.ts';
import { ASSET_ID, MAX_ASSET_ID, MAX_POSITIONS } from './holdings-input.ts';
import { recordedDate, validCurrency } from './intake.ts';
import type { InstrumentIdentity } from './broker-types.ts';
import {
  readDecimal,
  asNumber,
  add,
  negate,
  multiply,
  zero,
  positive,
  representable,
  exactQuotient,
  type Decimal,
} from './ledger-money.ts';

export type OperationKind =
  | 'buy'
  | 'sell'
  | 'deposit'
  | 'withdraw'
  | 'interest'
  | 'income'
  | 'expense'
  | 'tax'
  | 'rebate'
  | 'fee'
  | '';
type SourceFields = {
  identity?: InstrumentIdentity;
  sourceLine?: number;
  raw?: Record<string, string>;
  unsupported?: boolean;
};
export type PositionInput = SourceFields & {
  asset: string;
  quantity: string;
  price: string;
  marketValue: string;
  currency: string;
  date: string;
};
export type OperationInput = SourceFields & {
  kind: OperationKind;
  asset: string;
  date: string;
  amount: string;
  price: string;
  quantity: string;
  currency: string;
  fee: string;
  feeCurrency?: string;
  feeEffect?: 'cash' | 'expense';
  time?: string;
  timezone?: string;
  settlementDate?: string;
  sequence?: number;
};
export type Issue =
  | 'position'
  | 'operation'
  | 'currency'
  | 'date'
  | 'cash'
  | 'valuation'
  | 'incomplete'
  | 'short'
  | 'fx'
  | 'limit'
  | 'order'
  | 'financing'
  | 'precision';
export type Problem = { row?: number; code: Issue };
export type OpeningBalances = { date: string; rows: PositionInput[] };
export type LedgerOptions = { opening?: OpeningBalances; orderConfirmed?: boolean };
export const emptyOperation: OperationInput = {
  kind: 'buy',
  asset: '',
  date: '',
  amount: '',
  price: '',
  quantity: '',
  currency: '',
  fee: '',
};
export const emptyPosition: PositionInput = {
  asset: '',
  date: '',
  quantity: '',
  price: '',
  marketValue: '',
  currency: '',
};

const symbol = (text: string) => text.trim().toUpperCase();
const validAsset = (value: string) => value.length <= MAX_ASSET_ID && ASSET_ID.test(value);
export function readAmount(text: string) {
  const d = readDecimal(text);
  return d === null ? null : asNumber(d);
}

// CASH.<CCY> is a nominal balance in that currency. A negative signed
// balance may still be carried into reconciliation as a liability.
export function validCashPosition(row: PositionInput): boolean {
  const asset = symbol(row.asset);
  if (!asset.startsWith('CASH.')) return true;
  const currency = symbol(row.currency);
  const declaredClass = row.identity?.assetClass.trim().toUpperCase();
  if (
    !validCurrency(currency) ||
    asset !== 'CASH.' + currency ||
    (declaredClass && declaredClass !== 'CASH') ||
    (row.identity?.currency && symbol(row.identity.currency) !== currency)
  )
    return false;
  const units = readDecimal(row.quantity);
  const value = readDecimal(row.marketValue);
  if ((!units && row.quantity.trim()) || (!value && row.marketValue.trim()) || (!units && !value))
    return false;
  const par: Decimal = { coefficient: BigInt(1), exponent: 0 };
  for (const raw of [row.price, row.identity?.multiplier ?? '']) {
    if (!raw.trim()) continue;
    const parsed = readDecimal(raw);
    if (!parsed || add(parsed, negate(par)).coefficient !== zero.coefficient) return false;
  }
  return !units || !value || add(units, negate(value)).coefficient === zero.coefficient;
}

function timeKey(row: OperationInput): string | null {
  const embedded = /^(?:\d{4}-\d{2}-\d{2}|\d{8})[ T,;]+(\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?)$/.exec(
    row.date.trim(),
  )?.[1];
  const clock = row.time?.trim() || embedded || '';
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.(\d{1,9}))?)?$/.exec(clock);
  return match ? match[1] + match[2] + (match[3] ?? '00') + (match[4] ?? '').padEnd(9, '0') : null;
}

export function orderedOperations(rows: readonly OperationInput[], asOf: string, orderConfirmed = false) {
  const errors: Problem[] = [];
  const days = new Map<string, { row: OperationInput; i: number; date: string; time: string | null }[]>();
  for (const [i, row] of rows.entries()) {
    const date = recordedDate(row.date),
      time = timeKey(row);
    if (
      !date ||
      date > asOf ||
      ((row.time || /^(?:\d{4}-\d{2}-\d{2}|\d{8})[ T,;]/.test(row.date.trim())) && !time) ||
      (row.settlementDate && (!isIsoDate(row.settlementDate) || row.settlementDate < date))
    ) {
      errors.push({ row: i + 1, code: 'date' });
      continue;
    }
    const items = days.get(date) ?? [];
    items.push({ row, i, date, time });
    days.set(date, items);
  }
  const dated = [...days.keys()].sort().flatMap((date) => {
    const items = days.get(date)!;
    if (items.length < 2) return items;
    const allCashDebits = items.every(({ row }) => {
      if (['fee', 'tax', 'expense'].includes(row.kind)) return true;
      if (row.kind !== 'buy') return false;
      const charge = readAmount(row.fee);
      return charge !== null && (row.feeEffect === 'cash' ? charge <= 0 : charge >= 0);
    });
    const allIncome = items.every(({ row }) => ['income', 'rebate', 'interest'].includes(row.kind));
    // Same-direction non-external postings commute for both the solvency check and TWR.
    const needsOrder = !orderConfirmed && !allCashDebits && !allIncome;
    const seq = items.map((x) => x.row.sequence);
    if (seq.every((x) => Number.isSafeInteger(x)) && new Set(seq).size === items.length)
      return items.sort((a, b) => a.row.sequence! - b.row.sequence!);
    if (
      items.every((x) => x.time !== null) &&
      new Set(items.map((x) => x.row.timezone?.trim() ?? '')).size === 1
    ) {
      items.sort((a, b) => a.time!.localeCompare(b.time!));
      if (needsOrder && items.some((x, i) => i > 0 && x.time === items[i - 1].time))
        errors.push({ row: items[0].i + 1, code: 'order' });
    } else if (needsOrder) errors.push({ row: items[0].i + 1, code: 'order' });
    return items;
  });
  return { dated, errors };
}

function trade(row: OperationInput) {
  if (symbol(row.asset).startsWith('CASH.')) return null;
  const price = readDecimal(row.price),
    units = readDecimal(row.quantity),
    gross = readDecimal(row.amount);
  if (
    (row.price.trim() && !positive(price)) ||
    (row.quantity.trim() && !positive(units)) ||
    (row.amount.trim() && !positive(gross))
  )
    return null;
  const quantity = units ?? (price && gross ? exactQuotient(gross, price) : null);
  const paid = gross ?? (price && quantity ? multiply(price, quantity) : null);
  if (!positive(quantity) || !positive(paid) || !representable(paid)) return null;
  if (price && units && gross) {
    const product = multiply(price, units);
    if (!representable(product)) return null;
    const diff = Math.abs(asNumber(add(gross, negate(product))));
    // Permit only rounding at input precision, capped at half a cent and 1 bp for very small trades.
    const cap = Math.min(0.005, asNumber(gross) * 0.0001);
    if (diff > Math.max(cap, Number.EPSILON * asNumber(gross) * 4)) return null;
  }
  const unitPrice = price ?? readDecimal(String(asNumber(paid) / asNumber(quantity)));
  if (!positive(unitPrice)) return null;
  return { quantity, gross: paid, price: unitPrice };
}

type Holding = { asset: string; currency: string; quantity: Decimal; identity?: InstrumentIdentity };
function adjustHolding(
  held: Map<string, Holding>,
  asset: string,
  currency: string,
  change: Decimal,
  identity?: InstrumentIdentity,
) {
  const key = asset + ':' + currency,
    prior = held.get(key);
  if (prior?.identity && identity && JSON.stringify(prior.identity) !== JSON.stringify(identity))
    return false;
  const quantity = add(prior?.quantity ?? zero, change);
  if (quantity.coefficient < zero.coefficient || !representable(quantity)) return false;
  held.set(key, {
    asset,
    currency,
    quantity,
    ...(identity || prior?.identity ? { identity: identity ?? prior?.identity } : {}),
  });
  return true;
}
function holdings(held: Map<string, Holding>) {
  return [...held.values()]
    .filter((row) => positive(row.quantity))
    .map((row) => ({ ...row, quantity: asNumber(row.quantity) }));
}

export function deriveTrade(row: OperationInput) {
  const values = trade(row);
  return (
    values && {
      quantity: asNumber(values.quantity),
      amount: asNumber(values.gross),
      price: asNumber(values.price),
    }
  );
}
export function simplifyPurchases(operations: readonly OperationInput[], asOf: string) {
  const errors: Problem[] = [],
    held = new Map<string, Holding>();
  if (!isIsoDate(asOf)) errors.push({ code: 'date' });
  for (const [i, row] of operations.entries()) {
    const date = recordedDate(row.date),
      asset = symbol(row.asset),
      currency = symbol(row.currency);
    const parsed = trade(row);
    if (!date || date > asOf) errors.push({ row: i + 1, code: 'date' });
    else if (!validCurrency(currency) || (row.feeCurrency && !validCurrency(symbol(row.feeCurrency))))
      errors.push({ row: i + 1, code: 'currency' });
    else if (
      !parsed ||
      row.kind !== 'buy' ||
      row.unsupported ||
      !validAsset(asset) ||
      (row.fee.trim() && readDecimal(row.fee) === null)
    )
      errors.push({ row: i + 1, code: 'operation' });
    else if (!adjustHolding(held, asset, currency, parsed.quantity, row.identity))
      errors.push({ row: i + 1, code: 'precision' });
  }
  if (!operations.length) errors.push({ code: 'incomplete' });
  return { errors, hold: holdings(held) };
}

export function reconstructLedger(
  rows: readonly OperationInput[],
  completeFromZero: boolean,
  asOf: string,
  options: LedgerOptions = {},
) {
  const { dated, errors } = orderedOperations(rows, asOf, options.orderConfirmed);
  const held = new Map<string, Holding>(),
    balances = new Map<string, Decimal>();
  if (!completeFromZero && !options.opening) errors.push({ code: 'incomplete' });
  if (!isIsoDate(asOf)) errors.push({ code: 'date' });
  if (options.opening) {
    const opening = options.opening,
      assets = new Set<string>();
    if (!isIsoDate(opening.date) || opening.date > asOf || !opening.rows.length)
      errors.push({ code: 'incomplete' });
    for (const entry of opening.rows) {
      const currency = symbol(entry.currency),
        asset = symbol(entry.asset),
        q = readDecimal(entry.quantity);
      if (
        !validAsset(asset) ||
        !validCurrency(currency) ||
        !validCashPosition(entry) ||
        entry.unsupported ||
        entry.date !== opening.date ||
        assets.has(asset + ':' + currency)
      ) {
        errors.push({ code: 'position' });
        continue;
      }
      assets.add(asset + ':' + currency);
      if (asset === 'CASH.' + currency) {
        const val = readDecimal(entry.marketValue || entry.quantity);
        if (
          !val ||
          val.coefficient < zero.coefficient ||
          (q && asNumber(q) !== asNumber(val)) ||
          (entry.price.trim() && readAmount(entry.price) !== 1)
        )
          errors.push({ code: 'cash' });
        else balances.set(currency, val);
      } else {
        const mark = positionMark(entry);
        if (!positive(q) || !mark || !positive(mark.marketValue)) errors.push({ code: 'valuation' });
        else adjustHolding(held, asset, currency, q, entry.identity);
      }
    }
  }
  const available = new Map(balances);
  type Settlement = { date: string; currency: string; amount: Decimal; line: number };
  const settlements = new Map<string, Settlement[]>();
  const dueDates = [
    ...new Set(
      dated.flatMap(({ row, date }) =>
        row.settlementDate && row.settlementDate > date ? [row.settlementDate] : [],
      ),
    ),
  ]
    .sort()
    .reverse();
  const classifyBalance = (balance: Decimal, line: number) => {
    if (!representable(balance)) errors.push({ row: line, code: 'precision' });
    else if (balance.coefficient < zero.coefficient) errors.push({ row: line, code: 'financing' });
  };
  function settleThrough(date: string) {
    // At a shared settlement date no intraday sequence is asserted. Preserve
    // individual debits, rather than silently netting them against future credits.
    while (dueDates.length && dueDates[dueDates.length - 1] <= date) {
      const dueDate = dueDates.pop()!;
      for (const due of settlements.get(dueDate) ?? []) {
        const balance = add(available.get(due.currency) ?? zero, due.amount);
        available.set(due.currency, balance);
        classifyBalance(balance, due.line);
      }
      settlements.delete(dueDate);
    }
  }
  const creditKinds: readonly OperationKind[] = ['deposit', 'interest', 'income', 'rebate'];
  const debitKinds: readonly OperationKind[] = ['withdraw', 'expense', 'tax', 'fee'];
  for (const { row, i, date } of dated) {
    settleThrough(date);
    const fail = (code: Issue) => errors.push({ row: i + 1, code });
    const currency = symbol(row.currency),
      asset = symbol(row.asset),
      feeCurrency = symbol(row.feeCurrency || currency);
    if (options.opening && date < options.opening.date) {
      fail('date');
      continue;
    }
    if (!validCurrency(currency) || !validCurrency(feeCurrency)) {
      fail('currency');
      continue;
    }
    if (row.unsupported) {
      fail('operation');
      continue;
    }
    const changes = new Map<string, Decimal>();
    let pending: Decimal | null = null;
    if (creditKinds.includes(row.kind) || debitKinds.includes(row.kind)) {
      const amount = readDecimal(row.amount);
      if (!positive(amount) || (row.fee.trim() && readAmount(row.fee) !== 0)) {
        fail('cash');
        continue;
      }
      changes.set(currency, creditKinds.includes(row.kind) ? amount : negate(amount));
    } else {
      const parsed = trade(row),
        fee = readDecimal(row.fee);
      if (!validAsset(asset) || !['buy', 'sell'].includes(row.kind) || !parsed || !fee) {
        fail('operation');
        continue;
      }
      const buy = row.kind === 'buy';
      if (
        !adjustHolding(held, asset, currency, buy ? parsed.quantity : negate(parsed.quantity), row.identity)
      ) {
        fail('short');
        continue;
      }
      const proceeds = buy ? negate(parsed.gross) : parsed.gross;
      changes.set(currency, proceeds);
      changes.set(
        feeCurrency,
        add(changes.get(feeCurrency) ?? zero, row.feeEffect === 'cash' ? fee : negate(fee)),
      );
      if (row.settlementDate && row.settlementDate > date) {
        pending = proceeds;
        const batch = settlements.get(row.settlementDate) ?? [];
        batch.push({ date: row.settlementDate, currency, amount: pending, line: i + 1 });
        settlements.set(row.settlementDate, batch);
      }
    }
    for (const [ccy, delta] of changes) {
      const balance = add(balances.get(ccy) ?? zero, delta);
      balances.set(ccy, balance);
      if (!representable(balance)) fail('precision');
      const availableChange = pending && ccy === currency ? add(delta, negate(pending)) : delta;
      const settled = add(available.get(ccy) ?? zero, availableChange);
      available.set(ccy, settled);
      classifyBalance(settled, i + 1);
    }
  }
  settleThrough(asOf);
  // Outstanding settlement receivables/payables are outside the long-only cash
  // position contract. Keep evidence, and require a separate current snapshot.
  if (settlements.size) errors.push({ code: 'incomplete' });
  return {
    errors,
    hold: holdings(held),
    cash: new Map([...balances].map(([key, val]) => [key, asNumber(val)])),
    availableCash: new Map([...available].map(([key, val]) => [key, asNumber(val)])),
    pendingSettlement: [...settlements.values()]
      .flat()
      .map((item) => ({ ...item, amount: asNumber(item.amount) })),
  };
}

function positionMark(row: PositionInput) {
  const q = readDecimal(row.quantity),
    price = readDecimal(row.price || (symbol(row.asset).startsWith('CASH.') ? '1' : '')),
    value = readDecimal(row.marketValue);
  if (
    (row.quantity.trim() && (!q || q.coefficient < zero.coefficient)) ||
    (row.price.trim() && !positive(price)) ||
    (row.marketValue.trim() && (!value || value.coefficient < zero.coefficient))
  )
    return null;
  const derived = q && price ? multiply(q, price) : null,
    marketValue = value ?? derived;
  if (
    !marketValue ||
    !representable(marketValue) ||
    (derived && !representable(derived)) ||
    (q && positive(q) !== positive(marketValue))
  )
    return null;
  if (value && derived) {
    const diff = Math.abs(asNumber(add(value, negate(derived))));
    if (diff > Math.max(Math.min(0.005, asNumber(value) * 0.0001), Number.EPSILON * asNumber(value) * 4))
      return null;
  }
  return { q, price, marketValue };
}
export function valueCurrentPositions(
  rows: readonly PositionInput[],
  asOf: string,
  reportCurrency: string,
  fx: Readonly<Record<string, string>>,
  cashDeclared: boolean,
) {
  const errors: Problem[] = [];
  const positions: {
    asset: string;
    currency: string;
    quantity: number | null;
    price: number | null;
    marketValue: number;
    identity?: InstrumentIdentity;
  }[] = [];
  const weights: { assetId: string; rawWeight: number }[] = [];
  let sum = zero;
  if (!cashDeclared) errors.push({ code: 'cash' });
  if (!isIsoDate(asOf)) errors.push({ code: 'date' });
  const currencies = [...new Set(rows.map((row) => symbol(row.currency)).filter(validCurrency))];
  const reporting = reportCurrency ? symbol(reportCurrency) : currencies.length === 1 ? currencies[0] : '';
  if (!validCurrency(reporting)) errors.push({ code: 'currency' });
  if (rows.length > MAX_POSITIONS) errors.push({ code: 'limit' });
  const seen = new Set<string>();
  for (const [i, row] of rows.entries()) {
    const asset = symbol(row.asset),
      currency = symbol(row.currency),
      line = i + 1;
    if (!validAsset(asset) || !validCashPosition(row) || row.unsupported || seen.has(asset)) {
      errors.push({ row: line, code: 'position' });
      continue;
    }
    seen.add(asset);
    if (!validCurrency(currency)) {
      errors.push({ row: line, code: 'currency' });
      continue;
    }
    if (row.date.trim() && recordedDate(row.date) !== asOf) {
      errors.push({ row: line, code: 'date' });
      continue;
    }
    const mark = positionMark(row);
    if (!mark) {
      errors.push({ row: line, code: 'valuation' });
      continue;
    }
    if (!positive(mark.marketValue)) continue;
    positions.push({
      asset,
      currency,
      quantity: mark.q ? asNumber(mark.q) : null,
      price: mark.price ? asNumber(mark.price) : null,
      marketValue: asNumber(mark.marketValue),
      ...(row.identity ? { identity: row.identity } : {}),
    });
    const rate = readDecimal(currency === reporting ? '1' : (fx[currency] ?? ''));
    if (!positive(rate)) {
      errors.push({ row: line, code: 'fx' });
      continue;
    }
    const converted = multiply(mark.marketValue, rate);
    if (!representable(converted)) {
      errors.push({ row: line, code: 'precision' });
      continue;
    }
    sum = add(sum, converted);
    weights.push({ assetId: asset, rawWeight: asNumber(converted) });
  }
  const total = asNumber(sum),
    normalized = normalizeWeights(weights);
  if (
    normalized.status !== 'OK' ||
    !representable(sum) ||
    weights.length !== positions.length ||
    weights.some((row) => !(row.rawWeight / total > 0)) ||
    normalized.normalized_weights.some((w) => !Number.isFinite(w) || w <= 0)
  )
    errors.push({ code: 'valuation' });
  return { errors, positions, currencies, reporting, total, weights, normalized };
}
