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
import {matchesHandoverEdition, readEthHandover, isDisputedEthArchive, retainedHandoverModel, reviewedFlowBackup} from './flow-handover';

const read = makeFlowEditionReader(privateFlowStore, async id => {
  if (id === 'ewj') return ewj as CapitalFlowAssetPreview;
  if (id === 'eth') return (snapshots as CapitalFlowAssetPreview[]).find(m=>m.id===id)!;
  return rollingFlowFallback(id);
});
const readEdition = unstable_cache(async (id: CapitalFlowAssetPreview['id']) => {
  const {legacyFormat, ...model} = await read(id);
  const legacy = legacyFormat === true;
  const disputed = legacy && isDisputedEthArchive(model);
  return {model:readEthHandover(model,legacy) ?? model, disputed,
    handover:legacy && (matchesHandoverEdition(model) || disputed)};
}, ['dashboard-readonly-flow-edition-v4'],
  {revalidate:86400,tags:[CAPITAL_FLOWS_CACHE_TAG,operationStatusTag("capital-flows")]});

export async function readPublishedFlow(id: CapitalFlowAssetPreview['id']) {
  const {model, handover, disputed} = await readEdition(id);
  if (model.lastRefreshError) return reviewedFlowBackup(model);
  if (!model.cutoffDate || !model.sourceHash) return model;
  const {publishedOperationState} = await import('./public-operation-status');
  const state = await publishedOperationState('capital-flows', model.cutoffDate, model.sourceHash, id);
  if (state === 'no-flow-journal' && handover) {
    return {...retainedHandoverModel(model), refreshMode:'snapshot' as const, operationStatus:'awaiting-first-receipt' as const};
  }
  return !disputed && (state === 'verified' || state === 'pending') ? model
    : {...model, lastRefreshError:'Latest scheduled check could not be verified'};
}
