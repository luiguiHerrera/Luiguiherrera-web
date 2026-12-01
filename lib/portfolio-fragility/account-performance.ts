import { neumaierSum } from './engine.ts';
import { recordedDate, validCurrency, type OperationInput } from './intake.ts';

export type FundingEvent = { date: string; amount: number };
export type AccountEvidence =
  | { kind: 'IBKR_TWR'; start: string; end: string; currency: string; fraction: number }
  | { kind: 'COMPLETE_LEDGER'; start: string; end: string; currency: string; endingValue: number; flows: FundingEvent[] };

// A default Activity Statement can contain several distinct tables with the same section name.
export function brokerPerformance(rows: readonly string[][]): AccountEvidence | null {
  const periods = rows.filter(r => r[0] === 'Statement' && r[1] === 'Data' && r[2] === 'Period');
  const accounts = rows.filter(r => r[0] === 'Account Information' && r[1] === 'Data' && r[2] === 'Account');
  const currencies = rows.filter(r => r[0] === 'Account Information' && r[1] === 'Data' && r[2] === 'Base Currency');
  if (periods.length !== 1 || accounts.length > 1 || currencies.length !== 1) return null;
  const parts = (periods[0][3] ?? '').split(/\s+-\s+/);
  const start = recordedDate(parts[0] ?? ''), end = recordedDate(parts.at(-1) ?? '');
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
  const fraction = Number(values[0].replace('%', '').trim()) / 100;
  return Number.isFinite(fraction) && fraction >= -1 ? {kind:'IBKR_TWR',start,end,currency,fraction} : null;
}

// The caller passes only a reconcilable, confirmed ledger starting at zero.
export function ledgerPerformance(operations: readonly OperationInput[], currency: string, end: string, endingValue: number): AccountEvidence | null {
  const ledger = operations.map(row => ({...row,date:recordedDate(row.date)})).sort((a,b) => a.date.localeCompare(b.date));
  if (!ledger.length || ledger[0].kind !== 'deposit' || !Number.isFinite(endingValue) || endingValue < 0) return null;
  const flows: FundingEvent[] = [];
  for (const row of ledger) {
    if (row.kind !== 'deposit' && row.kind !== 'withdraw') continue;
    const amount = Number(row.amount);
    if (!row.date || row.date > end || row.currency.trim().toUpperCase() !== currency || !Number.isFinite(amount) || amount <= 0) return null;
    flows.push({date:row.date,amount:row.kind === 'deposit' ? amount : -amount});
  }
  return {kind:'COMPLETE_LEDGER',start:flows[0].date,end,currency,endingValue,flows};
}

export function ledgerReturn(evidence: Extract<AccountEvidence, {kind:'COMPLETE_LEDGER'}>, before: readonly (number | null)[]) {
  const net = neumaierSum(evidence.flows.map(flow => flow.amount));
  const funding = Number.isFinite(net) ? net : null;
  const difference = evidence.endingValue - net;
  const gain = Number.isFinite(difference) ? difference : null;
  let opening = evidence.flows[0].amount;
  let growth = 1;
  for (let i = 1; i < evidence.flows.length; i++) {
    const mark = before[i - 1];
    if (mark == null || !Number.isFinite(mark) || mark < 0 || opening <= 0) return {funding,gain,fraction:null};
    growth *= mark / opening;
    opening = mark + evidence.flows[i].amount;
    if (!Number.isFinite(opening) || opening <= 0) return {funding,gain,fraction:null};
  }
  const fraction = growth * (evidence.endingValue / opening) - 1;
  return {funding,gain,fraction:Number.isFinite(fraction) ? fraction : null};
}
