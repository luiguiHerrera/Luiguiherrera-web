import {
  emptyOperation,
  emptyPosition,
  readAmount,
  type OperationInput,
  type PositionInput,
} from './ledger.ts';
import {
  brokerClass,
  createAudit,
  type BrokerClassControl,
  unresolved,
  type AuditReason,
  type AuditRow,
  type AuditScope,
  type AuditStatus,
  type InstrumentIdentity,
} from './broker-types.ts';
import {
  recordedDate,
  suggestMapping,
  validCurrency,
  inspectPosition,
  disambiguate,
  importedNumber,
  mapFinancialRow,
  recordFx,
} from './intake.ts';

import { add, compareDecimals, multiply, positive, readDecimal, zero } from './ledger-money.ts';

// A redundant economic record requires correspondence to its components. A
// close independent mark is not proof that the same movement was counted twice.
function duplicatedSum(targetText: string, parts: readonly string[], requireSameSign = false) {
  const target = readDecimal(targetText);
  if (!target || !parts.length) return false;
  let total = zero;
  for (const text of parts) {
    const part = readDecimal(text);
    if (!part || (requireSameSign && compareDecimals(part, zero) !== compareDecimals(target, zero)))
      return false;
    total = add(total, part);
  }
  return compareDecimals(target, total) === 0;
}

const num = (s: string) => readAmount(importedNumber(s, 'dot', true));
type RecordRow = { line: number; section: string; header: string[]; cells: string[]; type: string };
const field = (r: RecordRow, ...names: string[]) => {
  const i = r.header.findIndex((h) => names.some((n) => h.toLowerCase() === n.toLowerCase()));
  return r.cells[i] ?? '';
};
const marker = (r: RecordRow) => field(r, 'DataDiscriminator', 'LevelOfDetail').toLowerCase();
const performanceSections = new Set([
  'mtm performance summary',
  'mark-to-market performance summary',
  'realized & unrealized performance summary',
  'change in nav',
  'cash report',
]);
const eventSections = new Set([
  'dividends',
  'payment in lieu of dividends',
  'withholding tax',
  'interest',
  'broker interest paid and received',
  'corporate actions',
  'transfers',
  'incoming/outgoing trade transfers',
  'other fees',
  'other income',
  'transaction fees',
  'cash transactions',
  'deposits/withdrawals of securities',
  'grant activity',
]);
const eventKinds: Record<string, OperationInput['kind']> = {
  dividends: 'income',
  'payment in lieu of dividends': 'income',
  'withholding tax': 'tax',
  interest: 'interest',
  'broker interest paid and received': 'interest',
  'other fees': 'fee',
  'other income': 'income',
};
const balanceSections = new Set(['interest accruals', 'change in dividend accruals', 'dividend accruals']);
const metadataSections = new Set([
  'statement',
  'account information',
  'financial instrument information',
  'codes',
  'notes/legal notes',
  'notes',
  'legal notes',
]);
const summaryCashLabels = new Set([
  'starting cash',
  'ending settled cash',
  'starting settled cash',
  'commissions',
  'deposits',
  'withdrawals',
  'deposits & withdrawals',
  'dividends',
  'withholding tax',
  'other fees',
  'transaction fees',
  'broker interest paid and received',
  'cash fx translation gain/loss',
  'net trades (sales)',
  'net trades (purchases)',
  'payment in lieu of dividends',
  'cash settling mtm',
  'account transfers',
  'advisor fees',
  'commission credits',
  'other income',
]);
function indexRecords(data: string[][]) {
  const headers = new Map<string, string[]>(),
    records: RecordRow[] = [];
  data.forEach(([section, type, ...cells], i) => {
    if (type === 'Header') headers.set(section, cells);
    else records.push({ line: i + 1, section, type, header: headers.get(section) ?? [], cells });
  });
  return records;
}
function mapped(r: RecordRow, mode: 'positions' | 'operations') {
  return mapFinancialRow(r.cells, suggestMapping(r.header), mode, 'dot', true, r.line);
}
function positionKey(p: PositionInput) {
  return [p.asset, p.currency, p.identity?.conid || p.identity?.isin || '', p.identity?.exchange || ''].join(
    '|',
  );
}
function groupBy<T>(items: readonly T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k) ?? [];
    group.push(item);
    groups.set(k, group);
  }
  return groups;
}
const tradeKey = (o: OperationInput) => [o.asset, o.currency, o.kind, o.date].join('|');
function sameEconomics(order: OperationInput, trades: OperationInput[]) {
  // Compare amounts and fees as well as signed side/asset. Matching quantity alone is insufficient.
  if (
    !trades.length ||
    trades.some(
      (t) =>
        t.kind !== order.kind ||
        t.asset !== order.asset ||
        t.currency !== order.currency ||
        t.feeCurrency !== order.feeCurrency ||
        t.date !== order.date,
    )
  )
    return false;
  return (['quantity', 'amount', 'fee'] as const).every((k) =>
    duplicatedSum(
      order[k],
      trades.map((t) => t[k]),
    ),
  );
}

