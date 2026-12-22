import type { AssetStatRecord, StatisticalFrequency, StatisticalLevelsManifest, StatisticalWindow } from '@/lib/statistical-levels/types';
import { displayStatName, displayStatTicker } from '@/lib/statistical-levels/display';
import { extensionSample, frequencyName, number, percent, windowName } from '@/lib/statistical-levels/interpretation';
import { useEffect, useState } from 'react';
import { inspectPublicationCoverage } from '@/lib/statistical-levels/publication-coverage';
import { evaluateFreshness } from '@/lib/statistical-levels/operational-freshness';
import type { PublishedOperationalEvidence } from '@/lib/statistical-levels/published-data';

// Format only recorded dates. Never infer completion from today's calendar.
function recordedDate(value: string | null | undefined, locale: 'es' | 'en') {
  if (!value) return locale === 'es' ? 'No registrada' : 'Not recorded';
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (!Number.isFinite(date.getTime())) return locale === 'es' ? 'No registrada' : 'Not recorded';
  return new Intl.DateTimeFormat(locale === 'es' ? 'es-ES' : 'en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
    ...(value.length > 10 ? { hour: '2-digit', minute: '2-digit' } as const : {}),
  }).format(date) + (value.length > 10 ? ' UTC' : '');
}

type DatesProps = {
  asset: AssetStatRecord; frequency: StatisticalFrequency; manifest: StatisticalLevelsManifest; locale: 'es' | 'en';
  publication: PublishedOperationalEvidence; evaluatedAt: string; revision?: string;
};

