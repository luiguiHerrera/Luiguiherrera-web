import 'server-only';
import { getCache } from '@vercel/functions';
import snapshots from './capital-flows-published.json';
import type { CapitalFlowAssetPreview } from './capital-flows-preview-types';
import { CapitalFlowSourceError, fetchCapitalFlowSource } from './capital-flows-source.mjs';
import { createDurableFlowPublisher } from './durable-flow-publication.mjs';
import { privateFlowStore } from './private-flow-store';
import { readPreviousSpyCut } from './spy-flow-publication.mjs';

type RollingFund = 'btc' | 'gold' | 'sp500';

const lastValidated = new Map<RollingFund, CapitalFlowAssetPreview>();
function newest(a: CapitalFlowAssetPreview, b?: CapitalFlowAssetPreview) {
  if (!b?.cutoffDate) return a;
  if (!a.cutoffDate || b.cutoffDate > a.cutoffDate) return b;
  if (b.cutoffDate === a.cutoffDate && Date.parse(b.retrievedAt ?? '') > Date.parse(a.retrievedAt ?? '')) return b;
  return a;
}

// A cold SPY installation may still have a validated cut in the former store.
// This read never writes to that store or substitutes an older cut for the seed.
export async function rollingFlowFallback(id: RollingFund, asOf = new Date().toISOString()) {
  const seed = (snapshots as CapitalFlowAssetPreview[]).find(model => model.id === id)!;
  const fallback = newest(seed, lastValidated.get(id));
  if (id !== 'sp500') return fallback;
  try {
    return newest(fallback, await readPreviousSpyCut(getCache({ namespace: 'luiguiherrera-spy-validated-cuts-v1' }), seed, asOf));
  } catch (error) {
    if (error instanceof Error && 'digest' in error) throw error;
    return fallback;
  }
}

// Persist the same 400 derived flows that may already be displayed. Neither raw
// issuer fields nor fund-level Bitcoin reports are present in the public model.
function publication(id: RollingFund) {
  const seed = (snapshots as CapitalFlowAssetPreview[]).find(model => model.id === id)!;
  return createDurableFlowPublisher({
    id, store: privateFlowStore(id), seed: { points: seed.points },
    initialPublication: asOf => rollingFlowFallback(id, asOf),
    fetchSource: () => fetchCapitalFlowSource(id, { minimumCutoffDate: seed.cutoffDate ?? undefined }),
    build: (_previous, feed) => {
      const model = feed as CapitalFlowAssetPreview;
      return { history: { points: model.points }, model };
    },
  });
}
const publications = { btc: publication('btc'), gold: publication('gold'), sp500: publication('sp500') };

export async function getRollingAutomaticModel(id: RollingFund, force = false) {
  try {
    const model = await publications[id](force);
    if (!model.lastRefreshError) lastValidated.set(id, newest(model, lastValidated.get(id)));
    return model;
  } catch (error) {
    if (error instanceof CapitalFlowSourceError || error instanceof TypeError || error instanceof Error && 'digest' in error) throw error;
    throw new CapitalFlowSourceError(`${id}: flow archive unavailable`, { cause: error });
  }
}

export const observeRollingFlow = (id: RollingFund) => publications[id].observe();
