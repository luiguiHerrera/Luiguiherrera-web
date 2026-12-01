'use client';

import { useState } from 'react';
import { ledgerReturn, type AccountEvidence } from '@/lib/portfolio-fragility/account-performance';
import { readAmount } from '@/lib/portfolio-fragility/intake';
import { createFormatters, type Locale } from '@/lib/portfolio-fragility/format';
import { type ExportContext } from '@/lib/portfolio-fragility/export-csv';
import { DataTable, ExportScope } from './LabVisuals';

const copy = {
  es: {
    title: 'Rendimiento de la cuenta',
    broker: 'TWR del periodo declarado por IBKR',
    ledger: 'TWR reconstruida desde las operaciones',
    funding: 'Aportaciones netas',
    gain: 'Resultado del periodo',
    opening: 'Patrimonio inicial acreditado',
    final: 'Valor final',
    metric: 'Métrica',
    value: 'Valor',
    unit: 'Unidad',
    synthetic: 'Datos sintéticos',
    account: 'Cuenta',
    unknownAccount: 'Cuenta sin identificador en el extracto',
    before: 'Valor total de la cuenta inmediatamente antes del flujo',
    missing:
      'La TWR del periodo requiere valoraciones verificables antes de cada flujo. El valor cero debe corresponder al patrimonio real en ese instante.',
    interrupted: 'El capital se interrumpió. Cada tramo muestra su propia TWR.',
    periods: 'Tramos independientes de rendimiento',
    start: 'Inicio',
    end: 'Fin',
    reason: 'Cierre del tramo',
    TOTAL_LOSS: 'Pérdida total',
    FULL_WITHDRAWAL: 'Retirada total',
    PERIOD_END: 'Fin del periodo',
  },
  en: {
    title: 'Account performance',
    broker: 'Period TWR reported by IBKR',
    ledger: 'TWR reconstructed from transactions',
    funding: 'Net contributions',
    gain: 'Period gain or loss',
    opening: 'Documented opening value',
    final: 'Ending value',
    metric: 'Metric',
    value: 'Value',
    unit: 'Unit',
    synthetic: 'Synthetic data',
    account: 'Account',
    unknownAccount: 'No account identifier in the statement',
    before: 'Total account value immediately before the flow',
    missing:
      'Period TWR requires supported valuations before each flow. Zero must represent the actual account value at that instant.',
    interrupted: 'Invested capital was interrupted. Each segment has its own TWR.',
    periods: 'Independent performance periods',
    start: 'Start',
    end: 'End',
    reason: 'Period close',
    TOTAL_LOSS: 'Total loss',
    FULL_WITHDRAWAL: 'Full withdrawal',
    PERIOD_END: 'Period end',
  },
} as const;

