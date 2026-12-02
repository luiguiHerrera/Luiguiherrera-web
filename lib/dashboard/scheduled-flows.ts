import 'server-only';
import {revalidatePath, revalidateTag} from 'next/cache';
import {executeHostedProcess, recoverHostedFlows} from '../operations/hosted';
import type {FlowId} from '../operations/receipts';
import {collectFlowOutcomes, type FlowSelection} from './capital-flow-operation';
import {latestClosedFlowSession} from './capital-flows-source.mjs';
import {observeEthFlow} from './get-eth-capital-flows';
import {observeEwjFlow} from './get-ewj-capital-flows';
import {CAPITAL_FLOWS_CACHE_TAG} from './get-published-capital-flows';
import {observeRollingFlow} from './get-rolling-capital-flows';

function observe(id: FlowId) {
  if (id === 'eth') return observeEthFlow();
  if (id === 'ewj') return observeEwjFlow();
  return observeRollingFlow(id);
}

async function checkFlows(selection?:FlowSelection) {
  const outcome = await collectFlowOutcomes(observe, selection);
  const wroteVerifiedData = outcome.items?.some(item => (!selection || selection.ids.includes(item.id)) &&
    item.stages?.persisted && item.stages.readBack);
  if (wroteVerifiedData) {
    try {
      revalidateTag(CAPITAL_FLOWS_CACHE_TAG, 'max');
      revalidatePath('/dashboard');
      revalidatePath('/en/dashboard');
    } catch {
      return {...outcome, status:'VERIFICATION_FAILED' as const, error:'READER' as const};
    }
  }
  return outcome;
}

export function runScheduledFlows(request:Request) {
  return executeHostedProcess('capital-flows', latestClosedFlowSession(), request, () => checkFlows());
}

export function recoverScheduledFlows(request:Request) {
  return recoverHostedFlows(request, (_started, previous, ids) => checkFlows({ids, previousItems:previous.items ?? []}));
}
