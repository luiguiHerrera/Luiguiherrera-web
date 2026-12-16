"use client";

import { useRef, useState } from 'react';
import { createFormatters, type Locale } from '@/lib/portfolio-fragility/format';
import { CATALOG_REVISION, HISTORY_CATALOG, R1_REGISTRY, matchCatalogIdentity, type CatalogMatchInput } from '@/lib/portfolio-fragility/history-catalog';
import { inspectSourceReceipt, receiptAtDate, type SourceReceiptEvidence } from '@/lib/portfolio-fragility/source-receipt';
import { DataTable, ExportScope } from './LabVisuals';

const copy = {
  es: {
    matched:'Cotización identificada en el extracto',unmatched:'Sin correspondencia acreditada en este catálogo',catalog:'Otros perfiles revisados · Yahoo, Coinbase y efectivo', title:'Inspeccionar un archivo local del colector PFL',
    privacy:'Este catálogo es el mismo para todas las carteras. La página no consulta símbolos a proveedores.',
    etf:'Los seis ETF tienen una revisión local de niveles ajustados hasta el 30 de enero de 2026. Yahoo restringe su redistribución. El laboratorio requiere niveles de retorno total.',
    crypto:'BTC y ETH tienen un contrato independiente para contado en USD y cierres diarios UTC. El calendario de siete días y la licencia de Coinbase impiden incorporarlos a este laboratorio.',
    cash:'El efectivo mantiene su peso. Una serie constante requiere declarar efectivo sin remuneración en la moneda de informe y disponer del calendario de las demás posiciones.',
    cols:['Instrumento','Identidad','Fuente','Moneda','Base','Calendario','Cobertura revisada','Estado'],
    gate:{SOURCE_INSPECTION_ONLY:'Solo inspección local',CALENDAR_AND_LICENSE_BLOCKED:'Calendario y licencia incompatibles',CASH_ASSUMPTION_REQUIRED:'Requiere hipótesis explícita'},
    unknown:'Sin serie pública',model:'Hipótesis del usuario',currency:'Moneda de informe', cashGrid:'Rejilla de las posiciones activas',
    acquired:'Adquisición declarada (UTC)', local:'Archivo aportado por el usuario. Las huellas coinciden con su contenido. El origen financiero está sin autenticar.',
    controlled:'El archivo completo coincide con una captura local de investigación registrada. Su base ajustada está disponible para inspección.',
    synthetic:'Datos sintéticos', open:'Abrir respuesta JSON del colector', download:'Descargar el colector R1 para un entorno autorizado',
    help:'Si ya dispones de un archivo R1 autorizado, puedes abrirlo aquí directamente. La tabla muestra únicamente las observaciones hasta la fecha de análisis.',
    rights:'La ejecución del colector requiere la autorización del proveedor para la adquisición automatizada y el entorno Python R1.',
    vintage:'Las revisiones recibidas después del corte pueden diferir de los datos que se conocían entonces.',
    error:'No se pudo validar la identidad, el calendario, la fecha de adquisición o la integridad del archivo.',loading:'Verificando el archivo…',
    table:'Niveles ajustados declarados por la fuente', asset:'Instrumento', n:'Valoraciones hasta el corte', start:'Primera fecha', end:'Última fecha',
    first:'Nivel inicial (USD)',last:'Nivel final (USD)',date:'Fecha de análisis', none:'Sin fecha declarada',capture:'Última observación del archivo',
    clear:'Quitar el archivo', termsYahoo:'Condiciones de Yahoo Finance', termsCrypto:'Condiciones de Coinbase',revision:'Revisión del catálogo',
  },
  en: {
    matched:'Statement listing identified',unmatched:'No documented listing match in this catalog',catalog:'Other reviewed profiles · Yahoo, Coinbase and cash',title:'Inspect a local PFL collector file',
    privacy:'Every portfolio uses the same catalog. This page sends no instrument queries to providers.',
    etf:'The six ETFs have a local adjusted-level review through January 30, 2026. Yahoo restricts redistribution. The lab requires total-return levels.',
    crypto:'BTC and ETH have a separate contract for USD spot and daily UTC closes. The seven-day calendar and Coinbase license prevent admission to this lab.',
    cash:'Cash retains its weight. A flat series requires an explicit declaration of unremunerated cash in the reporting currency and the calendar of the remaining holdings.',
    cols:['Instrument','Identity','Source','Currency','Basis','Calendar','Reviewed coverage','Status'],
    gate:{SOURCE_INSPECTION_ONLY:'Local inspection only',CALENDAR_AND_LICENSE_BLOCKED:'Incompatible calendar and license',CASH_ASSUMPTION_REQUIRED:'Explicit assumption required'},
    unknown:'No public series',model:'User assumption',currency:'Reporting currency',cashGrid:'Active holdings grid',
    acquired:'Declared acquisition (UTC)',local:'User-supplied file. Its hashes agree with its contents. Its financial origin is unverified.',
    controlled:'The entire file matches a recorded local research capture. Its adjusted basis is available for inspection.',
    synthetic:'Synthetic data',open:'Open the collector’s JSON response',download:'Download the R1 collector for an authorized environment',
    help:'Open an authorized R1 file directly here. Only observations through the analysis date appear in the table.',
    rights:'Running the collector requires provider permission for automated acquisition and the R1 Python environment.',
    vintage:'Revisions received after the cutoff may differ from the data known at that time.',
    error:'The file failed identity, calendar, acquisition date or integrity checks.',loading:'Validating file…',table:'Source-reported adjusted levels',
    asset:'Instrument',n:'Valuations through cutoff',start:'First date',end:'Last date',first:'Opening level (USD)',last:'Closing level (USD)',
    date:'Analysis date',none:'Date not declared',capture:'Last observation in file',clear:'Remove file',
    termsYahoo:'Yahoo Finance terms',termsCrypto:'Coinbase terms',revision:'Catalog review',
  },
} as const;

