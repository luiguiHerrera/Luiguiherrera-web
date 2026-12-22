export type InstrumentIdentity = {
  provider: string;
  providerId: string;
  conid: string;
  isin: string;
  ticker: string;
  exchange: string;
  currency: string;
  assetClass: string;
  multiplier: string;
};
export type AuditStatus =
  | 'INTERPRETED'
  | 'AGGREGATE'
  | 'DUPLICATE'
  | 'UNSUPPORTED_INSTRUMENT'
  | 'UNSUPPORTED_MOVEMENT'
  | 'PENDING'
  | 'ERROR';
export type AuditScope = 'snapshot' | 'ledger' | 'context';
const reasons = {
  position: ['Posición al cierre', 'Closing position'],
  cash: ['Saldo de efectivo al cierre', 'Ending trade-date cash'],
  trade: ['Operación individual', 'Individual trade'],
  flow: ['Movimiento de efectivo', 'Cash movement'],
  net: ['NAV en moneda base', 'NAV in base currency'],
  accrual: [
    'Partida patrimonial declarada fuera de la composición',
    'Reported balance sheet item outside composition',
  ],
  reference: ['Referencia del extracto', 'Statement reference'],
  fx: ['Cambio declarado al cierre', 'Reported closing FX rate'],
  summary: [
    'Resumen de control, separado del detalle económico',
    'Control summary kept separately from economic detail',
  ],
  detail: ['Lote cubierto por su posición agregada', 'Lot covered by its aggregate position'],
  order: ['Orden cubierta por sus ejecuciones conciliadas', 'Order covered by reconciled executions'],
  repeated: [
    'Registro repetido con identificador estable y campos coincidentes',
    'Repeated record with matching stable ID and fields',
  ],
  invalid: ['Campos ausentes o numéricamente incompatibles', 'Missing or invalid numeric fields'],
  ambiguous: ['Identificadores insuficientes o contradictorios', 'Insufficient or conflicting identifiers'],
  instrument: ['Exposición fuera de la metodología', 'Exposure outside methodology'],
  movement: ['Movimiento sin reconstrucción acreditada', 'Movement without supported reconstruction'],
  unknown: [
    'Sección o discriminador sin interpretación acreditada',
    'Section or discriminator without supported interpretation',
  ],
  layout: ['Cabecera o estructura sin interpretar', 'Header or structure not interpreted'],
  account: [
    'Varios ámbitos de cuenta, fecha o moneda base',
    'Multiple account, date or base-currency scopes',
  ],
  pricing: ['Valoración no conciliada o incompleta', 'Unreconciled or incomplete valuation'],
  aggregateOnly: ['Agregado sin detalle que lo justifique', 'Aggregate without supporting detail'],
  invalidFx: [
    'Tipo de cambio sin correspondencia, fecha o valor válido',
    'FX rate lacks a valid currency match, date or value',
  ],
  ambiguousOrder: [
    'Orden y ejecuciones sin correspondencia acreditada',
    'Order and executions cannot be reconciled',
  ],
  classTotal: [
    'Subtotal de clase para contraste con el detalle',
    'Class subtotal for cross-check against details',
  ],
} as const;
export type AuditReason = keyof typeof reasons;
export function brokerReason(reason: AuditReason, locale: 'es' | 'en') {
  return reasons[reason][locale === 'es' ? 0 : 1];
}
export type AuditRow = {
  line: number;
  section: string;
  status: AuditStatus;
  reason: AuditReason;
  scope: AuditScope;
  raw: string[];
  asset?: string;
  currency?: string;
  providerClass?: string;
  repairable?: boolean;
  original?: { date: string; quantity: string; price: string; marketValue: string };
};
export type BrokerFormat =
  | 'IBKR_ACTIVITY'
  | 'IBKR_FLEX_POSITIONS'
  | 'IBKR_FLEX_TRADES'
  | 'GENERIC_POSITIONS'
  | 'GENERIC_OPERATIONS'
  | 'GENERIC_CSV';
// Activity NAV and cash summary amounts use the reporting currency. An open-position
// subtotal can instead describe one currency and/or one symbol within a provider class.
export type BrokerClassScope =
  | 'stock'
  | 'etf'
  | 'cash'
  | 'equity'
  | 'stocks_etfs'
  | 'positions'
  | 'net_assets'
  | 'unknown';
export type BrokerClassControl = {
  line: number;
  section: string;
  label: string;
  scope: BrokerClassScope;
  kind: 'independent' | 'aggregate' | 'restricted' | 'unclassified';
  raw: string;
  value: number | null;
  currency: string;
  native: boolean;
  symbol: string;
  conid: string;
  isin: string;
  exchange: string;
  side: 'net' | 'long' | 'short';
  field: string;
  duplicateOf?: number;
  conflict?: boolean;
};
export function brokerClass(label: string): BrokerClassScope {
  switch (label.trim().toLowerCase()) {
    case 'stock':
    case 'stocks':
    case 'stk':
      return 'stock';
    case 'etf':
    case 'etfs':
      return 'etf';
    case 'equity':
    case 'equities':
      return 'equity';
    case 'cash':
      return 'cash';
    case 'stocks and etfs':
    case 'stocks & etfs':
      return 'stocks_etfs';
    case 'positions':
    case 'total positions':
      return 'positions';
    default:
      return 'unknown';
  }
}
export type BrokerAudit = {
  format: BrokerFormat;
  rows: AuditRow[];
  identities: InstrumentIdentity[];
  fx: Record<string, string>;
  asOf: string;
  baseCurrency: string;
  nav: number | null;
  navRaw: string;
  unsupportedAccount: boolean;
  ledgerIncomplete: boolean;
  adjustments: { line: number; category: 'other' | 'liability'; value: number; raw: string; label: string }[];
  controls: BrokerClassControl[];
};
export function createAudit(format: BrokerFormat): BrokerAudit {
  return {
    format,
    rows: [],
    identities: [],
    fx: {},
    asOf: '',
    baseCurrency: '',
    nav: null,
    navRaw: '',
    unsupportedAccount: false,
    ledgerIncomplete: false,
    adjustments: [],
    controls: [],
  };
}
export function unresolved(row: AuditRow) {
  return row.status !== 'INTERPRETED' && row.status !== 'AGGREGATE' && row.status !== 'DUPLICATE';
}
