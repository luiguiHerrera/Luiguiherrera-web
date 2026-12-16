import {
  brokerClass,
  unresolved,
  type BrokerAudit,
  type BrokerClassControl,
  type BrokerClassScope,
} from './broker-types.ts';
import type { PositionInput } from './ledger.ts';
import {
  asNumber,
  compareMoney,
  sourceMoneyTerm,
  sumMoney,
  type Decimal,
  type MoneyTerm,
} from './ledger-money.ts';

export type BrokerClassDetail = {
  line: number;
  asset: string;
  providerClass: string;
  currency: string;
  native: MoneyTerm;
  converted: MoneyTerm;
  rate: Decimal;
};
type ControlStatus = 'MATCH' | 'DIFFERENCE' | 'AMBIGUOUS' | 'DUPLICATE' | 'UNSUPPORTED' | 'INSUFFICIENT';
export type ClassCheck = Pick<
  BrokerClassControl,
  | 'line'
  | 'section'
  | 'label'
  | 'scope'
  | 'kind'
  | 'raw'
  | 'currency'
  | 'native'
  | 'symbol'
  | 'side'
  | 'field'
  | 'duplicateOf'
  | 'isin'
  | 'conid'
  | 'exchange'
> & {
  declared: number | null;
  actual: number | null;
  difference: number | null;
  tolerance: number | null;
  status: ControlStatus;
  detailLines: number[];
};
function isSecurity(scope: BrokerClassScope) {
  return scope !== 'cash';
}
function isMember(control: BrokerClassScope, detail: BrokerClassScope): boolean {
  if (control === 'net_assets') return true;
  if (control === 'positions') return isSecurity(detail);
  if (control === 'stocks_etfs') return detail === 'stock' || detail === 'etf';
  return control === detail;
}

