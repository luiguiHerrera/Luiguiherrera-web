import { statisticalAssetUniverse } from './asset-universe.ts';
import { evaluateFreshness, lastDueProducerDay } from './operational-freshness.ts';

const approved = new Set(statisticalAssetUniverse.map(asset => asset.ticker));
export type PublicationCoverageInput = {
  revision?: string | null;
  publishedAt: string | null;
  producerRunId: number | null;
  summaries: readonly {ticker: string; historicalThroughDate?: string}[];
};

// Callers supply the publication identity obtained from the validated reader.
// A cancelled duplicate does not age an earlier authenticated observation.
export function inspectPublicationCoverage(publication: PublicationCoverageInput, nowUtc: string) {
  const {revision, publishedAt, producerRunId, summaries} = publication;
  const due = lastDueProducerDay(nowUtc);
  const day = publishedAt?.slice(0, 10);
  const dateVerified = !!(due && day && day >= due && publishedAt &&
    Date.parse(publishedAt) <= Date.parse(nowUtc) && revision?.match(/^[0-9a-f]{40}$/) &&
    Number.isSafeInteger(producerRunId) && Number(producerRunId) > 0);
  const unique = new Set(summaries.map(row => row.ticker));
  const universeComplete = summaries.length === approved.size && unique.size === approved.size &&
    summaries.every(row => approved.has(row.ticker));
  const affected = summaries.flatMap(asset => {
    const freshness = evaluateFreshness({ticker:asset.ticker, observedSession:asset.historicalThroughDate ?? null, nowUtc});
    if (freshness.status === 'current' || freshness.status === 'pending') return [];
    return [{ticker:asset.ticker, status:freshness.status, observedSession:freshness.observedSession, expectedSession:freshness.expectedSession}];
  });
  return {dateVerified, universeComplete, affected, sufficient:dateVerified && universeComplete && affected.length === 0};
}