export function SourceReceipt({locale,analysisDate,identities=[]}: {locale:Locale; analysisDate?:string|null; identities?:readonly CatalogMatchInput[]}) {
  const [receipt,setReceipt] = useState<SourceReceiptEvidence|null>(null);
  const [status,setStatus] = useState<'idle'|'loading'|'error'>('idle');
  const [synthetic,setSynthetic] = useState(false);
  const [importedAt,setImportedAt]=useState<string|null>(null);
  const token=useRef(0);
  const t=copy[locale], format=createFormatters(locale);
  const matched=new Set<string>(), unmatched=new Set<string>();
  for (const id of identities) {
    const row=matchCatalogIdentity(id);
    if (row) matched.add(row.id);
    else if (id.ticker) unmatched.add(id.ticker);
  }
  async function load(file?: File) {
    if (!file) return;
    const request=++token.current;
    setReceipt(null); setStatus('loading');
    try {
      if (file.size>2_000_000) throw new Error('size');
      const next=await inspectSourceReceipt(await file.arrayBuffer());
      if (request===token.current) {
        setReceipt(next);setStatus('idle');setImportedAt(new Date().toISOString());
        setSynthetic(next.synthetic || /synthetic|sint[eé]tic/i.test(file.name));
      }
    } catch { if (request===token.current) setStatus('error'); }
  }
  const clipped=receipt && receiptAtDate(receipt,analysisDate);
  const trust=synthetic?'SYNTHETIC':receipt?.controlledCapture?'REVIEWED_CAPTURE_MATCH':'USER_DECLARED';
  const afterCutoff=analysisDate && clipped?.some(row=>row.acquired && row.acquired.slice(0,10)>analysisDate);
  return <>
    <details className="space-y-2 rounded-md border border-line p-3 text-sm" data-pfl-catalog>
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">{t.catalog}</summary>
      <p>{t.privacy} {t.revision} · {CATALOG_REVISION}</p>
      <div className="max-w-full overflow-x-auto" role="region" aria-label={t.catalog} tabIndex={0}>
        <table className="w-full border-collapse text-left text-xs" aria-label={t.catalog}>
          <thead><tr>{t.cols.map(col=><th className="border-b border-line p-2" key={col} scope="col">{col}</th>)}</tr></thead>
          <tbody>{HISTORY_CATALOG.map(s=><tr key={s.id} data-pfl-catalog-id={s.ticker} data-pfl-catalog-state={s.gate}>
            <th className="border-b border-line p-2" scope="row">{s.ticker}{matched.has(s.id) && <span className="block font-normal">{t.matched}</span>}</th>
            {[s.isin ? s.isin+' · '+s.mic : s.id,s.source==='MODEL'?t.model:s.source,s.currency || t.currency,s.basis,
              s.calendar==='ACTIVE_ELIGIBLE_GRID'?t.cashGrid:s.calendar,s.first ? s.first+' → '+s.last : t.unknown,t.gate[s.gate]
            ].map((v,i)=><td key={i} className="border-b border-line p-2">{v}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      {!!unmatched.size && <p>{t.unmatched} · {[...unmatched].join(', ')}</p>}
      <p>{t.etf}</p><p>{t.crypto}</p><p>{t.cash}</p>
      <p><a className="inline-flex min-h-11 items-center underline" href="https://help.yahoo.com/kb/finance/article-exchanges-data-delays-sln2310.html" rel="noreferrer">{t.termsYahoo}</a>
        {' · '}<a className="inline-flex min-h-11 items-center underline" href="https://www.coinbase.com/legal/market_data" rel="noreferrer">{t.termsCrypto}</a></p>
    </details>
    <details className="space-y-2 rounded-md border border-line p-3 text-sm" data-pfl-source-receipt>
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">{t.title}</summary>
      <p>{t.help}</p>
      <label className="block font-semibold">{t.open}<input className="block min-h-11 w-full min-w-0" type="file" accept=".json,application/json" onChange={event=>{void load(event.target.files?.[0]);event.target.value='';}} /></label>
      <p>{t.rights} <a download href="/pfl/collect_history.py" className="inline-flex min-h-11 items-center font-semibold text-petrol underline">{t.download}</a></p>
      {status==='loading' && <p role="status">{t.loading}</p>}{status==='error' && <p role="alert">{t.error}</p>}
      {(receipt || status !== 'idle') && <button type="button" className="min-h-11 underline" onClick={()=>{++token.current;setReceipt(null);setStatus('idle');setSynthetic(false);}}>{t.clear}</button>}
      {receipt && clipped && <ExportScope.Provider value={{ module:'LOCAL_SOURCE_INSPECTION',nature:synthetic?'SYNTHETIC':'USER_LOCAL',
        analysisDate:analysisDate ?? null,historyOrigin:trust,seriesEvidence:clipped.map(s=>({id:s.identity.id,isin:s.identity.isin,
          ticker:s.ticker,mic:s.identity.mic,currency:s.identity.currency,basis:s.identity.basis,source:s.identity.source,calendar:s.identity.calendar,
          available_start:receipt.start,available_end:receipt.end,effective_start:s.start,effective_end:s.end,observations_used_for_inspection:s.count,
          source_acquired_utc:s.acquired,source_vintage:s.vintage,source_levels_sha256:s.priceHash,source_raw_sha256:s.rawHash})),
        currency:'USD',basis:receipt.basis,frequency:'DAILY',calendar:[...new Set(clipped.map(s=>s.identity.calendar))],
        trajectory:{start:clipped[0].start,end:clipped[0].end,valuations:clipped[0].count},
        valuation:{effective_analysis_date:analysisDate ?? null,latest_available_observation:receipt.end},
        provenance:{trust,profile:receipt.profile,methodology:'pfl-methodology/1.1.0',authority_digest:receipt.method,registry:R1_REGISTRY,
          file_sha256:receipt.fileHash,file_imported_utc:importedAt},
        limitations:['SOURCE_INSPECTION_ONLY','R1_SCOPE_END_2026-01-30',...(afterCutoff?['VINTAGE_AFTER_ANALYSIS_DATE']:[])]}}>
        <p data-pfl-receipt-trust={trust}>{synthetic?t.synthetic:receipt.controlledCapture?t.controlled:t.local}</p>
        <p>{t.date} · {analysisDate ?? t.none} · {t.capture} · {receipt.end} · {receipt.basis}</p>
        {afterCutoff && <p>{t.vintage}</p>}
        <DataTable title={t.table} columns={[t.asset,t.n,t.start,t.end,t.first,t.last,t.acquired]}
          rows={clipped.map(s=>[s.ticker,s.count,s.start,s.end,s.first,s.last,s.acquired])}
          locale={locale} formats={[undefined,undefined,undefined,undefined,format.visible,format.visible]} filename="pfl-local-source"/>
      </ExportScope.Provider>}
    </details>
  </>;
}
