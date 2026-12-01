'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  assignGenericCsv,
  emptyOperation,
  emptyPosition,
  interpretBrokerCsv,
  readBrokerCsv,
  reconcileBroker,
  recordedDate,
  reconstructLedger,
  simplifyPurchases,
  valueCurrentPositions,
  type EntryMode,
  type Mapping,
  type OperationInput,
  type PositionInput,
} from '@/lib/portfolio-fragility/intake';
import {
  brokerPerformance,
  ledgerPerformance,
  type AccountEvidence,
} from '@/lib/portfolio-fragility/account-performance';
import type { AuditRow, BrokerAudit, InstrumentIdentity } from '@/lib/portfolio-fragility/broker-types';
import type { PortfolioPreview } from '@/lib/portfolio-fragility/holdings-input';
import { createFormatters, type Locale } from '@/lib/portfolio-fragility/format';
import { entryLabels, button, field, overview } from './intake-copy';
import { IntakeEvidence, type Reconciliation } from './IntakeEvidence';
import { PositionEditor, repeatedInstruments, TradeEditor } from './IntakeEditors';

export { entryLabels };
export type IntakeSource = {
  origin:
    | 'IBKR'
    | 'GENERIC_CSV'
    | 'IBKR_WITH_USER_INPUT'
    | 'GENERIC_CSV_WITH_USER_INPUT'
    | 'MANUAL_LEDGER'
    | 'MANUAL_SNAPSHOT';
  date: string;
  reporting_currency: string;
  fx: Record<string, string>;
  synthetic?: boolean;
  scope: 'COMPLETE' | 'PARTIAL';
  includedCapital: number;
  identities: InstrumentIdentity[];
  limitations: string[];
  sha256?: string;
  edits?: IntakeEdit[];
  reconciliation?: Pick<
    Reconciliation,
    | 'status'
    | 'navStatus'
    | 'classStatus'
    | 'classControls'
    | 'uncoveredClassLines'
    | 'positions'
    | 'cash'
    | 'other'
    | 'liabilities'
    | 'reconstructed'
    | 'declared'
    | 'difference'
    | 'relative'
    | 'tolerance'
    | 'blockingRows'
    | 'repairedLines'
    | 'amendedLines'
    | 'addedIndices'
  >;
  rows?: Pick<AuditRow, 'line' | 'scope' | 'status' | 'section' | 'reason'>[];
  instruments?: { asset: string; identity: InstrumentIdentity }[];
  format?: string;
};
export type IntakeEdit = {
  line: number | null;
  scope: 'snapshot' | 'ledger' | 'fx' | 'context';
  field: string;
  original: string | null;
  userValue: string | null;
};
type InputRecord = PositionInput | OperationInput;
function changedFields(
  original: readonly InputRecord[],
  current: readonly InputRecord[],
  scope: 'snapshot' | 'ledger',
) {
  const prior = new Map(original.map((r) => [r.sourceLine, r]));
  const edits: IntakeEdit[] = [];
  for (const row of current) {
    const source = prior.get(row.sourceLine);
    prior.delete(row.sourceLine);
    const fields = [
      'asset',
      'currency',
      'quantity',
      'price',
      'marketValue',
      'date',
      'amount',
      'kind',
      'fee',
      'feeCurrency',
      'feeEffect',
      'time',
      'settlementDate',
      'timezone',
      'sequence',
    ] as const;
    for (const field of fields) {
      const original = source && field in source ? String(source[field as keyof typeof source] ?? '') : null;
      const userValue = field in row ? String(row[field as keyof typeof row] ?? '') : null;
      if (original !== userValue && (original || userValue))
        edits.push({ line: row.sourceLine ?? null, scope, field, original, userValue });
    }
  }
  for (const row of prior.values())
    edits.push({
      line: row.sourceLine ?? null,
      scope,
      field: 'ROW_REMOVED',
      original: row.asset || row.currency,
      userValue: null,
    });
  return edits;
}
type Generic = Extract<ReturnType<typeof interpretBrokerCsv>, { kind: 'generic' }>;
type Mode = 'positions' | 'operations';
type Quotes = Record<string, { price: string; marketValue: string }>;
const checkClass = 'flex items-start gap-2 text-sm leading-6';
const newCash = (currency: string): PositionInput => ({
  ...emptyPosition,
  asset: 'CASH.' + currency,
  currency,
  price: '1',
});
function replace<T>(rows: T[], index: number, patch: Partial<T>) {
  return rows.map((row, i) => (i === index ? { ...row, ...patch } : row));
}
function normalization(current: ReturnType<typeof valueCurrentPositions>): PortfolioPreview | null {
  if (current.errors.length || current.normalized.status !== 'OK') return null;
  const { asset_ids, normalized_weights, normalization_applied } = current.normalized;
  const weights = new Map(asset_ids.map((id, i) => [id, normalized_weights[i]]));
  return {
    draft: { text: '', numberFormat: 'dot', unit: 'relative' },
    holdings: current.weights,
    rows: current.weights.map((row) => ({
      assetId: row.assetId,
      originalId: row.assetId,
      input: String(row.rawWeight),
      interpreted: row.rawWeight,
      normalized: weights.get(row.assetId)!,
    })),
    enteredTotal: current.total,
    engineNormalization: normalization_applied,
    rescaled: normalization_applied,
    normalizedTotal: 1,
  };
}
export function PortfolioIntake({
  locale,
  mode,
  active = true,
  onReview,
  onDirty,
  onEdit,
}: {
  locale: Locale;
  mode: Exclude<EntryMode, 'weights'>;
  active?: boolean;
  onReview: (preview: PortfolioPreview, source: IntakeSource, evidence: AccountEvidence | null) => void;
  onDirty: () => void;
  onEdit: () => void;
}) {
  const t = entryLabels[locale],
    format = createFormatters(locale);
  const [manualMode, setManualMode] = useState<'simple' | 'complete'>('simple');
  const [purchases, setPurchases] = useState<OperationInput[]>([{ ...emptyOperation }]);
  const [simpleCash, setSimpleCash] = useState<PositionInput[]>([]);
  const [manual, setManual] = useState<OperationInput[]>([{ ...emptyOperation }]);
  const [openingMode, setOpeningMode] = useState<'zero' | 'snapshot'>('zero');
  const [openingDate, setOpeningDate] = useState('');
  const [openingRows, setOpeningRows] = useState<PositionInput[]>([]);
  const [openingFx, setOpeningFx] = useState<Record<string, string>>({});
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const [detectedSynthetic, setDetectedSynthetic] = useState(false);
  const [orderConfirmed, setOrderConfirmed] = useState(false);
  const [complete, setComplete] = useState(false);
  const [positions, setPositions] = useState<PositionInput[]>([]);
  const [trades, setTrades] = useState<OperationInput[]>([]);
  const [basis, setBasis] = useState<Mode>('positions');
  const [audit, setAudit] = useState<BrokerAudit | null>(null);
  const [reported, setReported] = useState<AccountEvidence | null>(null);
  const [generic, setGeneric] = useState<Generic | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [mappingMode, setMappingMode] = useState<Mode>('positions');
  const [decimal, setDecimal] = useState<'dot' | 'comma'>('dot');
  const [file, setFile] = useState('');
  const [sha256, setSha256] = useState('');
  const [synthetic, setSynthetic] = useState(false);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState(false);
  const [asOf, setAsOf] = useState('');
  const [report, setReport] = useState('');
  const [fx, setFx] = useState<Record<string, string>>({});
  const [cashConfirmed, setCashConfirmed] = useState(false);
  const [partial, setPartial] = useState(false);
  const [noNav, setNoNav] = useState(false);
  const [quotes, setQuotes] = useState<Quotes>({});
  const [submitted, setSubmitted] = useState(false);
  const token = useRef(0);
  const [originals, setOriginals] = useState<{ positions: PositionInput[]; operations: OperationInput[] }>({
    positions: [],
    operations: [],
  });
  useEffect(
    () => () => {
      token.current++;
      setReading(false);
    },
    [active],
  );
  const isManual = mode === 'manual',
    simple = isManual && manualMode === 'simple';
  const useLedger = (isManual && !simple) || (!isManual && basis === 'operations');
  const ops = isManual ? manual : trades;
  const opening = useMemo(
    () =>
      openingMode === 'snapshot'
        ? { date: openingDate, rows: openingRows.map((r) => ({ ...r, date: r.date || openingDate })) }
        : undefined,
    [openingMode, openingDate, openingRows],
  );
  const repeated = useMemo(
    () => (!isManual ? [] : repeatedInstruments(simple ? purchases : [...(opening?.rows ?? []), ...ops])),
    [isManual, simple, purchases, opening, ops],
  );
  const result = useMemo(
    () =>
      useLedger
        ? reconstructLedger(ops, complete && !audit?.ledgerIncomplete, asOf, { opening, orderConfirmed })
        : null,
    [useLedger, ops, complete, audit, asOf, opening, orderConfirmed],
  );
  const simpleResult = useMemo(
    () => (simple ? simplifyPurchases(purchases, asOf) : null),
    [simple, purchases, asOf],
  );
  const orderNeeded = orderConfirmed || result?.errors.some((issue) => issue.code === 'order');
  const holdings = result?.hold ?? simpleResult?.hold;
  // A replayed ledger may reference a closing row only within the same statement and valuation cut.
  // Similar display symbols are insufficient evidence of identity.
  const snapshot = positions.filter((p) => p.date === asOf && !p.unsupported);
  const statementRow = (asset: string, currency: string, identity?: InstrumentIdentity) => {
    const matches = snapshot.filter((p) => {
      if (p.currency !== currency) return false;
      if (asset === 'CASH.' + currency) return p.asset === asset;
      const other = p.identity;
      if (!other || !identity) return false;
      if (other.conid && identity.conid) return other.conid === identity.conid;
      return (
        !!other.isin &&
        other.isin === identity.isin &&
        !!other.exchange &&
        other.exchange === identity.exchange
      );
    });
    return matches.length === 1 ? matches[0] : undefined;
  };
  const cash = result
    ? [...result.cash]
        .filter(([ccy, n]) => n > 0 || (n === 0 && !!statementRow('CASH.' + ccy, ccy)))
        .map(([currency, value]) => {
          const witness = statementRow('CASH.' + currency, currency);
          return {
            ...newCash(currency),
            ...witness,
            quantity: String(value),
            marketValue: String(value),
            date: asOf,
          };
        })
    : simple
      ? simpleCash
      : [];
  const valuedRows: PositionInput[] = holdings
    ? [
        ...holdings.map((row) => {
          const witness = statementRow(row.asset, row.currency, row.identity);
          const asset = witness?.asset ?? row.asset;
          const key = asset + ':' + row.currency;
          const sameUnits =
            !!witness && witness.quantity.trim() !== '' && Number(witness.quantity) === row.quantity;
          return {
            ...emptyPosition,
            ...witness,
            ...row,
            asset,
            date: asOf,
            quantity: String(row.quantity),
            price: quotes[key]?.price ?? witness?.price ?? '',
            marketValue: quotes[key]?.marketValue ?? (sameUnits ? witness.marketValue : ''),
          };
        }),
        ...cash,
      ]
    : positions;
  const fullValue = valueCurrentPositions(
    valuedRows,
    asOf,
    report,
    fx,
    useLedger ? !!result && !result.errors.length : cashConfirmed,
  );
  const nav = audit ? reconcileBroker(audit, valuedRows, asOf, fullValue.reporting, fx) : null;
  const canPartial =
    !useLedger && !!audit && !!nav && !audit.unsupportedAccount && nav.includedIndices.length > 0;
  const canChoosePartial =
    canPartial &&
    !!nav &&
    (!nav.completeEligible || nav.status === 'NAV_UNAVAILABLE' || fullValue.errors.length > 0);
  const partialActive = partial && canChoosePartial;
  const included = new Set(nav?.includedIndices ?? []);
  const current = partialActive
    ? valueCurrentPositions(
        valuedRows.filter((_, index) => included.has(index)),
        asOf,
        report,
        fx,
        true,
      )
    : fullValue;
  const openingValue = opening
    ? valueCurrentPositions(opening.rows, opening.date, current.reporting, openingFx, true)
    : null;
  const amendments = useMemo(() => {
    if (!audit) return [];
    const edits = [
      ...changedFields(originals.positions, positions, 'snapshot'),
      ...changedFields(originals.operations, trades, 'ledger'),
    ];
    for (const currency of new Set([...Object.keys(audit.fx), ...Object.keys(fx)])) {
      if ((audit.fx[currency] ?? '') !== (fx[currency] ?? ''))
        edits.push({
          line: null,
          scope: 'fx',
          field: currency,
          original: audit.fx[currency] ?? null,
          userValue: fx[currency] ?? null,
        });
    }
    return edits;
  }, [audit, positions, trades, fx, originals]);
  const today = new Date().toISOString().slice(0, 10);
  const futureValuation = asOf > today;
  const problems = [...(result?.errors ?? []), ...(simpleResult?.errors ?? []), ...current.errors];
  if (
    useLedger &&
    (!complete || audit?.ledgerIncomplete) &&
    !problems.some((issue) => issue.code === 'incomplete')
  )
    problems.push({ code: 'incomplete' });
  if (futureValuation) problems.push({ code: 'date' });
  function edit() {
    onDirty();
    onEdit();
    setSubmitted(false);
    setNoNav(false);
    setPartial(false);
  }
  function editPosition() {
    edit();
  }
  function clearApplied() {
    setOriginals({ positions: [], operations: [] });
    setAudit(null);
    setReported(null);
    setPositions([]);
    setTrades([]);
    setBasis('positions');
    setAsOf('');
    setReport('');
    setFx({});
    setCashConfirmed(false);
    setComplete(false);
    setQuotes({});
    setOrderConfirmed(false);
    setOpeningDate('');
    setOpeningRows([]);
    setOpeningMode('zero');
    setOpeningFx({});
  }
  function clearFile() {
    token.current++;
    edit();
    clearApplied();
    setFile('');
    setSha256('');
    setGeneric(null);
    setMapping({});
    setReadError(false);
    setReading(false);
    setSynthetic(false);
    setDetectedSynthetic(false);
  }
  function adopt(p: PositionInput[], ops: OperationInput[], receipt: BrokerAudit, cashKnown: boolean) {
    setOriginals({ positions: p, operations: ops });
    setAudit(receipt);
    setPositions(p);
    setTrades(ops);
    setBasis(p.length || !ops.length ? 'positions' : 'operations');
    const dates = [...new Set(p.map((row) => recordedDate(row.date)).filter(Boolean))];
    setAsOf(receipt.asOf || (dates.length === 1 ? dates[0] : ''));
    setReport(receipt.baseCurrency);
    setFx({ ...receipt.fx });
    setCashConfirmed(cashKnown);
    setComplete(false);
    setNoNav(false);
    setPartial(false);
    setSubmitted(false);
    setQuotes({});
  }
  async function load(next: File | undefined) {
    if (!next) return;
    clearFile();
    const request = token.current;
    setReading(true);
    try {
      if (next.size > 4 * 1024 * 1024) throw new Error('size');
      const bytes = await next.arrayBuffer();
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      const contents = readBrokerCsv(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (request !== token.current) return;
      const parsed = interpretBrokerCsv(contents);
      setFile(next.name);
      setSha256(Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join(''));
      const title =
        contents.find((r) => r[0] === 'Statement' && r[1] === 'Data' && r[2] === 'Title')?.[3] ?? '';
      const detected = /(?:^|[-_.\s])(?:synthetic|sint[eé]tico)(?:[-_.\s]|$)/i.test(next.name + ' ' + title);
      setDetectedSynthetic(detected);
      setSynthetic(detected);
      if (parsed.kind === 'ibkr') {
        adopt(parsed.positions, parsed.operations, parsed.audit, parsed.cashDeclared);
        setReported(brokerPerformance(contents));
      } else {
        setGeneric(parsed);
        setMapping(parsed.map);
        setMappingMode(parsed.suggested);
        setDecimal('dot');
        const m = parsed.map;
        const canMap =
          m.asset !== undefined &&
          m.currency !== undefined &&
          (parsed.suggested === 'positions'
            ? m.value !== undefined || (m.quantity !== undefined && m.valuation !== undefined)
            : m.date !== undefined &&
              m.kind !== undefined &&
              [m.amount, m.quantity, m.tradePrice].filter((x) => x !== undefined).length >= 2);
        if (canMap) {
          const mapped = assignGenericCsv(parsed.records, m, parsed.suggested, 'dot', parsed.broker);
          adopt(mapped.positions, mapped.operations, mapped.audit, false);
        }
      }
    } catch {
      if (request === token.current) setReadError(true);
    } finally {
      if (request === token.current) setReading(false);
    }
  }
  function setMappingOption(update: () => void) {
    edit();
    clearApplied();
    update();
  }
  function review() {
    setSubmitted(true);
    if (problems.length || audit?.unsupportedAccount || (repeated.length && !identityConfirmed)) return;
    if (
      nav &&
      ((!partialActive && !nav.completeEligible) ||
        (!partialActive && nav.status === 'NAV_UNAVAILABLE' && !noNav))
    )
      return;
    const preview = normalization(current);
    if (!preview) return;
    const origin = isManual
      ? simple
        ? 'MANUAL_SNAPSHOT'
        : 'MANUAL_LEDGER'
      : audit?.format.startsWith('IBKR')
        ? amendments.length
          ? 'IBKR_WITH_USER_INPUT'
          : 'IBKR'
        : amendments.length
          ? 'GENERIC_CSV_WITH_USER_INPUT'
          : 'GENERIC_CSV';
    const source: IntakeSource = {
      origin,
      date: asOf,
      reporting_currency: current.reporting,
      fx: { ...fx },
      synthetic: !isManual && synthetic,
      sha256: sha256 || undefined,
      edits: amendments.length ? amendments : undefined,
      scope: partialActive ? 'PARTIAL' : 'COMPLETE',
      includedCapital: current.total,
      identities: audit?.identities ?? valuedRows.flatMap((row) => (row.identity ? [row.identity] : [])),
      format: audit?.format,
      limitations: [
        ...(amendments.length ? ['USER_AMENDED_SOURCE', 'SOURCE_HASH_COVERS_ORIGINAL_BYTES_ONLY'] : []),
        ...(partialActive ? ['PARTIAL_COMPOSITION', 'EXCLUDED_EXPOSURE_MAY_BE_UNKNOWN'] : []),
        ...(nav?.status === 'NAV_UNAVAILABLE' ? ['NAV_UNAVAILABLE'] : []),
        ...(audit?.ledgerIncomplete ? ['ACCOUNT_LEDGER_INCOMPLETE'] : []),
        ...(simple ? ['CURRENT_COMPOSITION_ONLY'] : []),
      ],
    };
    source.instruments = valuedRows.flatMap((row) =>
      row.identity ? [{ asset: row.asset, identity: row.identity }] : [],
    );
    if (nav) {
      const {
        status,
        navStatus, classStatus, classControls, uncoveredClassLines,
        positions,
        cash,
        other,
        liabilities,
        reconstructed,
        declared,
        difference,
        relative,
        tolerance,
        blockingRows,
        repairedLines,
        amendedLines,
        addedIndices,
      } = nav;
      source.reconciliation = {
        status,
        navStatus, classStatus, classControls, uncoveredClassLines,
        positions,
        cash,
        other,
        liabilities,
        reconstructed,
        declared,
        difference,
        relative,
        tolerance,
        blockingRows,
        repairedLines,
        amendedLines,
        addedIndices,
      };
      source.rows = audit?.rows.map(({ line, scope, status, section, reason }) => ({
        line,
        scope,
        status,
        section,
        reason,
      }));
    }
    let evidence: AccountEvidence | null = null;
    if (
      !partialActive &&
      useLedger &&
      complete &&
      (!opening || (openingValue && !openingValue.errors.length))
    ) {
      evidence = ledgerPerformance(ops, current.reporting, asOf, current.total, {
        orderConfirmed,
        opening: opening && openingValue ? { date: opening.date, value: openingValue.total } : undefined,
      });
    } else if (
      !partialActive &&
      !amendments.length &&
      !simple &&
      !useLedger &&
      reported?.end === asOf &&
      reported.currency === current.reporting
    )
      evidence = reported;
    onReview(preview, source, evidence);
  }
  const opsSetter = isManual ? setManual : setTrades;
  const fields =
    mappingMode === 'positions'
      ? ([
          'asset',
          'quantity',
          'valuation',
          'value',
          'currency',
          'date',
          'category',
          'multiplier',
          'conid',
          'isin',
          'exchange',
          'providerId',
          'account',
          'base',
          'fx',
          'identifierType',
          'level',
        ] as const)
      : ([
          'asset',
          'kind',
          'date',
          'amount',
          'tradePrice',
          'quantity',
          'currency',
          'fee',
          'feeCurrency',
          'category',
          'multiplier',
          'time',
          'timezone',
          'settlementDate',
          'orderId',
          'executionId',
          'conid',
          'isin',
          'exchange',
          'providerId',
          'account',
          'base',
          'fx',
          'identifierType',
          'level',
        ] as const);
  const requiredCount = mappingMode === 'positions' ? 6 : 8;
  const mappingControl = (key: (typeof fields)[number]) => (
    <label key={key}>
      {t[key]}
      <select
        className={field}
        data-pfl-mapping={key}
        value={mapping[key as keyof Mapping] ?? ''}
        onChange={(e) => {
          const v = e.target.value;
          setMappingOption(() => setMapping((m) => ({ ...m, [key]: v ? Number(v) : undefined })));
        }}
      >
        <option value="">{t.select}</option>
        {generic?.headers.map((name, i) => (
          <option key={i} value={i}>
            {name || i + 1}
          </option>
        ))}
      </select>
    </label>
  );
  const form = isManual || !!audit;
  return (
    <div className="space-y-4" data-pfl-intake={mode}>
      {!isManual && (
        <section className={overview + ' space-y-2'}>
          <label className="block font-semibold" htmlFor="pfl-broker-file">
            {t.file}
          </label>
          <input
            className={field}
            id="pfl-broker-file"
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => {
              void load(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          <p className="text-sm">{t.local}</p>
          <details className="text-sm">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">
              {locale === 'es' ? 'Cómo obtener y comprobar el CSV de IBKR' : 'How to obtain and check your IBKR CSV'}
            </summary>
            <ol className="ms-5 list-decimal space-y-2 pb-2">
              {(locale === 'es'
                ? [
                    'En el Portal del Cliente, abre Rendimiento e informes → Extractos. Elige Actividad, una cuenta, el periodo, inglés y formato CSV.',
                    'Para una consulta Flex, elige CSV con cabeceras. Exporta las posiciones abiertas y las ejecuciones en archivos separados. Para comprobar el patrimonio usa el extracto de actividad que incluye NAV y efectivo.',
                    'Abre aquí tu copia local. Compara los totales y las clases con el extracto, revisa las filas pendientes y comprueba la moneda y la fecha antes de aceptar los pesos.',
                  ]
                : [
                    'In Client Portal, open Performance & Reports → Statements. Choose Activity, one account, the period, English and CSV.',
                    'For a Flex Query, choose CSV with column headers. Export open positions and executions in separate files. Use the activity statement with NAV and cash to check account equity.',
                    'Open your local copy here. Compare totals and asset classes with the statement, review pending rows and check currency and date before accepting weights.',
                  ]).map((step) => <li key={step}>{step}</li>)}
            </ol>
            <a className="inline-flex min-h-11 items-center font-semibold text-petrol underline"
              href="/pfl/ibkr-private-check.html" download>
              {locale === 'es' ? 'Descargar hoja de aceptación privada (ES/EN)' : 'Download private acceptance worksheet (ES/EN)'}
            </a>
          </details>
          <a
            className="inline-flex min-h-11 items-center text-sm font-semibold text-petrol underline"
            href="/pfl/IBKR-SYNTHETIC.csv"
            download
          >
            {locale === 'es'
              ? 'Descargar extracto de ejemplo (sintético)'
              : 'Download sample statement (synthetic)'}
          </a>
          {(reading || file || readError) && (
            <div>
              <button type="button" className={button} data-pfl-intake-cancel="" onClick={clearFile}>
                {t.cancel}
              </button>
            </div>
          )}
          {reading && <p role="status">{t.loading}</p>}
          {readError && <p role="alert">{t.readError}</p>}
          {file && (
            <>
              <p className="break-all text-sm" role="status">
                {file}
              </p>
              <label className={checkClass}>
                <input
                  type="checkbox"
                  checked={synthetic}
                  disabled={detectedSynthetic}
                  onChange={(event) => {
                    edit();
                    setSynthetic(event.target.checked);
                  }}
                />
                {t.synthetic}
              </label>
            </>
          )}
          {generic && (
            <details open={!audit}>
              <summary className="min-h-11 cursor-pointer py-2">{t.mapping}</summary>
              <div className="grid gap-2 sm:grid-cols-3">
                <label>
                  {t.kind}
                  <select
                    className={field}
                    value={mappingMode}
                    data-pfl-map-mode=""
                    onChange={(e) => setMappingOption(() => setMappingMode(e.target.value as Mode))}
                  >
                    <option value="positions">{t.position}</option>
                    <option value="operations">{t.operation}</option>
                  </select>
                </label>
                <label>
                  {t.decimal}
                  <select
                    className={field}
                    data-pfl-map-decimal=""
                    value={decimal}
                    onChange={(e) => setMappingOption(() => setDecimal(e.target.value as typeof decimal))}
                  >
                    <option value="dot">.</option>
                    <option value="comma">,</option>
                  </select>
                </label>
                {fields.slice(0, requiredCount).map(mappingControl)}
                <details className="sm:col-span-3">
                  <summary className="min-h-11 cursor-pointer py-2">
                    {locale === 'es' ? 'Columnas adicionales' : 'Additional columns'}
                  </summary>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {fields.slice(requiredCount).map(mappingControl)}
                  </div>
                </details>
              </div>
              <button
                type="button"
                className={button + ' mt-2'}
                data-pfl-interpret-columns=""
                onClick={() => {
                  edit();
                  const parsed = assignGenericCsv(
                    generic.records,
                    mapping,
                    mappingMode,
                    decimal,
                    generic.broker,
                  );
                  adopt(parsed.positions, parsed.operations, parsed.audit, false);
                }}
              >
                {t.assign}
              </button>
            </details>
          )}
          {audit?.ledgerIncomplete && (
            <p className="text-sm">
              {locale === 'es'
                ? 'El registro de movimientos contiene partidas pendientes. Consulta el registro de interpretación.'
                : 'The transaction ledger has outstanding items. See the interpretation register.'}
            </p>
          )}
          {positions.length > 0 && trades.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={button}
                aria-pressed={basis === 'positions'}
                onClick={() => {
                  edit();
                  setBasis('positions');
                }}
              >
                {t.fromPositions}
              </button>
              <button
                type="button"
                className={button}
                aria-pressed={basis === 'operations'}
                disabled={audit?.ledgerIncomplete}
                onClick={() => {
                  edit();
                  setBasis('operations');
                }}
              >
                {t.fromOps}
              </button>
            </div>
          )}
        </section>
      )}
      {isManual && (
        <div>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t.operation}>
            {(['simple', 'complete'] as const).map((m) => (
              <button
                key={m}
                className={button}
                type="button"
                data-pfl-manual-mode={m}
                aria-pressed={manualMode === m}
                onClick={() => {
                  if (manualMode !== m) {
                    edit();
                    setManualMode(m);
                    setQuotes({});
                    setCashConfirmed(false);
                    setComplete(false);
                    setIdentityConfirmed(false);
                  }
                }}
              >
                {m === 'simple' ? t.simple : t.full}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm">{simple ? t.simpleHelp : t.fullHelp}</p>
        </div>
      )}
      {form && (
        <>
          {useLedger && (
            <section className={overview}>
              <div className="flex flex-wrap gap-2">
                {(['zero', 'snapshot'] as const).map((method) => (
                  <button
                    key={method}
                    type="button"
                    data-pfl-opening-mode={method}
                    className={button}
                    aria-pressed={openingMode === method}
                    onClick={() => {
                      edit();
                      setOpeningMode(method);
                      setComplete(false);
                      setIdentityConfirmed(false);
                    }}
                  >
                    {method === 'zero' ? t.zero : t.startSnapshot}
                  </button>
                ))}
              </div>
              {openingMode === 'snapshot' && (
                <div className="mt-2 space-y-2">
                  <h3 className="font-semibold">{t.opening}</h3>
                  <label>
                    {t.openingDate}
                    <input
                      type="date"
                      className={field}
                      data-pfl-opening-date=""
                      value={openingDate}
                      onChange={(e) => {
                        edit();
                        setOpeningDate(e.target.value);
                        setOpeningFx({});
                        setComplete(false);
                      }}
                    />
                  </label>
                  <PositionEditor
                    t={t}
                    rows={openingRows}
                    asOf={openingDate}
                    source="opening"
                    change={(i, v) => {
                      edit();
                      setOpeningRows((r) => replace(r, i, v));
                      setComplete(false);
                      setIdentityConfirmed(false);
                    }}
                    remove={(i) => {
                      edit();
                      setOpeningRows((r) => r.filter((_, idx) => idx !== i));
                      setComplete(false);
                      setIdentityConfirmed(false);
                    }}
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      data-pfl-opening-add-position=""
                      className={button}
                      onClick={() => {
                        edit();
                        setOpeningRows((r) => [...r, { ...emptyPosition }]);
                        setComplete(false);
                      }}
                    >
                      {t.addPosition}
                    </button>
                    <button
                      type="button"
                      data-pfl-opening-add-cash=""
                      className={button}
                      onClick={() => {
                        edit();
                        setOpeningRows((r) => [...r, newCash(current.reporting)]);
                        setComplete(false);
                      }}
                    >
                      {t.addCash}
                    </button>
                  </div>
                  {openingValue?.currencies
                    .filter((c) => c !== current.reporting)
                    .map((c) => (
                      <label key={c}>
                        {t.fx} · {openingDate} · {c} → {current.reporting || '—'}
                        <input
                          className={field}
                          value={openingFx[c] ?? ''}
                          onChange={(e) => {
                            edit();
                            setOpeningFx((v) => ({ ...v, [c]: e.target.value }));
                          }}
                        />
                      </label>
                    ))}
                  {!!openingValue?.errors.length && <p className="text-sm">{t.openingValuation}</p>}
                </div>
              )}
            </section>
          )}
          {(simple || useLedger) && (
            <TradeEditor
              t={t}
              simple={simple}
              rows={simple ? purchases : ops}
              change={(i, patch) => {
                edit();
                (simple ? setPurchases : opsSetter)((r) => replace(r, i, patch));
                setOrderConfirmed(false);
                setIdentityConfirmed(false);
              }}
              add={() => {
                edit();
                (simple ? setPurchases : opsSetter)((r) => [...r, { ...emptyOperation }]);
                setOrderConfirmed(false);
                setIdentityConfirmed(false);
              }}
              remove={(i) => {
                edit();
                (simple ? setPurchases : opsSetter)((r) => r.filter((_, idx) => idx !== i));
                setOrderConfirmed(false);
                setIdentityConfirmed(false);
              }}
            />
          )}
          {repeated.length > 0 && (
            <label className={checkClass}>
              <input
                data-pfl-same-instruments=""
                type="checkbox"
                checked={identityConfirmed}
                onChange={(e) => {
                  edit();
                  setIdentityConfirmed(e.target.checked);
                }}
              />
              <span>
                {locale === 'es'
                  ? 'Confirmo que las filas con cada uno de estos identificadores corresponden al mismo instrumento'
                  : 'I confirm that rows sharing each of these identifiers refer to the same instrument'}{' '}
                · {repeated.join(', ')}.{' '}
                {locale === 'es'
                  ? 'Para instrumentos distintos, usa identificadores locales diferentes y conserva el ticker original en los detalles.'
                  : 'For separate instruments, use distinct local IDs and keep the original ticker in instrument details.'}
              </span>
            </label>
          )}
          {useLedger && orderNeeded && (
            <label className={checkClass}>
              <input
                data-pfl-order-confirmed=""
                type="checkbox"
                checked={orderConfirmed}
                onChange={(e) => {
                  edit();
                  setOrderConfirmed(e.target.checked);
                }}
              />
              {t.dateOrder}
            </label>
          )}
          {useLedger && (
            <label className={checkClass}>
              <input
                data-pfl-ledger-complete=""
                type="checkbox"
                checked={complete}
                disabled={audit?.ledgerIncomplete}
                onChange={(e) => {
                  edit();
                  setComplete(e.target.checked);
                }}
              />
              {opening ? t.initialConfirmed : t.initial}
            </label>
          )}
          {result &&
            (result.pendingSettlement.length > 0 ||
              result.errors.some((issue) => issue.code === 'financing')) && (
              <section className={overview} data-pfl-settlement="">
                <h3 className="font-semibold">
                  {locale === 'es' ? 'Efectivo disponible y liquidación' : 'Available cash and settlement'}
                </h3>
                <ul className="text-sm">
                  {[...result.availableCash].map(([currency, value]) => (
                    <li key={currency}>
                      {locale === 'es' ? 'Disponible' : 'Available'} · {format.visible(value)} {currency}
                    </li>
                  ))}
                  {result.pendingSettlement.map((item) => (
                    <li key={item.line}>
                      {locale === 'es' ? 'Pendiente de liquidación' : 'Pending settlement'} · {item.date} ·{' '}
                      {format.visible(item.amount)} {item.currency}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              {t.asOf}
              <input
                data-pfl-as-of=""
                max={today}
                type="date"
                className={field}
                value={asOf}
                readOnly={!!audit?.asOf}
                onChange={(e) => {
                  editPosition();
                  setAsOf(e.target.value);
                  setQuotes({});
                  setFx({});
                }}
              />
            </label>
            <label>
              {t.report}
              <input
                data-pfl-reporting=""
                className={field}
                value={report || (fullValue.currencies.length === 1 ? fullValue.currencies[0] : '')}
                maxLength={3}
                readOnly={!!audit?.baseCurrency}
                onChange={(e) => {
                  editPosition();
                  setReport(e.target.value.toUpperCase());
                  setFx({});
                  setOpeningFx({});
                }}
              />
            </label>
            {fullValue.currencies
              .filter((c) => c !== current.reporting)
              .map((c) => (
                <label key={c}>
                  {t.fx} · {c} → {current.reporting || '—'}
                  <input
                    data-pfl-fx={c}
                    className={field}
                    value={fx[c] ?? ''}
                    onChange={(e) => {
                      editPosition();
                      setFx((v) => ({ ...v, [c]: e.target.value }));
                    }}
                  />
                </label>
              ))}
          </div>
          {futureValuation && (
            <p role="alert" data-pfl-future-date="">
              {locale === 'es'
                ? 'Esta valoración es posterior a la fecha actual (UTC). Introduce una valoración observada.'
                : 'This valuation is later than today (UTC). Enter an observed valuation.'}
            </p>
          )}
          {(audit?.asOf || audit?.baseCurrency) && <p className="text-sm text-muted">{t.snapshotCut}</p>}
          {simple && (
            <section className={overview}>
              <h3 className="font-semibold">{t.cashBalances}</h3>
              {simpleCash.map((row, i) => (
                <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-3" key={i}>
                  <label>
                    {t.currency}
                    <input
                      className={field}
                      data-pfl-simple-cash-currency=""
                      value={row.currency}
                      maxLength={3}
                      onChange={(e) => {
                        edit();
                        setCashConfirmed(false);
                        const c = e.target.value.toUpperCase();
                        setSimpleCash((r) => replace(r, i, { currency: c, asset: 'CASH.' + c }));
                      }}
                    />
                  </label>
                  <label>
                    {t.balance}
                    <input
                      className={field}
                      data-pfl-simple-cash=""
                      value={row.quantity}
                      onChange={(e) => {
                        edit();
                        setCashConfirmed(false);
                        setSimpleCash((r) =>
                          replace(r, i, { quantity: e.target.value, marketValue: e.target.value }),
                        );
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className={button}
                    onClick={() => {
                      edit();
                      setCashConfirmed(false);
                      setSimpleCash((r) => r.filter((_, idx) => idx !== i));
                    }}
                  >
                    {t.remove}
                  </button>
                </div>
              ))}
              <button
                type="button"
                data-pfl-add-cash=""
                className={button + ' mt-2'}
                onClick={() => {
                  edit();
                  setCashConfirmed(false);
                  setSimpleCash((r) => [...r, newCash(current.reporting)]);
                }}
              >
                {t.addCash}
              </button>
            </section>
          )}
          {!!valuedRows.length && (
            <section className={overview}>
              <h3 className="font-semibold">{t.quotes}</h3>
              <p className="text-sm">{t.quotesHelp}</p>
              <PositionEditor
                t={t}
                rows={valuedRows}
                asOf={asOf}
                source={useLedger || simple ? 'derived' : 'broker'}
                change={(i, patch) => {
                  editPosition();
                  if (!useLedger && !simple) {
                    setPositions((r) => replace(r, i, patch));
                    return;
                  }
                  const row = valuedRows[i],
                    key = row.asset + ':' + row.currency;
                  setQuotes((r) => ({
                    ...r,
                    [key]: {
                      ...(r[key] ?? { price: row.price, marketValue: '' }),
                      ...patch,
                    },
                  }));
                }}
              />
            </section>
          )}
          {!useLedger && (
            <div className="flex flex-wrap items-center gap-2">
              <label className={checkClass}>
                <input
                  data-pfl-cash-confirmed=""
                  type="checkbox"
                  checked={cashConfirmed}
                  onChange={(e) => {
                    edit();
                    setCashConfirmed(e.target.checked);
                  }}
                />
                {t.cashConfirmed}
              </label>
              {!simple && (
                <button
                  type="button"
                  data-pfl-add-cash=""
                  className={button}
                  onClick={() => {
                    editPosition();
                    setCashConfirmed(false);
                    setPositions((r) => [...r, newCash(current.reporting)]);
                  }}
                >
                  {t.addCash}
                </button>
              )}
            </div>
          )}
          {audit && nav && (
            <>
              <IntakeEvidence
                locale={locale}
                audit={audit}
                nav={nav}
                currency={current.reporting}
                sha256={sha256}
                asOf={asOf}
                synthetic={synthetic}
                positions={positions}
                operations={trades}
                edits={amendments}
              />
              {audit.unsupportedAccount ? (
                <p role="alert">{t.mixed}</p>
              ) : (
                <>
                  {nav.status === 'NAV_UNAVAILABLE' && nav.completeEligible && (
                    <label className={checkClass}>
                      <input
                        type="checkbox"
                        data-pfl-no-nav=""
                        checked={noNav}
                        onChange={(e) => {
                          onEdit();
                          setSubmitted(false);
                          setNoNav(e.target.checked);
                          setPartial(false);
                        }}
                      />
                      {t.noNav}
                    </label>
                  )}
                  {!nav.completeEligible && <p className="text-sm">{t.invalidComplete}</p>}
                  {canChoosePartial && (
                    <div className={overview}>
                      <label className={checkClass}>
                        <input
                          type="checkbox"
                          data-pfl-partial-analysis=""
                          checked={partial}
                          onChange={(e) => {
                            onEdit();
                            setSubmitted(false);
                            setPartial(e.target.checked);
                            setNoNav(false);
                          }}
                        />
                        {t.partial}
                      </label>
                      <p className="mt-1 text-sm">{t.partialHelp}</p>
                      {partial && (
                        <strong data-pfl-included-capital="">
                          {t.included} · {format.visible(current.total)} {current.reporting}
                        </strong>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}
          <button type="button" className={button} data-pfl-review="" onClick={review}>
            {t.review}
          </button>
          {submitted && repeated.length > 0 && !identityConfirmed && (
            <p role="alert">
              {locale === 'es'
                ? 'Confirma la identidad de las posiciones repetidas.'
                : 'Confirm the identity of repeated holdings.'}
            </p>
          )}
          {submitted &&
            (!!problems.length ||
              (nav &&
                !partialActive &&
                (!nav.completeEligible || (nav.status === 'NAV_UNAVAILABLE' && !noNav)))) && (
              <div role="alert">
                <ul className="list-disc space-y-1 pl-5 text-sm text-red-800">
                  {problems.slice(0, 20).map((issue, i) => (
                    <li key={i}>
                      {issue.row ? issue.row + ' · ' : ''}
                      {t.errors[issue.code as keyof typeof t.errors] ?? t.errors.incomplete}
                    </li>
                  ))}
                  {nav && !partialActive && !nav.completeEligible && <li>{t.invalidComplete}</li>}
                  {nav?.status === 'NAV_UNAVAILABLE' && !partialActive && !noNav && (
                    <li>{t.missingAttestation}</li>
                  )}
                </ul>
              </div>
            )}
          <p className="text-sm text-muted">{simple ? t.unavailableSimple : t.unavailable}</p>
        </>
      )}
    </div>
  );
}
