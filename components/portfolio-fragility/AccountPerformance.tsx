"use client";

import { useState } from 'react';
import { ledgerReturn, type AccountEvidence } from '@/lib/portfolio-fragility/account-performance';
import { createFormatters, type Locale } from '@/lib/portfolio-fragility/format';
import { type ExportContext } from '@/lib/portfolio-fragility/export-csv';
import { DataTable, ExportScope } from './LabVisuals';

const copy = {
  es: { title:'Rendimiento de la cuenta', broker:'TWR del periodo declarado por IBKR', ledger:'TWR reconstruida desde las operaciones', funding:'Aportaciones netas', gain:'Resultado del periodo', final:'Valor final', metric:'Métrica', value:'Valor', unit:'Unidad', synthetic:'Datos sintéticos', before:'Valor total de la cuenta inmediatamente antes del flujo', missing:'Para calcular la TWR, introduce una valoración por cada flujo posterior al inicial. Una liquidación completa interrumpe el enlace entre periodos.' },
  en: { title:'Account performance', broker:'Period TWR reported by IBKR', ledger:'TWR reconstructed from transactions', funding:'Net contributions', gain:'Period gain or loss', final:'Ending value', metric:'Metric', value:'Value', unit:'Unit', synthetic:'Synthetic data', before:'Total account value immediately before the flow', missing:'To calculate TWR, enter a valuation for each flow after initial funding. A full liquidation breaks the link between periods.' },
} as const;

export function AccountPerformance({evidence,locale,synthetic,origin}: {evidence:AccountEvidence; locale:Locale; synthetic:boolean; origin:string}) {
  const t = copy[locale];
  const f = createFormatters(locale);
  const [values,setValues] = useState<Record<number,string>>({});
  const flows = evidence.kind === 'COMPLETE_LEDGER' ? evidence.flows.slice(1) : [];
  // Both decimal marks work across an in-session language switch. Grouping is not accepted.
  const before = flows.map((_,i) => {
    const text = (values[i] ?? '').trim().replace(',', '.');
    const value = Number(text);
    return /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(text) && Number.isFinite(value) ? value : null;
  });
  const result = evidence.kind === 'COMPLETE_LEDGER' ? ledgerReturn(evidence,before) : null;
  const fraction = evidence.kind === 'IBKR_TWR' ? evidence.fraction : result?.fraction;
  const rows: (string | number | null)[][] = [];
  if (result && evidence.kind === 'COMPLETE_LEDGER') rows.push([t.funding,result.funding,evidence.currency],[t.final,evidence.endingValue,evidence.currency],[t.gain,result.gain,evidence.currency]);
  rows.push([evidence.kind === 'IBKR_TWR' ? t.broker : t.ledger, fraction == null || !Number.isFinite(fraction*100) ? null : fraction*100,'%']);
  const scope:ExportContext = {
    module:'ACCOUNT_PERFORMANCE', nature:synthetic ? 'SYNTHETIC' : 'USER_LOCAL', currency:evidence.currency,
    basis:evidence.kind, trajectory:{start:evidence.start,end:evidence.end}, provenance:origin,
    valuation:evidence.kind === 'COMPLETE_LEDGER' ? {ending:evidence.endingValue,external_flows:evidence.flows,pre_flow_nav:before} : undefined,
    limitations: evidence.kind === 'IBKR_TWR' ? ['BROKER_REPORTED_PERIOD_RETURN'] : ['COMPLETE_FROM_ZERO','NO_INTERPOLATION',...(fraction == null ? ['TWR_UNAVAILABLE'] : [])],
  };
  return <section data-pfl-account-performance className="space-y-2 rounded-md border border-line p-4" aria-labelledby="pfl-account-heading">
    <h3 id="pfl-account-heading" className="font-semibold">{t.title}</h3>
    <p className="text-sm">{evidence.start} → {evidence.end} · {evidence.currency}{synthetic ? ' · ' + t.synthetic : ''}</p>
    {flows.length > 0 && <details><summary className="min-h-11 cursor-pointer py-2 text-sm">{t.before}</summary>
      <div className="grid gap-2 sm:grid-cols-2">{flows.map((flow,i) => <label key={i} className="text-sm">{flow.date} · {f.visible(flow.amount)} {evidence.currency} · #{i+2}
        <input aria-label={`${t.before} ${i+2} (${evidence.currency})`} inputMode="decimal" className="block min-h-11 w-full rounded border border-line px-2" value={values[i] ?? ''} onChange={event => setValues({...values,[i]:event.target.value})} />
      </label>)}</div></details>}
    <ExportScope.Provider value={scope}><DataTable title={t.title} columns={[t.metric,t.value,t.unit]} rows={rows} locale={locale} formats={[undefined,f.visible]} filename="pfl-account-performance" /></ExportScope.Provider>
    {result && result.fraction === null && <p className="text-sm">{t.missing}</p>}
  </section>;
}
