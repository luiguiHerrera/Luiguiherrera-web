import { validDate } from './receipts.ts';
import { sectorObservationDate } from '../dashboard/adapters/sector-data-core.ts';
import type { CapitalFlowAssetPreview } from '../dashboard/capital-flows-preview-types.ts';
import type { McClellanPreviewData } from '../dashboard/mcclellan-preview-types.ts';
import type { OfrFsiSnapshot } from '../dashboard/ofr-fsi.ts';
import type { HistoricalRiskMetrics } from '../dashboard/risk-metric-types.ts';
import type { QuantRiskData, VixSpotData, VixTermStructureData } from '../dashboard/types.ts';

export const flowKeys = ['sp500', 'gold', 'btc', 'eth', 'ewj'] as const;
export type ObservationKey = 'ofr-fsi' | 'mcclellan' | 'historical-risk' | 'sector-models' | 'cboe-vx' | typeof flowKeys[number];
export type PublicPoint = { date: string | null; hash: string | null; values: (number | null)[] };
type Spot = {date:string|null; level:number|null; status:'automated'|'delayed'|'unavailable'};
export type PublicObservations = Record<ObservationKey, PublicPoint>;
export type ObservedDashboard = PublicObservations & {vixSpot?:Spot};
export type Locale = 'es' | 'en';
type Projection = {
  locale: Locale;
  commit: string | null;
  observations: ObservedDashboard;
  vixSpot?: Spot;
};

const value = (n: unknown, digits: number) => typeof n === 'number' && Number.isFinite(n) ? Number(n.toFixed(digits)) : null;
const dateOnly = (d: unknown) => validDate(d) ? d : null;
const hashOnly = (h: unknown) => typeof h === 'string' && /^[a-f0-9]{64}$/.test(h) ? h : null;

/** Marker contains only dated public observations already supplied to the rendered modules. */
export function visibilityMarker(locale: Locale, commit: string | undefined, ofr: OfrFsiSnapshot | null | undefined,
  breadth: McClellanPreviewData | null | undefined, flows: CapitalFlowAssetPreview[],
  risk: HistoricalRiskMetrics, sector: QuantRiskData, vx?: VixTermStructureData | null,
  spot?: Pick<VixSpotData,'lastObservationDate'|'latestVix'|'dataStatus'> | null) {
  const last = ofr?.dataset.observations.at(-1), point = breadth?.points.at(-1);
  const individual = Object.fromEntries(flowKeys.map(key => {
    const item = flows.find(f => f.id === key);
    const latest = item?.points.at(-1);
    return [key, { date:dateOnly(item?.cutoffDate), hash:hashOnly(item?.sourceHash),
      values:[value(latest?.date === item?.cutoffDate ? latest?.flow : null, 2)] }];
  })) as Pick<PublicObservations, typeof flowKeys[number]>;
  const mark: Projection = { locale, commit: commit && /^[0-9a-f]{40}$/.test(commit) ? commit : null,
    vixSpot:{date:dateOnly(spot?.lastObservationDate),level:value(spot?.latestVix,2),
      status:spot?.dataStatus === 'automated' || spot?.dataStatus === 'delayed' ? spot.dataStatus : 'unavailable'},
    observations:{
    ...individual,
    'ofr-fsi':{date:dateOnly(last?.date), hash:hashOnly(ofr?.sourceHash), values:[value(last?.fsi,3)]},
    mcclellan:{date:dateOnly(breadth?.cutoffDate), hash:hashOnly(breadth?.publicationHash),
      values:[value(point?.oscillator,2),value(point?.summation,2)]},
    'historical-risk':{date:risk.spy.lastUpdated === risk.absorption.lastUpdated ? dateOnly(risk.spy.lastUpdated) : null,
      hash:hashOnly(risk.publicationHash), values:[value(risk.spy.var95,4),value(risk.spy.es95,4),value(risk.absorption.ratio,4)]},
    'cboe-vx':{date:dateOnly(vx?.settlementDate),hash:hashOnly(vx?.publicationHash),
      values:[value(vx?.m1m2SlopePct,4),value(vx?.m1m3SlopePct,4)]},
    'sector-models':{date:sectorObservationDate(sector.lastUpdated) ?? null, hash:hashOnly(sector.sectorPublicationHash),
      values:[value(sector.ewmaVolAnnualized,2),value(sector.garchVolForecast,2)]},
  }};
  return Buffer.from(JSON.stringify(mark)).toString('base64url');
}

export function readVisibilityMarker(html: string, locale: Locale, commit: string, inspectSpot = false): ObservedDashboard {
  const matches = [...html.matchAll(/\bdata-operations-observations="([a-zA-Z0-9_-]{1,8192})"/g)];
  if (matches.length !== 1) throw Error('VISIBILITY_MARKER');
  const marker = JSON.parse(Buffer.from(matches[0][1], 'base64url').toString('utf8')) as Projection;
  if (marker.locale !== locale || marker.commit !== commit) throw Error('VISIBILITY_IDENTITY');
  const lengths = {'ofr-fsi':1, mcclellan:2, 'historical-risk':3, 'sector-models':2, 'cboe-vx':2, sp500:1, gold:1, btc:1, eth:1, ewj:1};
  for (const [k,length] of Object.entries(lengths)) {
    const p = marker.observations[k as ObservationKey];
    if (!p || (p.date !== null && !validDate(p.date)) || (p.hash !== null && !hashOnly(p.hash))
      || !Array.isArray(p.values) || p.values.length !== length || !p.values.every(n => n === null || Number.isFinite(n))) {
      throw Error('INVALID_VISIBLE_OBSERVATION');
    }
  }
  // Spot has no producer receipt. Keep it independent of the release QA comparison and the seven process checks.
  delete marker.observations.vixSpot;
  const spot = marker.vixSpot;
  if (inspectSpot && spot && ['automated','delayed','unavailable'].includes(spot.status)
      && (spot.date === null || validDate(spot.date))
      && (spot.level === null || (Number.isFinite(spot.level) && spot.level >= 0))) {
    marker.observations.vixSpot = {date:spot.date,level:spot.level,status:spot.status};
  }
  return marker.observations;
}

/** Fixed public routes, no auth, no redirects and a bounded stream. Never calls a producer. */
export async function readPublicDashboard(locale: Locale, commit: string, request: typeof fetch = fetch) {
  const path = locale === 'en' ? '/en/dashboard' : '/dashboard';
  const response = await request('https://www.luiguiherrera.com' + path,
    {cache:'no-store', redirect:'error', signal:AbortSignal.timeout(48_000), headers:{Accept:'text/html'}});
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html') || !response.body) {
    await response.body?.cancel();
    throw Error('PUBLIC_READ_FAILED');
  }
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const row = await reader.read();
      if (row.done) break;
      length += row.value.length;
      if (length > 8 * 1024 * 1024) throw Error('PUBLIC_READ_SIZE');
      chunks.push(row.value);
    }
    return readVisibilityMarker(Buffer.concat(chunks).toString('utf8'), locale, commit, true);
  } finally { await reader.cancel().catch(() => undefined); }
}
