import { isIsoDate } from './engine.ts';
import { sameDecimalText } from './ledger-money.ts';

import {
  validCashPosition,
  readAmount as number,
  type OperationKind,
  type OperationInput,
  type PositionInput,
} from './ledger.ts';
import {
  createAudit,
  unresolved,
  type AuditRow,
  type BrokerAudit,
  type InstrumentIdentity,
} from './broker-types.ts';
import { ASSET_ID, MAX_ASSET_ID } from './holdings-input.ts';
import { interpretActivity } from './ibkr-activity.ts';
export type EntryMode = 'weights' | 'broker' | 'manual';
export * from './broker-types.ts';
export { reconcileBroker } from './broker-reconciliation.ts';
export * from './ledger.ts';

export function readBrokerCsv(text: string) {
  if (new TextEncoder().encode(text).length > 4 * 1024 * 1024) throw new Error('size');
  const input = text.replace(/^\uFEFF/, '');
  const first = (input.split(/\r?\n/).find((line) => line.trim()) ?? '').replace(/"(?:[^"]|"")*"/g, '');
  const separator = [',', ';', '\t'].reduce((best, candidate) =>
    first.split(candidate).length > first.split(best).length ? candidate : best,
  );
  const rows: string[][] = [];
  let row: string[] = [],
    cell = '',
    quoted = false,
    closed = false;
  function addCell() {
    row.push(cell.trim());
    cell = '';
    closed = false;
  }
  function addRow() {
    addCell();
    if (row.some(Boolean)) rows.push(row);
    if (rows.length > 10_000) throw new Error('size');
    row = [];
  }
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else cell += char;
    } else if (char === separator) addCell();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i++;
      addRow();
    } else if (char === '"' && !cell && !closed) quoted = true;
    else {
      if (char === '"' || (closed && char.trim())) throw new Error('csv');
      cell += char;
    }
  }
  if (quoted) throw new Error('csv');
  if (row.length || cell || closed) addRow();
  if (rows.length < 2) throw new Error('csv');
  return rows;
}
const aliases = {
  asset: ['symbol', 'ticker', 'asset', 'activo', 'instrument'],
  quantity: ['quantity', 'qty', 'position', 'shares', 'cantidad'],
  valuation: ['close price', 'mark price', 'market price', 'markprice', 'precio de mercado'],
  value: ['position value', 'market value', 'value', 'positionvalue', 'marketvalue', 'valor de mercado'],
  currency: ['currency', 'currency primary', 'currencyprimary', 'moneda'],
  date: [
    'report date',
    'reportdate',
    'as of date',
    'as of',
    'date/time',
    'trade date',
    'tradedate',
    'datetime',
    'date',
    'fecha',
  ],
  kind: ['buy/sell', 'buysell', 'side', 'action', 'type', 'operation', 'operación'],
  amount: ['proceeds', 'trade money', 'trademoney', 'gross amount', 'amount', 'monto', 'importe'],
  tradePrice: ['t. price', 'trade price', 'tradeprice', 'unit price', 'price', 'precio'],
  fee: ['comm/fee', 'comm/tax', 'commission', 'ibcommission', 'total commission', 'fee', 'comisión'],
  feeCurrency: ['ibcommissioncurrency', 'commission currency', 'fee currency'],
  category: ['asset category', 'assetcategory', 'asset class', 'assetclass'],
  multiplier: ['mult', 'multiplier'],
  conid: ['conid', 'con id', 'contract id'],
  isin: ['isin'],
  exchange: ['listingexchange', 'listing exch', 'listing exchange', 'exchange', 'mercado'],
  providerId: ['securityid', 'security id', 'provider id'],
  identifierType: ['securityidtype', 'security id type'],
  account: ['clientaccountid', 'accountid', 'account id', 'client account id', 'account', 'cuenta'],
  executionId: ['ibexecid', 'execution id', 'execid', 'executionid', 'tradeid', 'trade id'],
  orderId: ['iborderid', 'orderid', 'order id', 'ib order id'],
  level: ['levelofdetail', 'level of detail', 'datadiscriminator'],
  signedFee: ['ibcommission', 'comm/fee', 'comm', 'commission'],
  combinedTaxFee: ['comm/tax'],
  time: ['tradetime', 'trade time', 'execution time', 'time', 'hora'],
  timezone: ['timezone', 'time zone', 'zona horaria'],
  settlementDate: [
    'settledatetarget',
    'settledate',
    'settle date',
    'settlement date',
    'fecha de liquidación',
  ],
  timestamp: ['datetime', 'date/time', 'trade datetime'],
  reportDate: ['reportdate', 'report date', 'as of date'],
  tradeDate: ['tradedate', 'trade date'],
  fx: ['fxratetobase', 'fx rate to base'],
  base: ['base currency', 'basecurrency'],
} as const;
export type Mapping = Partial<Record<keyof typeof aliases, number>>;
const normalized = (value: string) => value.toLowerCase().trim().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
export function suggestMapping(headers: readonly string[]): Mapping {
  const names = headers.map(normalized);
  return Object.fromEntries(
    Object.entries(aliases).flatMap(([key, candidates]) => {
      for (const candidate of candidates) {
        const index = names.indexOf(candidate);
        if (index >= 0) return [[key, index]];
      }
      return [];
    }),
  );
}

