import 'server-only';
import {operationStatusTag} from '../operations/status-tag';
import {unstable_cache} from 'next/cache';
import snapshots from './capital-flows-published.json';
import ewj from './ewj-etf-flows-published.json';
import type {CapitalFlowAssetPreview} from './capital-flows-preview-types';
import {makeFlowEditionReader} from './read-flow-edition';
import {privateFlowStore} from './private-flow-store';
import {rollingFlowFallback} from './get-rolling-capital-flows';
import {CAPITAL_FLOWS_CACHE_TAG} from './get-published-capital-flows';

const read = makeFlowEditionReader(privateFlowStore, async id => {
  if (id === 'ewj') return ewj as CapitalFlowAssetPreview;
  if (id === 'eth') return (snapshots as CapitalFlowAssetPreview[]).find(m=>m.id===id)!;
  return rollingFlowFallback(id);
});
const readEdition = unstable_cache(read,['dashboard-readonly-flow-edition-v1'],
  {revalidate:86400,tags:[CAPITAL_FLOWS_CACHE_TAG,operationStatusTag("capital-flows")]});

export async function readPublishedFlow(id: CapitalFlowAssetPreview['id']) {
  const model = await readEdition(id);
  if (!model.cutoffDate || !model.sourceHash || model.lastRefreshError) return model;
  const {publishedOperationState} = await import('./public-operation-status');
  const state = await publishedOperationState('capital-flows', model.cutoffDate, model.sourceHash, id);
  return state === 'verified' || state === 'pending' ? model
    : {...model, lastRefreshError:'Latest scheduled check could not be verified'};
}
