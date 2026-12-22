'use client';

import { useState } from 'react';
import { brokerReason, type BrokerAudit } from '@/lib/portfolio-fragility/broker-types';
import { createFormatters, type Locale } from '@/lib/portfolio-fragility/format';
import { contextualCsv, type Cell } from '@/lib/portfolio-fragility/export-csv';
import type { reconcileBroker, PositionInput, OperationInput } from '@/lib/portfolio-fragility/intake';
import type { IntakeEdit } from './PortfolioIntake';
import { button, overview } from './intake-copy';

const evidenceCopy = {
  es: {
    title: 'Conciliación patrimonial',
    concept: 'Concepto',
    amount: 'Valor',
    positions: 'Posiciones',
    cash: 'Efectivo',
    other: 'Otras partidas',
    liabilities: 'Pasivos',
    reconstructed: 'Patrimonio reconstruido',
    declared: 'NAV declarado',
    difference: 'Diferencia pendiente',
    relative: 'Diferencia respecto al NAV',
    tolerance: 'Tolerancia de conciliación',
    threshold: 'La tolerancia refleja el redondeo de los importes de origen y la precisión de la moneda.',
    RECONCILED: 'Conciliado dentro de tolerancia',
    DIFFERENCE: 'Diferencia pendiente',
    NAV_UNAVAILABLE: 'NAV no disponible',
    INSUFFICIENT: 'Información insuficiente',
    UNSUPPORTED: 'Cuenta o exposición no soportada',
    register: 'Registro de interpretación',
    line: 'Fila',
    section: 'Sección',
    reason: 'Tratamiento',
    source: 'Campos originales',
    status: 'Estado',
    identities: 'Identidad de instrumentos',
    INTERPRETED: 'Interpretada',
    AGGREGATE: 'Subtotal o agregado',
    DUPLICATE: 'Duplicado',
    UNSUPPORTED_INSTRUMENT: 'Instrumento incompatible',
    UNSUPPORTED_MOVEMENT: 'Movimiento no soportado',
    PENDING: 'Información pendiente',
    ERROR: 'Error de interpretación',
    next: 'Siguiente',
    previous: 'Anterior',
    format: 'Formato',
    local: 'Los campos del extracto se consultan en esta pestaña.',
    original: 'Identidad del proveedor',
    assetClass: 'Clase',
    currency: 'Moneda',
    exchange: 'Mercado',
    adjust: 'Partidas declaradas',
    blocking: 'Filas pendientes de composición',
    empty: 'Sin identificar',
  },
  en: {
    title: 'Net asset reconciliation',
    concept: 'Item',
    amount: 'Value',
    positions: 'Positions',
    cash: 'Cash',
    other: 'Other items',
    liabilities: 'Liabilities',
    reconstructed: 'Reconstructed net assets',
    declared: 'Declared NAV',
    difference: 'Outstanding difference',
    relative: 'Difference relative to NAV',
    tolerance: 'Reconciliation tolerance',
    threshold: 'Tolerance reflects source rounding and currency precision.',
    RECONCILED: 'Reconciled within tolerance',
    DIFFERENCE: 'Outstanding difference',
    NAV_UNAVAILABLE: 'NAV unavailable',
    INSUFFICIENT: 'Insufficient information',
    UNSUPPORTED: 'Unsupported account or exposure',
    register: 'Interpretation register',
    line: 'Row',
    section: 'Section',
    reason: 'Treatment',
    source: 'Original fields',
    status: 'Status',
    identities: 'Instrument identity',
    INTERPRETED: 'Interpreted',
    AGGREGATE: 'Subtotal or aggregate',
    DUPLICATE: 'Duplicate',
    UNSUPPORTED_INSTRUMENT: 'Unsupported instrument',
    UNSUPPORTED_MOVEMENT: 'Unsupported movement',
    PENDING: 'Pending information',
    ERROR: 'Interpretation error',
    next: 'Next',
    previous: 'Previous',
    format: 'Format',
    local: 'Statement fields are available in this tab.',
    original: 'Original provider ID',
    assetClass: 'Class',
    currency: 'Currency',
    exchange: 'Exchange',
    adjust: 'Reported items',
    blocking: 'Outstanding composition rows',
    empty: 'Unidentified',
  },
} as const;
const classCopy = {
  es: {
    title: 'Conciliación por clase del bróker',
    declared: 'Declarado',
    actual: 'Reconstruido',
    difference: 'Diferencia',
    treatment: 'Alcance',
    lines: 'Filas de detalle',
    tolerance: 'Tolerancia',
    MATCH: 'Coincide',
    DIFFERENCE: 'Diferencia',
    DUPLICATE: 'Duplicado',
    AMBIGUOUS: 'Clasificación ambigua',
    INSUFFICIENT: 'Datos insuficientes',
    UNSUPPORTED: 'Clase sin correspondencia',
    independent: 'Subtotal',
    restricted: 'Subtotal delimitado',
    aggregate: 'Agregado',
    unclassified: 'Sin clasificar',
    source: 'Fila del subtotal',
    export: 'Descargar conciliación por clase CSV',
    missing: 'Filas sin contraste independiente de clase',
    unavailable: 'El extracto carece de subtotales de clase interpretables.',
    nav: 'Contraste del NAV',
    reference: 'Referencia',
    amount: 'Importe',
  },
  en: {
    title: 'Reconciliation by broker class',
    declared: 'Declared',
    actual: 'Reconstructed',
    difference: 'Difference',
    treatment: 'Scope',
    lines: 'Detail rows',
    tolerance: 'Tolerance',
    MATCH: 'Match',
    DIFFERENCE: 'Difference',
    DUPLICATE: 'Duplicate',
    AMBIGUOUS: 'Ambiguous classification',
    INSUFFICIENT: 'Insufficient data',
    UNSUPPORTED: 'Unmapped class',
    independent: 'Subtotal',
    restricted: 'Restricted subtotal',
    aggregate: 'Aggregate',
    unclassified: 'Unclassified',
    source: 'Subtotal row',
    export: 'Download class reconciliation CSV',
    missing: 'Rows without an independent class check',
    unavailable: 'The statement contains no interpretable class subtotals.',
    nav: 'NAV comparison',
    reference: 'Reference',
    amount: 'Amount',
  },
} as const;
const formats = {
  IBKR_ACTIVITY: 'IBKR Activity Statement',
  IBKR_FLEX_POSITIONS: 'IBKR Flex · positions',
  IBKR_FLEX_TRADES: 'IBKR Flex · trades',
  GENERIC_POSITIONS: 'CSV · positions',
  GENERIC_OPERATIONS: 'CSV · transactions',
  GENERIC_CSV: 'CSV',
} as const;
export type Reconciliation = ReturnType<typeof reconcileBroker>;
export function IntakeEvidence({
  locale,
  audit,
  nav,
  currency,
  asOf,
  sha256,
  synthetic,
  positions,
  operations,
  edits,
}: {
  locale: Locale;
  audit: BrokerAudit;
  nav: Reconciliation;
  currency: string;
  asOf: string;
  sha256: string;
  synthetic: boolean;
  positions: PositionInput[];
  operations: OperationInput[];
  edits: IntakeEdit[];
}) {
  const ct = classCopy[locale];
  const t = evidenceCopy[locale],
    format = createFormatters(locale);
  const [offset, setOffset] = useState(0);
  const [pendingOnly, setPendingOnly] = useState(false);
  const register = pendingOnly ? audit.rows.filter((row) => nav.blockingRows.includes(row.line)) : audit.rows;
  const page = Math.min(offset, Math.max(0, 25 * Math.floor((register.length - 1) / 25)));
  const numbers = [
    'positions',
    'cash',
    'other',
    'liabilities',
    'reconstructed',
    'declared',
    'difference',
  ] as const;
  const money = (n: number | null | undefined) =>
    typeof n === 'number' && Number.isFinite(n) ? format.visible(n) : '—';
  function saveTable(name: string, columns: string[], rows: Cell[][]) {
    const file = contextualCsv(
      name,
      columns,
      rows,
      undefined,
      {
        module: 'PORTFOLIO_INTAKE',
        nature: synthetic ? 'SYNTHETIC' : 'USER_LOCAL',
        currency,
        analysisDate: asOf,
        provenance: {
          format: audit.format,
          source_sha256: sha256,
          source: edits.length ? 'STATEMENT_WITH_USER_INPUT' : 'STATEMENT',
        },
        limitations: [nav.status, ...(edits.length ? ['USER_AMENDED_SOURCE'] : [])],
      },
      new Date().toISOString(),
    );
    const href = URL.createObjectURL(new Blob([file.content], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = href;
    a.download = file.filename;
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  function exportRows() {
    const interpreted = new Map<number, PositionInput | OperationInput>();
    for (const row of [...positions, ...operations]) if (row.sourceLine) interpreted.set(row.sourceLine, row);
    const adjustments = new Map(audit.adjustments.map((item) => [item.line, item]));
    const controls = new Map<number, typeof nav.classControls>();
    for (const control of nav.classControls) {
      const group = controls.get(control.line) ?? [];
      group.push(control);
      controls.set(control.line, group);
    }
    const repaired = new Set(nav.repairedLines),
      blocked = new Set(nav.blockingRows);
    const byLine = new Map<number, IntakeEdit[]>();
    for (const edit of edits) {
      if (edit.line === null) continue;
      const group = byLine.get(edit.line) ?? [];
      group.push(edit);
      byLine.set(edit.line, group);
    }
    saveTable(
      'pfl-row-register',
      [
        'row',
        'section',
        'scope',
        'original_status',
        'reason',
        'repaired',
        'pending_snapshot',
        'original_fields',
        'interpreted_fields',
        'instrument_identity',
        'user_amendments',
      ],
      audit.rows.map((row) => {
        const parsed = interpreted.get(row.line);
        let values: object | null = controls.get(row.line) ?? adjustments.get(row.line) ?? null;
        if (parsed) {
          const { raw, identity, sourceLine, ...fields } = parsed;
          void raw;
          void identity;
          void sourceLine;
          values = fields;
        } else if (row.reason === 'net') values = { nav: audit.nav, currency: audit.baseCurrency };
        return [
          row.line,
          row.section,
          row.scope,
          row.status,
          row.reason,
          repaired.has(row.line) ? 'YES' : 'NO',
          blocked.has(row.line) ? 'YES' : 'NO',
          JSON.stringify(row.raw),
          values === null ? null : JSON.stringify(values),
          parsed?.identity ? JSON.stringify(parsed.identity) : null,
          byLine.has(row.line) ? JSON.stringify(byLine.get(row.line)) : null,
        ];
      }),
    );
  }
  return (
    <div className="grid gap-3">
      <section className={overview} data-pfl-reconciliation="" data-status={nav.status}>
        <h3 className="font-semibold">{t.title}</h3>
        <p role="status" className="text-sm">
          {t[nav.status]}
        </p>
        <table className="my-2 w-full text-sm">
          <thead>
            <tr>
              <th className="text-left" scope="col">
                {t.concept}
              </th>
              <th className="text-right" scope="col">
                {t.amount} {currency}
              </th>
            </tr>
          </thead>
          <tbody>
            {numbers.map((key) => (
              <tr key={key} data-concept={key}>
                <th className="text-left font-normal" scope="row">
                  {t[key]}
                </th>
                <td
                  className="text-right tabular-nums"
                  data-value={nav[key] ?? ''}
                  title={nav[key] == null ? undefined : String(nav[key])}
                >
                  {money(nav[key])}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-sm">
          {t.relative} · {nav.relative == null ? '—' : format.visiblePct(nav.relative)}
        </p>
        <p className="text-sm">
          {t.tolerance} · {nav.tolerance == null ? '—' : format.precise(nav.tolerance)} {currency}.{' '}
          {t.threshold}
        </p>
        {(nav.classControls.length > 0 || audit.nav !== null) && (
          <details
            className="min-w-0"
            open={nav.classStatus === 'DIFFERENCE' || nav.classStatus === 'INSUFFICIENT'}
            data-pfl-class-controls=""
            data-status={nav.classStatus}
          >
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">{ct.title}</summary>
            <p className="text-sm">
              {ct.nav} · {t[nav.navStatus]}
            </p>
            {!nav.classControls.length && <p className="text-sm">{ct.unavailable}</p>}
            {nav.classControls.length > 0 && (
              <>
                <div role="region" aria-label={ct.title} tabIndex={0} className="max-w-full overflow-x-auto">
                  <table className="my-2 w-full text-sm">
                    <caption className="sr-only">{ct.title}</caption>
                    <thead>
                      <tr>
                        {[t.assetClass, ct.source, ct.declared, ct.actual, ct.difference, t.status].map(
                          (h) => (
                            <th key={h} className="px-2 text-left" scope="col">
                              {h}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {nav.classControls.map((c) => (
                        <tr
                          key={`${c.line}-${c.field}-${c.side}`}
                          data-line={c.line}
                          data-side={c.side}
                          data-status={c.status}
                        >
                          <th scope="row" className="px-2 text-left font-normal">
                            {c.label || t.empty} · {c.currency}
                            <small className="block">
                              {ct[c.kind]}
                              {c.symbol && ` · ${c.symbol}`}
                            </small>
                          </th>
                          <td className="px-2">
                            {c.section} · {c.line} · {c.field}
                            {c.detailLines.length > 0 && (
                              <small className="block">
                                {ct.lines} · {c.detailLines.join(', ')}
                              </small>
                            )}
                          </td>
                          {(
                            [
                              ['declared', c.declared],
                              ['reconstructed', c.actual],
                              ['difference', c.difference],
                            ] as const
                          ).map(([field, value]) => (
                            <td
                              key={field}
                              className="px-2 text-right tabular-nums"
                              data-pfl-class-field={field}
                              data-value={value ?? ''}
                              title={value === null ? undefined : String(value)}
                            >
                              {money(value)}
                            </td>
                          ))}
                          <td className="px-2">
                            {ct[c.status]}
                            {c.duplicateOf && ` · ${ct.reference} ${c.duplicateOf}`}
                            {c.tolerance !== null && (
                              <small className="block">
                                {ct.tolerance} · {format.precise(c.tolerance)} {c.currency}
                              </small>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button
                  type="button"
                  className={button}
                  data-pfl-class-export=""
                  onClick={() =>
                    saveTable(
                      'pfl-class-reconciliation',
                      [
                        'source_row',
                        'source_section',
                        'provider_label',
                        'scope',
                        'control_kind',
                        'unit',
                        'declared_raw',
                        'declared',
                        'reconstructed',
                        'difference',
                        'tolerance',
                        'status',
                        'detail_rows',
                        'duplicate_of',
                        'currency_scope',
                        'side',
                        'source_field',
                        'provider_symbol',
                        'conid',
                        'isin',
                        'exchange',
                      ],
                      nav.classControls.map((c) => [
                        c.line,
                        c.section,
                        c.label,
                        c.scope,
                        c.kind,
                        c.currency,
                        c.raw,
                        c.declared,
                        c.actual,
                        c.difference,
                        c.tolerance,
                        c.status,
                        c.detailLines.join('|'),
                        c.duplicateOf ?? null,
                        c.native ? 'NATIVE_CURRENCY' : 'BASE_CURRENCY',
                        c.side,
                        c.field,
                        c.symbol,
                        c.conid,
                        c.isin,
                        c.exchange,
                      ]),
                    )
                  }
                >
                  {ct.export}
                </button>
              </>
            )}
            {nav.uncoveredClassLines.length > 0 && (
              <p className="text-sm">
                {ct.missing} · {nav.uncoveredClassLines.map((l) => l || '—').join(', ')}
              </p>
            )}
          </details>
        )}
        {edits.length > 0 && (
          <details data-pfl-user-amendments="">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">
              {locale === 'es' ? 'Datos del extracto con aportes del usuario' : 'Statement with user input'} ·{' '}
              {edits.length}
            </summary>
            <p className="text-sm">
              {locale === 'es'
                ? 'La huella corresponde al archivo original. Los cambios siguientes pertenecen a esta sesión.'
                : 'The digest identifies the original file. The following edits belong to this session.'}
            </p>
            <ul className="text-sm">
              {edits.map((e, i) => (
                <li key={i}>
                  {t.line} {e.line ?? '—'} · {e.field} · {e.original ?? '—'} → {e.userValue ?? '—'}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className={button}
              onClick={() =>
                saveTable(
                  'pfl-user-amendments',
                  ['source_row', 'scope', 'field', 'original_value', 'user_value'],
                  edits.map((e) => [e.line, e.scope, e.field, e.original, e.userValue]),
                )
              }
            >
              {locale === 'es' ? 'Descargar cambios CSV' : 'Download changes CSV'}
            </button>
          </details>
        )}
        {audit.adjustments.length > 0 && (
          <details>
            <summary className="min-h-11 cursor-pointer py-2">{t.adjust}</summary>
            <ul className="list-disc pl-5 text-sm">
              {audit.adjustments.map((item) => (
                <li key={item.line}>
                  {item.label} · {money(item.value)} {currency} · {t.line} {item.line}
                </li>
              ))}
            </ul>
          </details>
        )}
        <button
          type="button"
          className={button + ' mt-2'}
          data-pfl-nav-export=""
          onClick={() =>
            saveTable(
              'pfl-nav-reconciliation',
              ['concept', 'value', 'unit', 'status'],
              [
                ...numbers.map((key) => [key, nav[key], currency, nav.status]),
                ['relative', nav.relative, 'fraction', nav.status],
                ['tolerance', nav.tolerance, currency, nav.status],
              ],
            )
          }
        >
          {locale === 'es' ? 'Descargar conciliación CSV' : 'Download reconciliation CSV'}
        </button>
        {nav.blockingRows.length > 0 && (
          <p className="mt-1 text-sm">
            {t.blocking} · {nav.blockingRows.join(', ')}
          </p>
        )}
      </section>
      <details className={overview} data-pfl-row-register="">
        <summary className="min-h-11 cursor-pointer py-2 font-semibold">
          {t.register} · {audit.rows.length}
        </summary>
        <p className="text-sm">
          {t.format} · {formats[audit.format]} · {t.local}
        </p>
        {nav.blockingRows.length > 0 && (
          <label className="my-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={pendingOnly}
              onChange={(event) => {
                setPendingOnly(event.target.checked);
                setOffset(0);
              }}
            />
            {t.blocking}
          </label>
        )}
        <ol className="divide-y divide-line text-sm">
          {register.slice(page, page + 25).map((row) => (
            <li key={row.line} className="py-2" data-line={row.line} data-status={row.status}>
              <strong>
                {t.line} {row.line}
              </strong>{' '}
              · {row.section} · {t[row.status]}
              <p>
                {brokerReason(row.reason, locale)}
                {nav.repairedLines.includes(row.line) && (
                  <strong>
                    {' '}
                    · {locale === 'es' ? 'Corregida en esta sesión' : 'Corrected in this session'}
                  </strong>
                )}
              </p>
              <details>
                <summary className="min-h-11 cursor-pointer py-2">
                  {t.source} · {row.line}
                </summary>
                <kbd className="block break-words whitespace-pre-wrap text-xs">{JSON.stringify(row.raw)}</kbd>
              </details>
            </li>
          ))}
        </ol>
        <button type="button" className={button} data-pfl-register-export="" onClick={exportRows}>
          {locale === 'es' ? 'Descargar registro completo CSV' : 'Download complete register CSV'}
        </button>
        {register.length > 25 && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              disabled={page === 0}
              onClick={() => setOffset(page - 25)}
            >
              {t.previous}
            </button>
            <button
              type="button"
              className={button}
              disabled={page + 25 >= register.length}
              onClick={() => setOffset(page + 25)}
            >
              {t.next}
            </button>
          </div>
        )}
      </details>
      {audit.identities.length > 0 && (
        <details className={overview} data-pfl-intake-identities="">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">
            {t.identities} · {audit.identities.length}
          </summary>
          <ul className="divide-y divide-line text-sm">
            {audit.identities.map((id, i) => (
              <li className="py-2" key={i}>
                <strong>{id.ticker || t.empty}</strong> · {id.currency || '—'} · {id.exchange || '—'} ·{' '}
                {id.assetClass || '—'}
                <p>
                  ConID {id.conid || '—'} · ISIN {id.isin || '—'} · {t.original} {id.providerId || '—'}
                </p>
                <p>
                  {id.provider} · × {id.multiplier || '—'}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