export function interpretActivity(data: string[][]) {
  const audit = createAudit('IBKR_ACTIVITY'),
    records = indexRecords(data);
  const positions: PositionInput[] = [],
    operations: OperationInput[] = [];
  const metadata = (section: string, key: string) =>
    records
      .filter((r) => r.section === section && r.type === 'Data' && r.cells[0] === key)
      .map((r) => r.cells[1] ?? '')
      .filter(Boolean);
  const accounts = new Set(metadata('Account Information', 'Account'));
  const models = new Set<string>();
  const periods = [...new Set(metadata('Statement', 'Period'))],
    bases = [...new Set(metadata('Account Information', 'Base Currency'))];
  for (const r of records) {
    const a = field(r, 'Account ID', 'AccountId', 'ClientAccountId');
    if (a) accounts.add(a);
    const m = field(r, 'Model', 'Model Portfolio');
    if (m) models.add(m);
  }
  audit.unsupportedAccount =
    accounts.size > 1 ||
    models.size > 1 ||
    periods.length > 1 ||
    bases.length > 1 ||
    [...accounts].some((a) => /[;,]|\b(all|consolidated|multiple)\b/i.test(a));
  audit.asOf = periods.length === 1 ? recordedDate(periods[0].split(/\s+-\s+/).at(-1) ?? '') : '';
  audit.baseCurrency = bases.length === 1 && validCurrency(bases[0]) ? bases[0] : '';
  function mark(
    r: RecordRow,
    scope: AuditScope,
    status: AuditStatus,
    reason: AuditReason,
    p?: PositionInput,
    repairable = false,
  ) {
    const row: AuditRow = {
      line: r.line,
      section: r.section,
      scope,
      status,
      reason,
      raw: r.cells,
      repairable,
    };
    if (p) {
      row.asset = p.asset;
      row.providerClass = p.identity?.assetClass;
      row.currency = p.currency;
      row.original = { date: p.date, quantity: p.quantity, price: p.price, marketValue: p.marketValue };
    }
    audit.rows.push(row);
    return row;
  }
  const ordinary = records.filter((r) => r.type === 'Data');
  const sums = ordinary
    .filter(
      (r) => r.section === 'Open Positions' && ['summary', ''].includes(marker(r)) && field(r, 'Symbol'),
    )
    .map((r) => mapped(r, 'positions').position);
  const fills = ordinary
    .filter((r) => r.section === 'Trades' && ['execution', 'trade', 'fill'].includes(marker(r)))
    .map((r) => mapped(r, 'operations').operation);
  const orders = ordinary
    .filter((r) => r.section === 'Trades' && marker(r) === 'order')
    .map((r) => mapped(r, 'operations').operation);
  const infos = ordinary
    .filter((r) => r.section === 'Financial Instrument Information')
    .map((r) => mapped(r, 'positions').position.identity!);
  const bySymbol = groupBy(infos, (i) => i.ticker),
    seenIdentities = new Set<string>(),
    byPosition = groupBy(sums, positionKey);
  const fillIds = groupBy(fills, (f) => f.raw?.orderId ?? ''),
    orderIds = groupBy(orders, (o) => o.raw?.orderId ?? '');
  const fillGroups = groupBy(fills, tradeKey),
    orderGroups = groupBy(orders, tradeKey);
  const seenUnidentifiedTrades = new Set<string>();
  const seenExec = new Map<string, string>(),
    seenCash = new Set<string>(),
    seenAdjustments = new Set<string>();
  const identityIssues = new Set<number>(),
    balanceRows: RecordRow[] = [],
    settledRows: RecordRow[] = [];
  const navRows: RecordRow[] = [],
    lotRows: { r: RecordRow; p: PositionInput }[] = [],
    baseCash: RecordRow[] = [];
  const firstControls = new Map<string, { control: BrokerClassControl; signature: string; row: AuditRow }>();
  const controlRegister = new Map<number, AuditRow>();
  function markControl(r: RecordRow, scope: AuditScope, status: AuditStatus, reason: AuditReason) {
    const existing = controlRegister.get(r.line);
    if (existing) {
      if (scope === 'snapshot') Object.assign(existing, { scope, status, reason });
      return existing;
    }
    const row = mark(r, scope, status, reason);
    controlRegister.set(r.line, row);
    return row;
  }
  function recordControl(
    r: RecordRow,
    label: string,
    raw: string,
    currency: string,
    native = false,
    symbol = '',
    side: BrokerClassControl['side'] = 'net',
    sourceField = '',
  ) {
    const scope =
      r.section.toLowerCase() === 'cash report'
        ? 'cash'
        : r.section.toLowerCase() === 'open positions' && !label
          ? 'positions'
          : r.section.toLowerCase() === 'net asset value' && label.toLowerCase() === 'total'
            ? 'net_assets'
            : brokerClass(label);
    const conid = field(r, 'Conid', 'Con ID').trim(),
      isin = field(r, 'ISIN').trim().toUpperCase(),
      exchange = field(r, 'Listing Exch', 'Listing Exchange', 'Exchange').trim().toUpperCase();
    const control: BrokerClassControl = {
      line: r.line,
      section: r.section,
      label,
      scope,
      side,
      field:
        sourceField ||
        r.header.find((h) =>
          ['value', 'market value', 'position value', 'total'].includes(h.toLowerCase()),
        ) ||
        '',
      conid,
      isin,
      exchange,
      currency,
      native,
      symbol,
      raw,
      value: num(raw),
      kind:
        scope === 'unknown'
          ? 'unclassified'
          : symbol || conid || isin || exchange
            ? 'restricted'
            : ['positions', 'stocks_etfs', 'net_assets'].includes(scope)
              ? 'aggregate'
              : 'independent',
    };
    audit.controls.push(control);
    // Equal amounts alone cannot identify a duplicate. Compare the full header and
    // original record; different spellings or scopes require independent resolution.
    const key = JSON.stringify([
      r.section,
      scope === 'unknown' ? label : scope,
      currency,
      native,
      side,
      symbol,
      conid,
      isin,
      exchange,
    ]);
    const signature = JSON.stringify([r.type, r.header, r.cells]);
    const first = firstControls.get(key);
    if (
      first &&
      first.control.line !== r.line &&
      first.control.raw === raw &&
      first.signature === signature &&
      !first.control.conflict
    ) {
      control.duplicateOf = first.control.line;
      markControl(r, 'context', 'DUPLICATE', 'repeated');
      return;
    }
    if (first) {
      first.control.conflict = control.conflict = true;
      Object.assign(first.row, { scope: 'snapshot', status: 'PENDING', reason: 'ambiguous' });
      markControl(r, 'snapshot', 'PENDING', 'ambiguous');
      return;
    }
    const unsupported = scope === 'unknown' || (!native && currency !== audit.baseCurrency);
    const pending = unsupported || control.value === null;
    const row = markControl(
      r,
      pending ? 'snapshot' : 'context',
      pending ? 'PENDING' : 'AGGREGATE',
      unsupported ? 'unknown' : control.value === null ? 'invalid' : 'classTotal',
    );
    firstControls.set(key, { control, signature, row });
  }
  function positionSubtotal(r: RecordRow) {
    const cc = field(r, 'Currency').trim().toUpperCase();
    const native = !!cc && cc !== 'BASE CURRENCY SUMMARY' && cc !== 'BASE CURRENCY';
    recordControl(
      r,
      field(r, 'Asset Category', 'Asset Class'),
      field(r, 'Value', 'Market Value', 'Position Value'),
      native ? cc : audit.baseCurrency,
      native,
      field(r, 'Symbol').trim().toUpperCase(),
    );
  }
  function enrich(p: PositionInput | OperationInput) {
    if (!p.identity) return;
    const ident = p.identity;
    const named = bySymbol.get(ident.ticker) ?? [];
    const comparable = ['currency', 'exchange', 'conid', 'isin', 'multiplier', 'providerId'] as const;
    const candidates = named.filter(
      (i) =>
        comparable.every((k) => !i[k] || !ident[k] || i[k] === ident[k]) &&
        (!i.assetClass ||
          !ident.assetClass ||
          i.assetClass === ident.assetClass ||
          (brokerClass(i.assetClass) !== 'unknown' &&
            brokerClass(i.assetClass) === brokerClass(ident.assetClass))),
    );
    if (named.length && !candidates.length && p.sourceLine) identityIssues.add(p.sourceLine);
    const unique = [...new Map(candidates.map((i) => [JSON.stringify(i), i])).values()];
    if (unique.length > 1 && p.sourceLine) identityIssues.add(p.sourceLine);
    if (unique.length === 1) {
      for (const k of Object.keys(ident) as (keyof InstrumentIdentity)[])
        if (!ident[k]) ident[k] = unique[0][k];
    }
    const key = JSON.stringify(ident);
    if (!seenIdentities.has(key)) {
      seenIdentities.add(key);
      audit.identities.push(ident);
    }
  }
  for (const r of records) {
    const sec = r.section.toLowerCase(),
      m = marker(r);
    const label = (
      field(r, 'Currency Summary', 'Asset Class', 'Field Name') ||
      r.cells[0] ||
      ''
    ).toLowerCase();
    const scope: AuditScope =
      sec === 'trades' || eventSections.has(sec) || sec === 'deposits & withdrawals' ? 'ledger' : 'snapshot';
    if (!r.header.length) {
      mark(r, scope, 'PENDING', 'layout');
      continue;
    }
    if (r.cells.slice(r.header.length).some(Boolean)) {
      mark(r, scope, 'PENDING', 'layout');
      continue;
    }
    if (
      (sec === 'open positions' || sec === 'net asset value') &&
      r.header.filter((h) => ['asset class', 'asset category'].includes(h.toLowerCase())).length > 1
    ) {
      mark(r, 'snapshot', 'PENDING', 'layout');
      continue;
    }
    if (r.type !== 'Data') {
      if (['total', 'subtotal'].includes(r.type.toLowerCase()) && sec === 'open positions')
        positionSubtotal(r);
      else mark(r, scope, 'PENDING', 'unknown');
      continue;
    }
    if (metadataSections.has(sec)) {
      if (
        audit.unsupportedAccount &&
        (label === 'account' || label === 'period' || label === 'base currency')
      )
        mark(r, 'snapshot', 'ERROR', 'account');
      else mark(r, 'context', 'INTERPRETED', 'reference');
      continue;
    }
    if (sec === 'open positions') {
      const p = mapped(r, 'positions').position;
      p.date = p.date || audit.asOf;
      if (['lot', 'closedlot', 'openlot'].includes(m)) {
        lotRows.push({ r, p });
        continue;
      }
      if (['total', 'subtotal'].includes(m)) {
        positionSubtotal(r);
        continue;
      }
      if (m && m !== 'summary') {
        mark(r, 'snapshot', 'PENDING', 'unknown', p);
        continue;
      }
      const status = inspectPosition(p);
      const entry = mark(r, 'snapshot', status.status, status.reason, p, status.repairable);
      enrich(p);
      entry.providerClass = p.identity?.assetClass;
      positions.push(p);
      if (p.raw?.fx && p.date === audit.asOf && p.currency !== audit.baseCurrency)
        recordFx(audit, p.currency, importedNumber(p.raw.fx, 'dot', true), r.line);
      continue;
    }
    if (sec === 'cash report') {
      if (label !== 'ending cash') {
        if (label === 'ending settled cash') {
          settledRows.push(r);
          continue;
        }
        if (summaryCashLabels.has(label)) mark(r, 'context', 'AGGREGATE', 'summary');
        else mark(r, 'snapshot', 'PENDING', 'unknown');
        continue;
      }
      const currency = field(r, 'Currency').toUpperCase(),
        raw = field(r, 'Total');
      if (currency === 'BASE CURRENCY SUMMARY') {
        baseCash.push(r);
        continue;
      }
      const value = importedNumber(raw, 'dot', true),
        v = readAmount(value);
      const p: PositionInput = {
        ...emptyPosition,
        asset: 'CASH.' + currency,
        currency,
        date: audit.asOf,
        marketValue: value,
        quantity: v === null ? '' : value,
        price: '1',
        sourceLine: r.line,
        raw: { asset: 'CASH.' + currency, currency, value: raw },
        identity: {
          provider: 'IBKR',
          providerId: currency,
          ticker: 'CASH.' + currency,
          currency,
          assetClass: 'CASH',
          conid: '',
          isin: '',
          exchange: '',
          multiplier: '1',
        },
      };
      if (seenCash.has(currency)) {
        mark(r, 'snapshot', 'ERROR', 'ambiguous', p);
        continue;
      }
      seenCash.add(currency);
      const status = inspectPosition(p);
      mark(r, 'snapshot', status.status, status.reason, p, status.repairable);
      positions.push(p);
      enrich(p);
      continue;
    }
    if (sec === 'net asset value') {
      if (r.header[0] === 'Time Weighted Rate of Return') {
        mark(r, 'context', 'INTERPRETED', 'reference');
        continue;
      }
      const valueColumns = r.header.flatMap((heading, i) =>
        ['current total', 'ending total', 'ending nav', 'ending value'].includes(heading.toLowerCase())
          ? [i]
          : [],
      );
      if (valueColumns.length !== 1) {
        mark(r, 'snapshot', 'PENDING', 'layout');
        continue;
      }
      const index = valueColumns[0];
      const raw = r.cells[index] ?? '',
        v = num(raw);
      const classLabel = field(r, 'Asset Class');
      const navLabel = classLabel.toLowerCase();
      const dateColumn = r.header.findIndex((h) =>
        ['date', 'report date', 'reportdate', 'as of date'].includes(h.toLowerCase()),
      );
      if (dateColumn >= 0 && recordedDate(r.cells[dateColumn] ?? '') !== audit.asOf) {
        mark(r, 'snapshot', 'PENDING', 'account');
        continue;
      }
      const denomination = field(r, 'Currency', 'Currency Code').trim().toUpperCase() || audit.baseCurrency;
      const adjustment =
        /^(?:(?:interest|dividend) accruals?|accrued (?:interest|dividends?)|(?:other )?(?:assets?|liabilit(?:y|ies)|receivables?|payables?))$/.test(
          navLabel,
        );
      const sides = r.header.flatMap((heading, i) => {
        const side = /^(?:current |ending )?(long|short)$/.exec(heading.toLowerCase())?.[1];
        return side === 'long' || side === 'short' ? [{ side, heading, raw: r.cells[i] ?? '' } as const] : [];
      });
      if (new Set(sides.map((f) => f.side)).size !== sides.length) {
        mark(r, 'snapshot', 'PENDING', 'layout');
        continue;
      }
      if (classLabel && navLabel !== 'total' && !adjustment) {
        recordControl(r, classLabel, raw, denomination, false, '', 'net', r.header[index]);
        for (const f of sides)
          recordControl(r, classLabel, f.raw, denomination, false, '', f.side, f.heading);
        continue;
      }
      if (v === null || denomination !== audit.baseCurrency || !classLabel) {
        mark(r, 'snapshot', 'ERROR', 'invalid');
        continue;
      }
      if (navLabel === 'total') {
        navRows.push(r);
        audit.navRaw = raw;
        audit.nav = v;
        markControl(r, 'context', 'INTERPRETED', 'net');
        for (const f of sides)
          recordControl(r, classLabel, f.raw, denomination, false, '', f.side, f.heading);
        continue;
      }
      // These totals are reported NAV components. They remain explicitly outside investable weights.
      if (adjustment) {
        if (seenAdjustments.has(navLabel)) {
          mark(r, 'snapshot', 'ERROR', 'ambiguous');
          continue;
        }
        seenAdjustments.add(navLabel);
        if (/liabilit|payable/.test(navLabel) && v > 0) {
          mark(r, 'snapshot', 'PENDING', 'unknown');
          continue;
        }
        audit.adjustments.push({
          line: r.line,
          category: v < 0 ? 'liability' : 'other',
          value: v,
          raw,
          label: classLabel,
        });
        if (v === 0 && sides.some((f) => num(f.raw) !== 0)) mark(r, 'snapshot', 'PENDING', 'ambiguous');
        else mark(r, 'context', 'INTERPRETED', 'accrual');
        continue;
      }
      mark(
        r,
        'snapshot',
        v === 0 ? 'AGGREGATE' : 'UNSUPPORTED_INSTRUMENT',
        v === 0 ? 'summary' : 'instrument',
      );
      continue;
    }
    if (sec === 'base currency exchange rate' || sec === 'base currency exchange rates') {
      const cc = field(r, 'Currency').toUpperCase(),
        rate = field(r, 'Exchange Rate', 'Rate');
      const dateIndex = r.header.findIndex((h) =>
        ['date', 'date/time', 'report date', 'reportdate', 'as of date'].includes(h.toLowerCase()),
      );
      if (dateIndex >= 0 && (!audit.asOf || recordedDate(r.cells[dateIndex] ?? '') !== audit.asOf)) {
        mark(r, 'snapshot', 'PENDING', 'invalidFx');
        continue;
      }
      mark(r, 'context', 'INTERPRETED', 'fx');
      recordFx(audit, cc, importedNumber(rate, 'dot', true), r.line);
      continue;
    }
    if (sec === 'trades') {
      const { operation: op } = mapped(r, 'operations');
      const id = op.raw?.executionId;
      if (['total', 'subtotal'].includes(m)) {
        mark(r, 'ledger', 'PENDING', 'aggregateOnly');
        continue;
      }
      if (m && !['order', 'execution', 'trade', 'fill'].includes(m)) {
        mark(r, 'ledger', 'UNSUPPORTED_MOVEMENT', 'unknown');
        continue;
      }
      if (m === 'order') {
        const oid = op.raw?.orderId;
        const matching = (oid ? fillIds.get(oid) : fillGroups.get(tradeKey(op))) ?? [];
        if (matching.length) {
          const sameOrders = (oid ? orderIds.get(oid) : orderGroups.get(tradeKey(op))) ?? [];
          const confirmed = sameOrders.length === 1 && sameEconomics(op, matching);
          mark(r, 'ledger', confirmed ? 'AGGREGATE' : 'PENDING', confirmed ? 'order' : 'ambiguousOrder');
          continue;
        }
      }
      if (!id) {
        const fingerprint = JSON.stringify([r.header, r.cells]);
        if (seenUnidentifiedTrades.has(fingerprint)) {
          mark(r, 'ledger', 'PENDING', 'ambiguous');
          continue;
        }
        seenUnidentifiedTrades.add(fingerprint);
      }
      if (id && seenExec.has(id)) {
        const same = seenExec.get(id) === JSON.stringify(r.cells);
        mark(r, 'ledger', same ? 'DUPLICATE' : 'ERROR', same ? 'repeated' : 'ambiguous');
        continue;
      }
      if (id) seenExec.set(id, JSON.stringify(r.cells));
      enrich(op);
      operations.push(op);
      const valid =
        !!op.date &&
        !!op.kind &&
        !op.unsupported &&
        validCurrency(op.currency) &&
        readAmount(op.fee) !== null &&
        (op.raw?.amount == null ||
          !r.header.includes('Proceeds') ||
          num(op.raw.amount) === null ||
          (op.kind === 'buy' ? num(op.raw.amount)! <= 0 : num(op.raw.amount)! >= 0));
      mark(r, 'ledger', valid ? 'INTERPRETED' : 'PENDING', valid ? 'trade' : 'invalid');
      continue;
    }
    if (sec === 'deposits & withdrawals' || Object.hasOwn(eventKinds, sec)) {
      const map = suggestMapping(r.header),
        raw = r.cells[map.amount ?? -1] ?? '',
        v = num(raw),
        cc = field(r, 'Currency').toUpperCase();
      const date = recordedDate(r.cells[map.date ?? -1] ?? '');
      if (['total', 'subtotal', 'base currency summary'].includes(label)) {
        const candidate = ordinary.filter(
          (other) =>
            other.section === r.section &&
            other.line !== r.line &&
            validCurrency(field(other, 'Currency').toUpperCase()) &&
            (cc === field(other, 'Currency').toUpperCase() ||
              (!validCurrency(cc) && field(other, 'Currency').toUpperCase() === audit.baseCurrency)) &&
            recordedDate(other.cells[suggestMapping(other.header).date ?? -1] ?? ''),
        );
        const amounts = candidate.map((other) =>
          importedNumber(other.cells[suggestMapping(other.header).amount ?? -1] ?? '', 'dot', true),
        );
        const covered = duplicatedSum(importedNumber(raw, 'dot', true), amounts);
        mark(
          r,
          covered ? 'context' : 'ledger',
          covered ? 'AGGREGATE' : 'PENDING',
          covered ? 'summary' : 'aggregateOnly',
        );
        continue;
      }
      if (v === null || !date || !validCurrency(cc)) {
        mark(r, 'ledger', 'UNSUPPORTED_MOVEMENT', 'invalid');
        continue;
      }
      if (v === 0) {
        mark(r, 'ledger', 'INTERPRETED', 'flow');
        continue;
      }
      const kind =
        sec === 'deposits & withdrawals'
          ? v < 0
            ? 'withdraw'
            : 'deposit'
          : sec === 'withholding tax'
            ? v < 0
              ? 'tax'
              : 'rebate'
            : sec === 'other fees'
              ? v < 0
                ? 'fee'
                : 'rebate'
              : v < 0
                ? 'expense'
                : eventKinds[sec];
      operations.push({
        ...emptyOperation,
        sourceLine: r.line,
        date,
        currency: cc,
        kind,
        amount: importedNumber(raw, 'dot', true).replace(/^[+-]/, ''),
        fee: '0',
        raw: {
          section: r.section,
          amount: raw,
          date: r.cells[map.date ?? -1] ?? '',
          description: field(r, 'Description'),
        },
      });
      mark(r, 'ledger', 'INTERPRETED', 'flow');
      continue;
    }
    if (eventSections.has(sec)) {
      mark(r, 'ledger', 'UNSUPPORTED_MOVEMENT', 'movement');
      continue;
    }
    if (balanceSections.has(sec)) {
      balanceRows.push(r);
      continue;
    }
    if (performanceSections.has(sec)) {
      mark(r, 'context', 'AGGREGATE', 'summary');
      continue;
    }
    mark(r, 'snapshot', 'PENDING', 'unknown');
  }
  for (const r of settledRows) {
    const currency = field(r, 'Currency').toUpperCase();
    const backed = validCurrency(currency)
      ? seenCash.has(currency)
      : currency === 'BASE CURRENCY SUMMARY' && baseCash.length > 0;
    mark(
      r,
      backed ? 'context' : 'snapshot',
      backed ? 'AGGREGATE' : 'PENDING',
      backed ? 'summary' : 'aggregateOnly',
    );
  }
  for (const r of balanceRows) {
    const term = r.section.toLowerCase().includes('dividend') ? 'dividend' : 'interest';
    const label = field(r, 'Field Name', 'Currency Summary', 'Description') || r.cells[0] || '';
    const end =
      field(r, 'Ending Accrual Balance', 'Ending Dividend Accruals in Base Currency') ||
      (/ending.*accru/i.test(label) ? field(r, 'Amount', 'Total', 'Field Value') : '');
    const amount = readDecimal(importedNumber(end, 'dot', true));
    const cc = field(r, 'Currency').toUpperCase();
    const rate = readDecimal(
      cc === audit.baseCurrency || cc === 'BASE CURRENCY SUMMARY' || /in base currency/i.test(label)
        ? '1'
        : (audit.fx[cc] ?? ''),
    );
    const components = audit.adjustments.filter((x) => x.label.toLowerCase().includes(term));
    const target =
      components.length === 1 ? readDecimal(importedNumber(components[0].raw, 'dot', true)) : null;
    const supported = !!(
      amount &&
      positive(rate) &&
      target &&
      compareDecimals(multiply(amount, rate), target) === 0
    );
    mark(
      r,
      supported ? 'context' : 'snapshot',
      supported ? 'AGGREGATE' : 'PENDING',
      supported ? 'summary' : 'aggregateOnly',
    );
  }
  const lotsByContract = new Map<string, typeof lotRows>();
  for (const lot of lotRows) {
    const key = positionKey(lot.p);
    const ls = lotsByContract.get(key) ?? [];
    ls.push(lot);
    lotsByContract.set(key, ls);
  }
  for (const [key, lots] of lotsByContract) {
    const summary = byPosition.get(key) ?? [];
    const target = summary.length === 1 ? summary[0] : null;
    const lotValues = lots.map((x) => x.p.marketValue);
    const covered =
      target &&
      duplicatedSum(
        target.quantity,
        lots.map((x) => x.p.quantity),
        true,
      ) &&
      (!lotValues.some(Boolean) || duplicatedSum(target.marketValue, lotValues));
    for (const { r, p } of lots)
      mark(r, 'snapshot', covered ? 'AGGREGATE' : 'PENDING', covered ? 'detail' : 'aggregateOnly', p);
  }
  for (const r of baseCash) {
    const raw = field(r, 'Total');
    if (!seenCash.size) {
      mark(r, 'snapshot', 'PENDING', 'aggregateOnly');
      continue;
    }
    // NAV often includes a cash control too. Each independent aggregate is compared separately.
    recordControl(r, field(r, 'Currency Summary') || 'Ending Cash', raw, audit.baseCurrency);
  }
  if (navRows.length > 1) {
    audit.nav = null;
    audit.navRaw = '';
    for (const r of audit.rows.filter((x) => x.reason === 'net'))
      Object.assign(r, { scope: 'snapshot', status: 'ERROR', reason: 'ambiguous' });
  }
  for (const row of audit.rows)
    if (identityIssues.has(row.line))
      Object.assign(row, { status: 'PENDING', reason: 'ambiguous', repairable: false });
  disambiguate(positions, audit);
  audit.rows.sort((a, b) => a.line - b.line);
  audit.ledgerIncomplete =
    audit.unsupportedAccount || audit.rows.some((r) => r.scope === 'ledger' && unresolved(r));
  const cashDeclared =
    seenCash.size > 0 &&
    !audit.rows.some((r) => r.section === 'Cash Report' && r.scope === 'snapshot' && unresolved(r));
  return {
    kind: 'ibkr' as const,
    positions,
    operations,
    audit,
    asOf: audit.asOf,
    baseCurrency: audit.baseCurrency,
    cashDeclared,
    ledgerIncomplete: audit.ledgerIncomplete,
  };
}