// The first client render uses exactly the server clock. Thereafter an open tab ages
// the same committed observations, including after a background or sleeping tab returns.
function OperationalDates({ asset, frequency, manifest, locale, publication, revision, evaluatedAt }: DatesProps) {
  const [nowUtc, setNowUtc] = useState(evaluatedAt);
  useEffect(() => {
    const offset = Date.parse(evaluatedAt) - Date.now();
    const tick = () => { if (!document.hidden) setNowUtc(new Date(Date.now() + offset).toISOString()); };
    const timer = globalThis.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => { globalThis.clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, [evaluatedAt]);
  const en = locale === 'en';
  const daily = asset.dataAuthority ? asset.dataAuthority.lastCompletedObservation.daily : asset.frequencies.daily.lastDate;
  const observedSession = asset.status === 'unavailable' ? null : daily;
  const coveredAfterFailure = publication.producerFailureAt && !publication.readFailure &&
    manifest.summaries.find(row => row.ticker === asset.ticker)?.historicalThroughDate === observedSession &&
    inspectPublicationCoverage({revision, publishedAt:publication.publishedAt, producerRunId:publication.producerRunId, summaries:manifest.summaries}, nowUtc).sufficient;
  const freshness = evaluateFreshness({ticker: asset.ticker, observedSession, nowUtc,
    retained: Boolean(publication.readFailure || (publication.producerFailureAt && !coveredAfterFailure))});
  const labels = en ? {
    current: 'Up to date', pending: 'Awaiting the scheduled update', delayed: 'Delayed',
    retained: 'Previous release retained', unavailable: 'Unavailable', unassessed: 'Calendar not assessed',
  } : {
    current: 'Actualizado', pending: 'Pendiente de la actualización prevista', delayed: 'Retrasado',
    retained: 'Corte conservado', unavailable: 'No disponible', unassessed: 'Calendario sin evaluar',
  };
  const date = (value: string | null | undefined) => value
    ? <time dateTime={value}>{recordedDate(value, locale)}</time>
    : (en ? 'Not recorded' : 'Sin registro');
  const due = freshness.expectedSession;
  const next = freshness.latestClosedSession;
  const generated = manifest.baseline?.cutoff ?? manifest.snapshotGeneratedAt;
  return <div className="sl-data-dates" data-sl-ticker={asset.ticker} data-sl-freshness={freshness.status}>
    <p>{en ? 'Last completed daily session' : 'Último cierre diario'} <time data-sl-observed-session="" dateTime={observedSession ?? undefined}>{recordedDate(observedSession, locale)}</time></p>
    <p>{en ? 'Statistical close' : 'Cierre estadístico'} <span>{frequencyName(frequency, locale)}</span> <time data-sl-statistical-close="" dateTime={asset.frequencies[frequency].lastDate ?? undefined}>{recordedDate(asset.frequencies[frequency].lastDate, locale)}</time></p>
    <details className="sl-date-evidence"><summary>{en ? 'Dates and source' : 'Fechas y procedencia'}</summary>
      <dl>
        <dt>{en ? 'Update status' : 'Estado de actualización'}</dt><dd>{labels[freshness.status]}</dd>
        <dt>{en ? 'Session due for publication' : 'Sesión que ya debería estar publicada'}</dt><dd><time data-sl-expected-session="" dateTime={due ?? undefined}>{recordedDate(due, locale)}</time></dd>
        {(freshness.status === 'pending' || freshness.status === 'delayed') && <><dt>{en ? 'Publication deadline for the missing close' : 'Plazo de publicación del cierre pendiente'}</dt><dd>{date(freshness.publicationDueAt)}</dd></>}
        <dt>{en ? 'Snapshot generation (assigned UTC)' : 'Generación del conjunto (UTC asignada)'}</dt><dd>{date(generated)}</dd>
        <dt>{en ? 'Verified publication' : 'Publicación verificada'}</dt><dd>{date(publication.publishedAt)}</dd>
        <dt>{en ? 'Successful producer run for this release' : 'Ejecución satisfactoria de esta edición'}</dt><dd>{date(publication.producerCompletedAt)}</dd>
        {publication.producerFailureAt && <><dt>{en ? 'Later failed run' : 'Ejecución posterior fallida'}</dt><dd>{date(publication.producerFailureAt)}</dd></>}
        <dt>{en ? 'Acquisition for this instrument' : 'Adquisición de este instrumento'}</dt><dd>{en ? 'Time recorded in the private acquisition archive.' : 'Hora registrada en el archivo privado de adquisición.'}</dd>
        <dt>{en ? 'Last provider check' : 'Última comprobación del proveedor'}</dt><dd>{en ? 'Not included in this public release.' : 'No consta en esta edición pública.'}</dd>
      </dl>
    </details>
    {freshness.status !== 'current' && <p className="sl-freshness-note" role="status" data-sl-operational-notice="">
      <strong>{labels[freshness.status]}.</strong>{' '}
      {freshness.status === 'pending' && next && <>{en ? 'Latest closed session' : 'Última sesión cerrada'} {date(next)}.</>}
      {freshness.status === 'delayed' && due && <>{en ? 'Expected daily close' : 'Cierre diario esperado'} {date(due)}.</>}
      {freshness.status === 'retained' && (publication.readFailure
        ? (en ? 'An error occurred while reading or verifying a release.' : 'Se produjo un error al leer o verificar una publicación.')
        : (en ? 'A subsequent producer run failed.' : 'Falló una ejecución posterior del productor.'))}
      {freshness.status === 'unavailable' && (en ? 'A usable completed daily close is missing.' : 'Falta un cierre diario utilizable.')}
      {freshness.status === 'unassessed' && (en ? 'The expected session could not be established.' : 'No se pudo determinar la sesión esperada.')}
    </p>}
  </div>;
}

export function StatisticalOverview({ asset, frequency, window, manifest, locale, publication, revision, evaluatedAt }: DatesProps & {window: StatisticalWindow}) {
  const en = locale === 'en';
  const data = asset.frequencies[frequency];
  const metric = data.windows[window];
  const sample = extensionSample(metric, frequency);
  const observed = asset.currentMark?.date ?? asset.lastDate;
  const mark = asset.currentMark?.value ?? asset.lastClose;
  // These two values come from the SAME completed-frequency window.
  // The latest market mark is separately labeled and is never ranked here.
  const extension = metric.available ? metric.ma200Extension : null;
  const percentile = metric.available && sample >= 2 ? metric.ma200ExtensionPercentile : null;
  return <>
    <OperationalDates revision={revision} key={evaluatedAt} asset={asset} frequency={frequency} manifest={manifest} locale={locale} publication={publication} evaluatedAt={evaluatedAt} />
    <section className="sl-overview" aria-label={en ? 'Selected asset overview' : 'Resumen del activo seleccionado'}>
      <div className="sl-overview-asset"><strong>{displayStatTicker(asset.ticker)}</strong><span>{displayStatName(asset.ticker, asset.name)}</span></div>
      <dl className="sl-overview-metrics">
        <div><dt>{en ? 'Latest market mark' : 'Última marca de mercado'}</dt><dd>{number(mark, asset.ticker === 'BTCUSD' ? 0 : 2)}</dd><small>{en ? 'Observed' : 'Observada'} <time dateTime={observed ?? undefined}>{recordedDate(observed, locale)}</time></small></div>
        <div><dt>{en ? 'Extension vs.' : 'Extensión frente a'} {data.longMovingAverageKey}</dt><dd>{percent(extension)}</dd><small>{en ? 'At the statistical close' : 'Al cierre estadístico'} · {frequencyName(frequency, locale)}</small></div>
        <div className="sl-overview-rank"><dt>{en ? 'Extension percentile' : 'Percentil de extensión'}</dt><dd><span>{percentile !== null && Number.isFinite(percentile) ? `P${number(percentile, 1)}` : 'n/d'}</span></dd><small>{windowName(window, locale)} · {sample} {en ? 'observations' : 'observaciones'}</small></div>
      </dl>
    </section>
  </>;
}