export function recordedDate(value: string): string {
  const clean = value.trim();
  const iso = /^(\d{4}-\d{2}-\d{2})(?:[ T,;].*)?$/.exec(clean)?.[1];
  const compact = /^(\d{4})(\d{2})(\d{2})(?:[ T,;].*)?$/.exec(clean);
  const date = iso ?? (compact ? compact.slice(1).join('-') : '');
  if (isIsoDate(date)) return date;
  const human = /^([A-Za-z]{3,9}) (\d{1,2}), (\d{4})$/.exec(clean);
  if (human) {
    const months = [
      'january',
      'february',
      'march',
      'april',
      'may',
      'june',
      'july',
      'august',
      'september',
      'october',
      'november',
      'december',
    ];
    const month =
      months.findIndex(
        (value) => value === human[1].toLowerCase() || value.slice(0, 3) === human[1].toLowerCase(),
      ) + 1;
    const candidate = human[3] + '-' + String(month).padStart(2, '0') + '-' + human[2].padStart(2, '0');
    if (month && isIsoDate(candidate)) return candidate;
  }
  return '';
}

function operationKind(value: string): OperationKind {
  switch (normalized(value)) {
    case 'buy':
    case 'b':
    case 'bot':
    case 'compra':
      return 'buy';
    case 'sell':
    case 's':
    case 'sld':
    case 'venta':
      return 'sell';
    case 'deposit':
    case 'contribution':
    case 'aportación':
    case 'aporte':
      return 'deposit';
    case 'withdrawal':
    case 'withdraw':
    case 'retirada':
      return 'withdraw';
    default:
      return '';
  }
}
const currencyNames = new Intl.DisplayNames(['en'], { type: 'currency', fallback: 'none' });
const symbol = (value: string) => value.trim().toUpperCase();
export function validCurrency(code: string) {
  return /^[A-Z]{3}$/.test(code) && !['XXX', 'XTS'].includes(code) && !!currencyNames.of(code);
}
/** A mapped cell is normalized only under the explicitly selected punctuation convention. */
function importedNumber(raw: string, convention: 'dot' | 'comma', grouped: boolean) {
  if (!raw) return '';
  const punctuation = convention === 'dot' ? '.' : ',';
  const grouping = convention === 'dot' ? ',' : '.';
  let token = raw.trim();
  if (token.includes(grouping)) {
    const groupedSyntax =
      convention === 'dot' ? /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/ : /^[+-]?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/;
    if (!grouped || !groupedSyntax.test(token)) return '!' + raw;
    token = token.split(grouping).join('');
  }
  const parsed = number(token.replace(punctuation, '.'));
  return parsed === null ? '!' + raw : token.replace(punctuation, '.');
}
function getIdentity(raw: Record<string, string>, broker: boolean): InstrumentIdentity {
  return {
    provider: broker ? 'IBKR' : 'USER_CSV',
    providerId: raw.providerId || raw.conid || '',
    conid: raw.conid || '',
    isin: symbol(raw.isin || (symbol(raw.identifierType || '') === 'ISIN' ? raw.providerId : '') || ''),
    ticker: symbol(raw.asset || ''),
    exchange: symbol(raw.exchange || ''),
    currency: symbol(raw.currency || ''),
    assetClass: raw.category || '',
    multiplier: raw.multiplier || '',
  };
}
function signedNegation(value: string) {
  const numeric = number(value);
  return numeric === null || numeric === 0
    ? value
    : value.startsWith('-')
      ? value.slice(1)
      : '-' + value.replace(/^\+/, '');
}
function magnitude(value: string) {
  const numeric = number(value);
  return numeric === null ? value : value.replace(/^[+-]/, '');
}
export function mapFinancialRow(
  row: readonly string[],
  mapping: Mapping,
  mode: 'positions' | 'operations',
  convention: 'dot' | 'comma',
  broker: boolean,
  sourceLine: number,
) {
  const raw: Record<string, string> = {};
  for (const [k, i] of Object.entries(mapping)) if (i !== undefined) raw[k] = row[i] ?? '';
  const get = (k: keyof Mapping) => raw[k] ?? '';
  const num = (k: keyof Mapping) => importedNumber(get(k), convention, broker);
  const identity = getIdentity(raw, broker);
  const dateField = broker
    ? (mode === 'positions' ? get('reportDate') : get('timestamp') || get('tradeDate')) || get('date')
    : get('date');
  const date = recordedDate(dateField) || dateField;
  const base = {
    asset: identity.ticker,
    currency: identity.currency,
    date,
    quantity: num('quantity'),
    raw,
    identity,
    sourceLine,
    unsupported:
      (!!get('category') &&
        !['stock', 'stocks', 'stk', 'equity', 'etf', 'etfs', 'cash'].includes(normalized(get('category')))) ||
      (!!get('multiplier') && number(num('multiplier')) !== 1),
  };
  const position: PositionInput = { ...base, price: num('valuation'), marketValue: num('value') };
  const signed = number(base.quantity);
  const kind = operationKind(get('kind')) || (broker && signed ? (signed > 0 ? 'buy' : 'sell') : '');
  const timestamp = dateField.match(
    /^(?:\d{8}|\d{4}-\d{2}-\d{2})[ T,;]+(\d{2}:?\d{2}:?\d{2}(?:\.\d+)?)(?:\s*([A-Z]+|[+-]\d{2}:?\d{2}))?$/,
  );
  let time = get('time') || timestamp?.[1] || '';
  time = time.replace(/^(\d{2})(\d{2})(\d{2})(\.\d+)?$/, '$1:$2:$3$4');
  const conflictingTradeDate =
    !!get('timestamp') &&
    !!get('tradeDate') &&
    recordedDate(get('timestamp')) !== recordedDate(get('tradeDate'));
  const operation: OperationInput = {
    ...base,
    unsupported: base.unsupported || !!get('combinedTaxFee') || conflictingTradeDate,
    kind,
    quantity: broker ? magnitude(base.quantity) : base.quantity,
    price: num('tradePrice'),
    amount: broker ? magnitude(num('amount')) : num('amount'),
    fee: broker && mapping.signedFee === mapping.fee ? signedNegation(num('fee')) : num('fee'),
    feeEffect: 'expense',
    feeCurrency: symbol(get('feeCurrency')),
    time,
    timezone: get('timezone') || timestamp?.[2] || '',
    settlementDate: recordedDate(get('settlementDate')) || get('settlementDate'),
  };
  return { position, operation, chosen: mode === 'positions' ? position : operation };
}
export function inspectPosition(p: PositionInput): Pick<AuditRow, 'status' | 'reason' | 'repairable'> {
  if (!validCashPosition(p)) return { status: 'PENDING', reason: 'invalid', repairable: true };
  if (p.unsupported || (number(p.quantity) ?? 0) < 0 || (number(p.marketValue) ?? 0) < 0)
    return { status: 'UNSUPPORTED_INSTRUMENT', reason: 'instrument' };
  const q = number(p.quantity),
    v = number(p.marketValue),
    price = number(p.price);
  if (
    !p.asset ||
    !validCurrency(p.currency) ||
    (p.quantity && q === null) ||
    (p.price && (price === null || price <= 0)) ||
    (p.marketValue && v === null) ||
    (v === null && (q === null || price === null))
  )
    return { status: 'PENDING', reason: 'invalid', repairable: true };
  return { status: 'INTERPRETED', reason: p.asset.startsWith('CASH.') ? 'cash' : 'position' };
}
function disambiguate(positions: PositionInput[], audit: BrokerAudit) {
  const groups = new Map<string, PositionInput[]>();
  for (const p of positions) {
    const group = groups.get(p.asset) ?? [];
    group.push(p);
    groups.set(p.asset, group);
  }
  const rows = new Map(audit.rows.map((r) => [r.line, r]));
  const strong = new Map<string, PositionInput[]>();
  for (const p of positions) {
    const id = p.identity;
    if (!id) continue;
    const k = id.conid
      ? 'IBKR.' + id.conid
      : id.isin && id.exchange && id.currency
        ? [id.isin, id.exchange, id.currency].join('.')
        : '';
    if (k) {
      const peers = strong.get(k) ?? [];
      peers.push(p);
      strong.set(k, peers);
    }
  }
  for (const peers of strong.values())
    if (peers.length > 1) {
      for (const p of peers) {
        const row = rows.get(p.sourceLine ?? 0);
        if (row) Object.assign(row, { status: 'PENDING', reason: 'ambiguous', repairable: false });
      }
    }
  const collisions = new Set(positions.map((p) => p.asset));
  for (const [ticker, group] of groups) {
    if (group.length === 1) continue;
    const keys = group.map(({ identity: i }) =>
      !i
        ? ''
        : i.conid
          ? 'IBKR.' + i.conid
          : i.isin
            ? i.isin + '.' + i.currency
            : i.exchange
              ? ticker + '.' + i.exchange + '.' + i.currency
              : '',
    );
    if (
      keys.some((key) => !ASSET_ID.test(key) || key.length > MAX_ASSET_ID || collisions.has(key)) ||
      new Set(keys).size !== group.length
    ) {
      for (const p of group) {
        const row = rows.get(p.sourceLine ?? 0);
        if (row) Object.assign(row, { status: 'PENDING', reason: 'ambiguous', repairable: false });
      }
    } else
      group.forEach((p, i) => {
        p.asset = keys[i];
        collisions.add(keys[i]);
        const row = rows.get(p.sourceLine ?? 0);
        if (row) row.asset = p.asset;
      });
  }
}
export function assignGenericCsv(
  rows: readonly string[][],
  mapping: Mapping,
  mode: 'positions' | 'operations',
  convention: 'dot' | 'comma',
  broker = false,
) {
  const audit = createAudit(
    broker
      ? mode === 'positions'
        ? 'IBKR_FLEX_POSITIONS'
        : 'IBKR_FLEX_TRADES'
      : mode === 'positions'
        ? 'GENERIC_POSITIONS'
        : 'GENERIC_OPERATIONS',
  );
  const positions: PositionInput[] = [],
    operations: OperationInput[] = [];
  const accounts = new Set<string>(),
    dates = new Set<string>(),
    bases = new Set<string>();
  const executionIds = new Map<string, string>(),
    unidentified = new Set<string>();
  rows.forEach((raw, i) => {
    const line = i + 2,
      section = audit.format;
    const headerMap = suggestMapping(raw);
    if (
      headerMap.asset !== undefined &&
      headerMap.asset === mapping.asset &&
      headerMap.currency !== undefined &&
      headerMap.currency === mapping.currency &&
      (headerMap.quantity !== undefined || headerMap.value !== undefined || headerMap.kind !== undefined)
    ) {
      audit.rows.push({ line, section, status: 'AGGREGATE', reason: 'layout', scope: 'context', raw });
      return;
    }
    const { position, operation } = mapFinancialRow(raw, mapping, mode, convention, broker, line);
    const rawFields = position.raw ?? {};
    if (rawFields.account) accounts.add(rawFields.account);
    if (rawFields.base) bases.add(symbol(rawFields.base));
    if (position.date && mode === 'positions') dates.add(position.date);
    const row: AuditRow = {
      line,
      section,
      status: 'INTERPRETED',
      reason: mode === 'positions' ? 'position' : 'trade',
      scope: mode === 'positions' ? 'snapshot' : 'ledger',
      raw,
      asset: position.asset,
      currency: position.currency,
    };
    audit.rows.push(row);
    if (
      broker &&
      rawFields.level &&
      !(mode === 'positions' ? ['summary'] : ['execution', 'trade', 'fill']).includes(
        normalized(rawFields.level),
      )
    ) {
      row.status = 'PENDING';
      row.reason = 'unknown';
      return;
    }
    if (mode === 'positions') {
      Object.assign(row, inspectPosition(position));
      row.original = {
        date: position.date,
        quantity: position.quantity,
        price: position.price,
        marketValue: position.marketValue,
      };
      positions.push(position);
    } else {
      const execution = rawFields.executionId;
      if (execution && executionIds.has(execution)) {
        const identical = executionIds.get(execution) === JSON.stringify(raw);
        row.status = identical ? 'DUPLICATE' : 'ERROR';
        row.reason = identical ? 'repeated' : 'ambiguous';
        return;
      }
      if (execution) executionIds.set(execution, JSON.stringify(raw));
      else {
        const key = JSON.stringify(raw);
        if (unidentified.has(key)) {
          row.status = 'PENDING';
          row.reason = 'ambiguous';
          return;
        }
        unidentified.add(key);
      }
      if (!operation.kind || operation.unsupported) {
        row.status = 'UNSUPPORTED_MOVEMENT';
        row.reason = 'movement';
      } else if (
        !recordedDate(operation.date) ||
        !validCurrency(operation.currency) ||
        number(operation.fee) === null
      ) {
        row.status = 'PENDING';
        row.reason = 'invalid';
      }
      operations.push(operation);
    }
    if (position.identity) audit.identities.push(position.identity);
  });
  audit.asOf = dates.size === 1 ? [...dates][0] : '';
  audit.baseCurrency = bases.size === 1 ? [...bases][0] : '';
  audit.unsupportedAccount = accounts.size > 1 || dates.size > 1 || bases.size > 1;
  disambiguate(positions, audit);
  if (audit.asOf && audit.baseCurrency)
    for (const p of positions) {
      const rate = p.raw?.fx;
      if (rate && p.currency !== audit.baseCurrency)
        recordFx(audit, p.currency, importedNumber(rate, convention, broker), p.sourceLine ?? 0);
    }
  audit.ledgerIncomplete =
    audit.unsupportedAccount || audit.rows.some((row) => row.scope === 'ledger' && unresolved(row));
  return { positions, operations, audit };
}

