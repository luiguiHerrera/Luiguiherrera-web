import 'server-only';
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
export const readPublishedFlow = unstable_cache(read,['dashboard-readonly-flow-edition-v1'],
  {revalidate:3600,tags:[CAPITAL_FLOWS_CACHE_TAG]});
