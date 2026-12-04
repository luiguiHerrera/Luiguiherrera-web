import 'server-only';
import { unstable_cache } from 'next/cache';
import snapshot from './capital-flows-published.json';
import ewjSnapshot from './ewj-etf-flows-published.json';
import type { CapitalFlowAssetPreview } from './capital-flows-preview-types';
import { CAPITAL_FLOW_IDS, CapitalFlowSourceError, btcFlowRefreshStatus, overnightFlowAvailability } from './capital-flows-source.mjs';
import {getEthAutomaticModel} from './get-eth-capital-flows';
import {getEwjAutomaticModel} from './get-ewj-capital-flows';
import {getRollingAutomaticModel, rollingFlowFallback} from './get-rolling-capital-flows';
import {expectedEthFlowSession} from './eth-capital-flows-source.mjs';
import {createDevelopmentSourceCache} from './development-source-cache.mjs';

export const CAPITAL_FLOWS_CACHE_TAG = 'dashboard-capital-flows-automatic-v3-magnitude';
export const PUBLISHED_CAPITAL_FLOW_IDS = [...CAPITAL_FLOW_IDS, 'eth', 'ewj'];
function rollingFlow(id: string, force = false) {
  if (id !== 'gold' && id !== 'btc' && id !== 'sp500') throw new CapitalFlowSourceError('Unknown rolling flow asset');
  return getRollingAutomaticModel(id, force);
}
export const fetchUncachedCapitalFlow = (id:string) => id==='eth' ? getEthAutomaticModel(true)
  : id==='ewj' ? getEwjAutomaticModel(true) : rollingFlow(id, true);
// Separate entries: failure of one provider cannot prevent the other assets refreshing.
const getCachedRollingCapitalFlow = unstable_cache(
  (id: string) => rollingFlow(id),
  ['dashboard-rolling-flow-archive-v1'],
  { revalidate: process.env.NODE_ENV === 'development' ? false : 3600, tags: [CAPITAL_FLOWS_CACHE_TAG] },
);
const getCachedEthCapitalFlow = unstable_cache(
  () => getEthAutomaticModel(),
  ['dashboard-eth-capital-flows-durable-v5-strong-etag'],
  {revalidate:process.env.NODE_ENV === 'development' ? false : 3600,tags:[CAPITAL_FLOWS_CACHE_TAG]},
);
const getCachedEwjCapitalFlow = unstable_cache(
  () => getEwjAutomaticModel(),
  ['dashboard-ewj-capital-flows-durable-v2'],
  {revalidate:process.env.NODE_ENV === 'development' ? false : 86400,tags:[CAPITAL_FLOWS_CACHE_TAG]},
);
const readPersistentCapitalFlow = (id:string) => id==='sp500' ? rollingFlow(id) : id==='eth' ? getCachedEthCapitalFlow()
  : id==='ewj' ? getCachedEwjCapitalFlow() : getCachedRollingCapitalFlow(id);
const getDevelopmentCapitalFlow = createDevelopmentSourceCache({
  load: fetchUncachedCapitalFlow,
  readPrevious: readPersistentCapitalFlow,
  isSourceError: error => error instanceof CapitalFlowSourceError,
});
export async function getCachedCapitalFlow(id:string) {
  if (process.env.VERCEL_ENV === 'preview') {
    // Previews share the team's Blob allowance. Display a dated, bundled edition without opening a store.
    const model = id === 'ewj' ? ewjSnapshot as CapitalFlowAssetPreview
      : (snapshot as CapitalFlowAssetPreview[]).find(item => item.id === id);
    if (!model) throw new CapitalFlowSourceError('Unknown preview flow asset');
    return {...model, refreshMode:'snapshot' as const};
  }
  if (process.env.VERCEL_ENV === 'production') {
    const {readPublishedFlow} = await import('./published-flow-reader');
    return readPublishedFlow(id as CapitalFlowAssetPreview['id']);
  }
  return process.env.NODE_ENV === 'development' ? getDevelopmentCapitalFlow(id) : readPersistentCapitalFlow(id);
}

const publicRefreshError = 'Latest scheduled check could not be verified';

export async function getPublishedCapitalFlows(): Promise<CapitalFlowAssetPreview[]> {
  const asOf = new Date().toISOString();
  const availability = (model: CapitalFlowAssetPreview) => {
    if (model.id === 'btc') return {refreshStatus: btcFlowRefreshStatus(model.cutoffDate, asOf)};
    if (model.id === 'eth') return {refreshStatus: model.cutoffDate && model.cutoffDate >= expectedEthFlowSession(asOf) ? 'current' as const : 'delayed' as const};
    return overnightFlowAvailability(model.cutoffDate, asOf);
  };
  return Promise.all(PUBLISHED_CAPITAL_FLOW_IDS.map(async id => {
    try {
      const model = await getCachedCapitalFlow(id);
      const state = availability(model);
      return model.lastRefreshError
        ? { ...model, ...state, refreshStatus: 'unavailable' as const, lastRefreshError: publicRefreshError }
        : { ...model, ...state };
    } catch (error) {
      if (!(error instanceof CapitalFlowSourceError)) throw error;
      console.warn('[dashboard:capital-flows] Retained bundled validated cut', { asset: id });
      const fallback = id === 'ewj' ? ewjSnapshot as CapitalFlowAssetPreview
        : id === 'sp500' || id === 'gold' || id === 'btc' ? await rollingFlowFallback(id)
        : (snapshot as CapitalFlowAssetPreview[]).find(model => model.id === id)!;
      return { ...fallback, ...availability(fallback), refreshMode: 'automatic' as const, refreshStatus: 'unavailable' as const, lastRefreshError: publicRefreshError };
    }
  }));
}