export function AccountPerformance({
  evidence,
  locale,
  synthetic,
  origin,
  lineage,
}: {
  evidence: AccountEvidence;
  locale: Locale;
  synthetic: boolean;
  origin: string;
  lineage?: object;
}) {
  const t = copy[locale],
    f = createFormatters(locale);
  const [values, setValues] = useState<Record<number, string>>({});
  const flows =
    evidence.kind === 'COMPLETE_LEDGER'
      ? evidence.flows.slice(evidence.initialBalance === undefined ? 1 : 0)
      : [];
  const before = flows.map((_, i) => {
    const text = (values[i] ?? '').trim();
    // This field accepts one decimal separator and no grouping, including after a locale switch.
    return /^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(text) ? readAmount(text.replace(',', '.')) : null;
  });
  const result = evidence.kind === 'COMPLETE_LEDGER' ? ledgerReturn(evidence, before) : null;
  const fraction = evidence.kind === 'IBKR_TWR' ? evidence.fraction : result?.fraction;
  const percent = (x: number | null | undefined) => (x != null && Number.isFinite(x * 100) ? x * 100 : null);
  const rows: (string | number | null)[][] = [];
  if (result && evidence.kind === 'COMPLETE_LEDGER') {
    if (evidence.initialBalance !== undefined)
      rows.push([t.opening, evidence.initialBalance, evidence.currency]);
    rows.push(
      [t.funding, result.funding, evidence.currency],
      [t.final, evidence.endingValue, evidence.currency],
      [t.gain, result.gain, evidence.currency],
    );
  }
  rows.push([evidence.kind === 'IBKR_TWR' ? t.broker : t.ledger, percent(fraction), '%']);
  const scope: ExportContext = {
    module: 'ACCOUNT_PERFORMANCE',
    analysisDate: evidence.end,
    historyOrigin: evidence.kind === 'IBKR_TWR' ? 'IBKR_STATEMENT_REPORTED' : 'USER_RECONSTRUCTED_LEDGER',
    nature: synthetic ? 'SYNTHETIC' : 'USER_LOCAL',
    currency: evidence.currency,
    basis: evidence.kind,
    trajectory: { start: evidence.start, end: evidence.end },
    provenance: {
      origin,
      source:
        evidence.kind === 'IBKR_TWR' ? 'IBKR_ACTIVITY_STATEMENT_NET_ASSET_VALUE' : 'USER_TRANSACTION_LEDGER',
      account: evidence.kind === 'IBKR_TWR' ? (evidence.account ?? null) : null,
      portfolio: lineage,
    },
    valuation:
      evidence.kind === 'COMPLETE_LEDGER'
        ? {
            effective_analysis_date: evidence.end,
            opening: evidence.initialBalance ?? 0,
            ending: evidence.endingValue,
            external_flows: evidence.flows,
            pre_flow_nav: before,
            performance_segments: result?.periods,
          }
        : { effective_analysis_date: evidence.end, reported_fraction: evidence.fraction },
    limitations:
      evidence.kind === 'IBKR_TWR'
        ? ['BROKER_REPORTED_PERIOD_RETURN', ...(evidence.account ? [] : ['ACCOUNT_ID_ABSENT'])]
        : [
            evidence.initialBalance === undefined ? 'COMPLETE_FROM_ZERO' : 'DOCUMENTED_OPENING',
            'NO_INTERPOLATION',
            ...(fraction == null ? ['TWR_UNAVAILABLE'] : []),
          ],
  };
  return (
    <section
      data-pfl-account-performance
      className="space-y-2 rounded-md border border-line p-4"
      aria-labelledby="pfl-account-heading"
    >
      <h3 id="pfl-account-heading" className="font-semibold">
        {t.title}
      </h3>
      <p className="text-sm">
        {evidence.start} → {evidence.end} · {evidence.currency}
        {synthetic ? ' · ' + t.synthetic : ''}
        {evidence.kind === 'IBKR_TWR' &&
          ' · ' + (evidence.account ? t.account + ' ' + evidence.account : t.unknownAccount)}
      </p>
      {flows.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 text-sm">{t.before}</summary>
          <p className="text-sm">
            {locale === 'es'
              ? 'Introduce los decimales con punto o coma, sin separadores de miles.'
              : 'Enter decimals with a point or comma. Omit thousands separators.'}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {flows.map((flow, i) => (
              <label key={i} className="text-sm">
                {flow.date} {flow.time} {flow.timezone} · {f.visible(flow.amount)} {evidence.currency} · #
                {i + 1}
                <input
                  aria-label={t.before + ' ' + (i + 1)}
                  inputMode="decimal"
                  className="block min-h-11 w-full rounded border border-line px-2"
                  value={values[i] ?? ''}
                  onChange={(event) => setValues({ ...values, [i]: event.target.value })}
                />
              </label>
            ))}
          </div>
        </details>
      )}
      <ExportScope.Provider value={scope}>
        <DataTable
          title={t.title}
          columns={[t.metric, t.value, t.unit]}
          rows={rows}
          locale={locale}
          formats={[undefined, f.visible]}
          filename="pfl-account-performance"
        />
        {result?.periods && (
          <DataTable
            title={t.periods}
            columns={[t.start, t.end, 'TWR (%)', t.reason]}
            locale={locale}
            rows={result.periods.map((p) => [p.start, p.end, percent(p.fraction), t[p.closing]])}
            formats={[undefined, undefined, f.visible]}
            filename="pfl-account-periods"
          />
        )}
      </ExportScope.Provider>
      {result && result.fraction === null && (
        <p className="text-sm">{result.periods ? t.interrupted : t.missing}</p>
      )}
    </section>
  );
}
