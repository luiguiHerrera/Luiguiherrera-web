import { isIsoDate, neumaierSum } from './engine.ts';
import {
  recordedDate,
  validCurrency,
  orderedOperations,
  readAmount,
  suggestMapping,
  type OperationInput,
} from './intake.ts';

export type FundingEvent = {
  date: string;
  amount: number;
  time?: string;
  timezone?: string;
  sequence?: number;
};
export type AccountEvidence =
  | { kind: 'IBKR_TWR'; start: string; end: string; currency: string; fraction: number; account?: string }
  | {
      kind: 'COMPLETE_LEDGER';
      start: string;
      end: string;
      currency: string;
      endingValue: number;
      flows: FundingEvent[];
      initialBalance?: number;
    };

// A statement may identify subaccounts in data columns outside its account summary.
export function activityAccountIds(rows: readonly string[][]) {
  const accountColumns = new Map<string, number>(),
    accounts = new Set<string>();
  for (const [section, type, ...cells] of rows) {
    if (type === 'Header') {
      accountColumns.set(section, suggestMapping(cells).account ?? -1);
      continue;
    }
    if (type !== 'Data') continue;
    const field = cells[0]?.trim().toLowerCase();
    if (
      section === 'Account Information' &&
      ['account', 'account id', 'accountid', 'clientaccountid'].includes(field)
    ) {
      const account = cells[1]?.trim();
      if (account) accounts.add(account);
    }
    const detail = cells[accountColumns.get(section) ?? -1]?.trim();
    if (detail) accounts.add(detail);
  }
  return accounts;
}

// A default Activity Statement can contain several distinct tables with the same section name.
export function brokerPerformance(rows: readonly string[][]): AccountEvidence | null {
  const periods = rows.filter((r) => r[0] === 'Statement' && r[1] === 'Data' && r[2] === 'Period');
  const accounts = activityAccountIds(rows);
  const currencies = rows.filter(
    (r) => r[0] === 'Account Information' && r[1] === 'Data' && r[2] === 'Base Currency',
  );
  if (periods.length !== 1 || accounts.size > 1 || currencies.length !== 1) return null;
  const parts = (periods[0][3] ?? '').split(/\s+-\s+/);
  const start = recordedDate(parts[0] ?? ''),
    end = recordedDate(parts.at(-1) ?? '');
  const currency = currencies[0][3] ?? '';
  if (parts.length > 2 || !start || !end || end < start || !validCurrency(currency)) return null;
  let rateTable = false;
  const values: string[] = [];
  for (const [section, type, ...cells] of rows) {
    if (section !== 'Net Asset Value') continue;
    while (cells.length && cells[cells.length - 1] === '') cells.pop();
    if (type === 'Header') rateTable = cells.length === 1 && cells[0] === 'Time Weighted Rate of Return';
    else if (type === 'Data' && rateTable) {
      if (cells.length !== 1) return null;
      values.push(cells[0]);
    }
  }
  if (values.length !== 1 || !/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)\s*%?$/.test(values[0])) return null;
  const percent = readAmount(values[0].replace('%', '').trim());
  if (percent === null) return null;
  const fraction = percent / 100;
  const account = [...accounts][0];
  return Number.isFinite(fraction) && fraction >= -1 && (!percent || fraction !== 0)
    ? { kind: 'IBKR_TWR', start, end, currency, fraction, ...(account ? { account } : {}) }
    : null;
}

type PerformanceOptions = { opening?: { date: string; value: number }; orderConfirmed?: boolean };