export function recordFx(audit: BrokerAudit, currency: string, raw: string, line: number) {
  const rate = number(raw);
  if (
    !validCurrency(currency) ||
    rate === null ||
    rate <= 0 ||
    !audit.asOf ||
    !audit.baseCurrency ||
    (Object.hasOwn(audit.fx, currency) && !sameDecimalText(audit.fx[currency], raw))
  ) {
    const row = audit.rows.find((r) => r.line === line);
    if (row)
      Object.assign(row, { status: 'PENDING', reason: 'invalidFx', scope: 'snapshot', repairable: false });
    audit.fx[currency] = '';
    return;
  }
  // Compact ordinary printed rates while preserving digits beyond binary64.
  // The original cell (including trailing zeroes) remains in the audit record.
  audit.fx[currency] = sameDecimalText(raw, String(rate)) ? String(rate) : raw.trim();
}
export function interpretBrokerCsv(rows: string[][]) {
  const sections = new Set([
    'Statement',
    'Account Information',
    'Open Positions',
    'Trades',
    'Net Asset Value',
    'Cash Report',
    'Deposits & Withdrawals',
  ]);
  const sectioned = rows.some(
    (row) => row[1] === 'Header' || row[1] === 'Cabecera' || (row[1] === 'Data' && sections.has(row[0])),
  );
  if (sectioned) return interpretActivity(rows);
  const headers = rows[0],
    map = suggestMapping(headers);
  const names = new Set(headers.map((h) => h.trim().toLowerCase()));
  // A ConID, ticker, or "commission" label can appear in an unrelated export.
  // Change fee semantics only for a recognizable combination of native Flex fields.
  const signature = [
    'ibcommission',
    'ibexecid',
    'iborderid',
    'clientaccountid',
    'fxratetobase',
    'conid',
    'currencyprimary',
    'positionvalue',
    'tradeprice',
    'markprice',
    'ibcommissioncurrency',
    'levelofdetail',
  ];
  const native = signature.filter((h) => names.has(h));
  const broker =
    native.length >= 2 &&
    (native.some((h) =>
      [
        'clientaccountid',
        'ibcommission',
        'iborderid',
        'ibexecid',
        'ibcommissioncurrency',
        'fxratetobase',
      ].includes(h),
    ) ||
      (native.length >= 3 && native.some((h) => h === 'positionvalue' || h === 'tradeprice')));
  const suggested =
    map.value === undefined && (map.kind !== undefined || map.tradePrice !== undefined)
      ? ('operations' as const)
      : ('positions' as const);
  return {
    kind: 'generic' as const,
    headers,
    records: rows.slice(1),
    map,
    broker,
    suggested,
    audit: createAudit('GENERIC_CSV'),
  };
}
export { disambiguate, importedNumber };
