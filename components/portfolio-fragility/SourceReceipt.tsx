"use client";

import { useRef, useState } from 'react';
import type { Locale } from '@/lib/portfolio-fragility/format';
import { createFormatters } from '@/lib/portfolio-fragility/format';
import { inspectSourceReceipt, REGISTRY } from '@/lib/portfolio-fragility/source-receipt';
import { DataTable, ExportScope } from './LabVisuals';

const copy = {
  es: { title:'Históricos de seis ETF con PFL Python', help:'El colector local consulta SPY, QQQ, TLT, GLD, EWJ y FXI. Requiere el adaptador Python R1 de PFL con Yahoo y su entorno cualificado. Solo solicita estos seis instrumentos públicos.', download:'Descargar colector Python', open:'Abrir respuesta JSON del colector', bounds:'El periodo revisado termina el 30 de enero de 2026. Estos niveles de precio ajustado se inspeccionan por separado de las métricas que requieren retorno total.', error:'El archivo no supera las comprobaciones de identidad, calendario e integridad del perfil R1.', status:'Leyendo el archivo…', asset:'Activo', n:'Valoraciones', first:'Nivel inicial (USD)', last:'Nivel final (USD)', table:'Niveles ajustados declarados por la fuente' },
  en: { title:'Six ETF histories with PFL Python', help:'The local collector requests SPY, QQQ, TLT, GLD, EWJ and FXI. It requires the PFL R1 Python Yahoo adapter and its qualified environment. It requests only these six public instruments.', download:'Download Python collector', open:'Open the collector’s JSON response', bounds:'The reviewed period ends on January 30, 2026. These adjusted price levels can be inspected separately from metrics requiring total return.', error:'The file fails the R1 identity, calendar or integrity checks.', status:'Reading the file…', asset:'Asset', n:'Valuations', first:'Opening level (USD)', last:'Closing level (USD)', table:'Source-reported adjusted levels' },
} as const;
export function SourceReceipt({locale}: {locale:Locale}) {
  const [receipt,setReceipt] = useState<Awaited<ReturnType<typeof inspectSourceReceipt>> | null>(null);
  const [status,setStatus] = useState<'idle'|'loading'|'error'>('idle');
  const [synthetic,setSynthetic] = useState(false);
  const token=useRef(0);
  const t=copy[locale], format=createFormatters(locale);
  async function load(file?: File) {
    if (!file) return;
    const request=++token.current;
    setSynthetic(/synthetic|sint[eé]tic/i.test(file.name));
    setReceipt(null); setStatus('loading');
    try {
      if (file.size>2_000_000) throw new Error('size');
      const next=await inspectSourceReceipt(await file.text());
      if (request===token.current) { setReceipt(next);setStatus('idle'); }
    } catch { if (request===token.current) setStatus('error'); }
  }
  return <details className="space-y-2 rounded-md border border-line p-3 text-sm" data-pfl-source-receipt>
    <summary className="min-h-11 cursor-pointer py-2 font-semibold">{t.title}</summary>
    <p>{t.help}</p><p>{t.bounds}</p>
    <a download href="/pfl/collect_history.py" className="inline-flex min-h-11 items-center font-semibold text-petrol underline">{t.download}</a>
    <code className="block break-all">python collect_history.py --range MAX</code>
    <label className="block font-semibold">{t.open}<input className="block min-h-11 w-full min-w-0" type="file" accept=".json,application/json" onChange={event=>{void load(event.target.files?.[0]);event.target.value='';}} /></label>
    {status==='loading' && <p role="status">{t.status}</p>}{status==='error' && <p role="alert">{t.error}</p>}
    {receipt && <ExportScope.Provider value={{module:'LOCAL_SOURCE_INSPECTION',nature:synthetic ? 'SYNTHETIC' : 'USER_LOCAL',currency:'USD',basis:receipt.basis,frequency:'DAILY',trajectory:{start:receipt.start,end:receipt.end},provenance:{profile:receipt.profile,methodology:'pfl-methodology/1.1.0',authority_digest:receipt.method,registry:REGISTRY,file_sha256:receipt.fileHash},limitations:['SOURCE_INSPECTION_ONLY','REVIEW_END_2026-01-30']}}>
      <p>{receipt.start} → {receipt.end} · {receipt.basis}{synthetic ? ' · SYNTHETIC' : ''}</p>
      <DataTable title={t.table} columns={[t.asset,t.n,t.first,t.last]} rows={receipt.series.map(s=>[s.ticker,s.count,s.first,s.last])} locale={locale} formats={[undefined,undefined,format.visible,format.visible]} filename="pfl-local-source" />
    </ExportScope.Provider>}
  </details>;
}