// Cross-currency external flows require a valuation-date conversion for each
// flow. A closing statement FX rate cannot stand in for those conversions.
export function ledgerPerformance(
  operations: readonly OperationInput[],
  currency: string,
  end: string,
  endingValue: number,
  options: PerformanceOptions = {},
): AccountEvidence | null {
  if (!validCurrency(currency) || !isIsoDate(end) || !Number.isFinite(endingValue) || endingValue < 0)
    return null;
  const { dated, errors } = orderedOperations(operations, end, options.orderConfirmed);
  const opening = options.opening;
  if (
    errors.length ||
    (opening &&
      (!isIsoDate(opening.date) ||
        opening.date > end ||
        !Number.isFinite(opening.value) ||
        opening.value <= 0))
  )
    return null;
  if (!opening && dated[0]?.row.kind !== 'deposit') return null;
  const flows: FundingEvent[] = [];
  for (const { row, date } of dated) {
    if (opening && date < opening.date) return null;
    if (row.kind !== 'deposit' && row.kind !== 'withdraw') continue;
    const amount = readAmount(row.amount);
    if (row.currency.trim().toUpperCase() !== currency || amount === null || amount <= 0) return null;
    flows.push({
      date,
      amount: row.kind === 'deposit' ? amount : -amount,
      ...(row.time ? { time: row.time } : {}),
      ...(row.timezone ? { timezone: row.timezone } : {}),
      ...(row.sequence !== undefined ? { sequence: row.sequence } : {}),
    });
  }
  return {
    kind: 'COMPLETE_LEDGER',
    start: opening?.date ?? flows[0].date,
    end,
    currency,
    endingValue,
    flows,
    ...(opening ? { initialBalance: opening.value } : {}),
  };
}

export type AccountPeriod = {
  start: string;
  end: string;
  fraction: number;
  closing: 'TOTAL_LOSS' | 'FULL_WITHDRAWAL' | 'PERIOD_END';
};
type LedgerResult = {
  funding: number | null;
  gain: number | null;
  fraction: number | null;
  periods?: AccountPeriod[];
};

export function ledgerReturn(
  evidence: Extract<AccountEvidence, { kind: 'COMPLETE_LEDGER' }>,
  before: readonly (number | null)[],
): LedgerResult {
  const net = neumaierSum(evidence.flows.map((flow) => flow.amount));
  const funding = Number.isFinite(net) ? net : null;
  const difference = evidence.endingValue - (evidence.initialBalance ?? 0) - net;
  const gain = Number.isFinite(difference) ? difference : null;
  const result: LedgerResult = { funding, gain, fraction: null };
  const periods: AccountPeriod[] = [];
  let start = evidence.start;
  let opening = evidence.initialBalance ?? evidence.flows[0]?.amount;
  let growth = 1;
  if (!(opening > 0) || !Number.isFinite(opening)) return result;
  const flows = evidence.initialBalance === undefined ? evidence.flows.slice(1) : evidence.flows;
  function close(end: string, closing: AccountPeriod['closing']) {
    if (!Number.isFinite(growth) || (growth > 0 && growth - 1 === -1)) return;
    periods.push({ start, end, fraction: growth - 1, closing });
    result.periods = periods;
    growth = 1;
  }
  function link(mark: number) {
    const factor = mark / opening,
      joined = growth * factor;
    if (!Number.isFinite(factor) || !Number.isFinite(joined) || (mark > 0 && joined === 0)) return false;
    growth = joined;
    return true;
  }
  for (const [i, flow] of flows.entries()) {
    const mark = before[i];
    if (mark == null || !Number.isFinite(mark) || mark < 0) return result;
    if (opening > 0) {
      if (!link(mark)) return result;
      if (mark === 0) close(flow.date, 'TOTAL_LOSS');
    } else if (mark !== 0) return result; // No invested capital that could produce this mark.
    const funded = mark + flow.amount;
    if (!Number.isFinite(funded) || funded < 0) return result;
    if (mark > 0 && funded === 0) close(flow.date, 'FULL_WITHDRAWAL');
    if (mark === 0 && funded > 0) start = flow.date;
    opening = funded;
  }
  if (
    opening <= 0 ||
    !Number.isFinite(evidence.endingValue) ||
    evidence.endingValue < 0 ||
    !link(evidence.endingValue)
  )
    return result;
  if (periods.length) close(evidence.end, evidence.endingValue === 0 ? 'TOTAL_LOSS' : 'PERIOD_END');
  else if (growth === 0 || growth - 1 !== -1) result.fraction = growth - 1;
  return result;
}