export function reconcileClasses(
  audit: BrokerAudit,
  rows: readonly PositionInput[],
  details: readonly BrokerClassDetail[],
  inScope: boolean,
) {
  const detailByLine = new Map(details.filter((d) => d.line).map((d) => [d.line, d]));
  const covered = new Set<number>();
  const classRows = rows.map((row) => ({
    symbol: row.identity?.ticker || row.asset,
    currency: row.currency,
    identity: row.identity,
    line: row.sourceLine ?? 0,
    scope: row.asset.startsWith('CASH.') ? ('cash' as const) : brokerClass(row.identity?.assetClass ?? ''),
  }));
  const recordedLines = new Set([...classRows.map((p) => p.line), ...audit.controls.map((c) => c.line)]);
  for (const row of audit.rows) {
    if (row.scope !== 'snapshot' || recordedLines.has(row.line) || !unresolved(row)) continue;
    const section = row.section.toLowerCase();
    if (section !== 'cash report' && section !== 'open positions') continue;
    classRows.push({
      line: row.line,
      symbol: row.asset ?? '',
      currency: row.currency ?? '',
      identity: undefined,
      scope: section === 'cash report' ? 'cash' : brokerClass(row.providerClass ?? ''),
    });
  }
  // Partition once so thousands of symbol subtotals do not each scan the whole extract.
  const partitions = new Map<string, typeof classRows>();
  const scopeKey = (currency: string, symbol: string) => JSON.stringify([currency, symbol]);
  for (const candidate of classRows) {
    for (const currency of new Set(['', candidate.currency])) {
      for (const symbol of new Set(['', candidate.symbol])) {
        const key = scopeKey(currency, symbol);
        const bucket = partitions.get(key);
        if (bucket) bucket.push(candidate);
        else partitions.set(key, [candidate]);
      }
    }
  }
  const peerKey = (c: BrokerClassControl, scope: BrokerClassScope) =>
    JSON.stringify([c.section, c.native, c.currency, c.symbol, c.conid, c.isin, c.exchange, c.side, scope]);
  const declaredScopes = new Set(audit.controls.map((c) => peerKey(c, c.scope)));
  const checks: ClassCheck[] = audit.controls.map((control) => {
    const { value, conflict, ...source } = control;
    const result: ClassCheck = {
      ...source,
      declared: value,
      actual: null,
      difference: null,
      tolerance: null,
      status: 'INSUFFICIENT',
      detailLines: [],
    };
    if (conflict) return { ...result, status: 'AMBIGUOUS' };
    if (control.duplicateOf) return { ...result, status: 'DUPLICATE' };
    if (control.scope === 'unknown') return { ...result, status: 'UNSUPPORTED' };
    if (!inScope || (!control.native && control.currency !== audit.baseCurrency) || value === null)
      return result;
    const group = partitions.get(scopeKey(control.native ? control.currency : '', control.symbol)) ?? [];
    const identifiers = (['conid', 'isin', 'exchange'] as const).filter((key) => control[key]);
    const candidates = group.filter((p) => isMember(control.scope, p.scope));
    if (identifiers.length && candidates.some((p) => identifiers.some((key) => !p.identity?.[key]))) {
      return { ...result, status: 'AMBIGUOUS' };
    }
    const relevant = group.filter((p) => identifiers.every((key) => p.identity?.[key] === control[key]));
    const members = relevant.filter((p) => isMember(control.scope, p.scope));
    result.detailLines = members.map((p) => p.line).filter(Boolean);
    const overlapping = (scope: BrokerClassScope) => declaredScopes.has(peerKey(control, scope));
    // Equities is not evidence that all ETFs are equity products. Compare that label only
    // with an explicit equity classification; never manufacture subclasses from a ticker.
    if (
      (control.scope === 'equity' && (overlapping('stock') || overlapping('etf'))) ||
      (control.scope === 'equity' &&
        !members.length &&
        relevant.some((p) => ['stock', 'etf'].includes(p.scope))) ||
      (control.scope === 'stock' && relevant.some((p) => p.scope === 'etf') && !overlapping('etf')) ||
      (control.scope !== 'positions' &&
        control.scope !== 'net_assets' &&
        control.scope !== 'cash' &&
        relevant.some((p) => p.scope === 'unknown'))
    ) {
      return { ...result, status: 'AMBIGUOUS' };
    }
    const terms = members.map(({ line }) => detailByLine.get(line));
    if (terms.some((d) => !d) || (control.section.toLowerCase() === 'open positions' && !members.length))
      return result;
    const declared = sourceMoneyTerm(control.raw, control.currency);
    if (!declared) return result;
    if (control.scope === 'net_assets' && audit.adjustments.some((a) => a.value !== 0)) return result;
    const sideTerms = terms.filter(
      (d): d is BrokerClassDetail =>
        !!d &&
        (control.side === 'net' ||
          (control.side === 'long'
            ? d.native.amount.coefficient > BigInt(0)
            : d.native.amount.coefficient < BigInt(0))),
    );
    const actual = sumMoney(sideTerms.map((d) => (control.native ? d.native : d.converted)));
    result.detailLines = sideTerms.map((d) => d.line).filter(Boolean);
    const cmp = compareMoney(actual, declared, control.currency);
    if (!cmp.available) return result;
    const status = cmp.match ? 'MATCH' : 'DIFFERENCE';
    // A total for all securities checks capital but does not establish a class breakdown.
    if (control.kind === 'independent' && control.side === 'net') {
      for (const { line } of members) covered.add(line);
    }
    return {
      ...result,
      status,
      actual: asNumber(actual.amount),
      difference: cmp.difference,
      tolerance: cmp.tolerance,
    };
  });
  const uncoveredLines = classRows
    .filter(({ line }) => {
      const d = detailByLine.get(line);
      return !covered.has(line) && (!d || d.native.amount.coefficient !== BigInt(0));
    })
    .map((p) => p.line);
  const hasDifference = checks.some((c) => c.status === 'DIFFERENCE');
  const hasIssue = checks.some((c) => !['MATCH', 'DUPLICATE', 'DIFFERENCE'].includes(c.status));
  const status = hasDifference
    ? 'DIFFERENCE'
    : hasIssue || (audit.nav !== null && (!checks.length || uncoveredLines.length))
      ? 'INSUFFICIENT'
      : checks.length
        ? 'CHECKED'
        : 'UNAVAILABLE';
  return { checks, status, uncoveredLines };
}
