import {createHash} from 'node:crypto';
import {flowIds} from '../operations/receipts.ts';
import type {FlowId, OperationalOutcome, OutcomeFacts} from '../operations/receipts';

type AssetReceipt = OutcomeFacts & {id:FlowId};
export interface FlowSelection {
  ids: readonly FlowId[];
  previousItems: readonly AssetReceipt[];
}

export async function collectFlowOutcomes(
  observe:(id:FlowId)=>Promise<OutcomeFacts>, selection?:FlowSelection,
): Promise<OperationalOutcome> {
  const ids = selection?.ids ?? flowIds;
  const previous = new Map(selection?.previousItems.map(item => [item.id,item]));
  if (selection && (!ids.length || new Set(ids).size !== ids.length || !ids.every(id => flowIds.includes(id)) ||
      selection.previousItems.length !== flowIds.length || !flowIds.every(id => previous.has(id)))) {
    return {status:'VERIFICATION_FAILED', error:'INTEGRITY'};
  }
  const attempted: AssetReceipt[] = await Promise.all(ids.map(async id => {
    try {
      return {id, ...await observe(id)};
    } catch {
      return {id, status:'VERIFICATION_FAILED' as const, error:'UNKNOWN' as const};
    }
  }));
  const fresh = new Map(attempted.map(item => [item.id,item]));
  // Unobserved members retain their original evidence; retryOf/retriedItems identifies its origin.
  const items = flowIds.map(id => fresh.get(id) ?? previous.get(id)!);
  const statuses = new Set(items.map(item => item.status));
  const healthy = items.every(item => item.status === 'PUBLISHED' || item.status === 'UNCHANGED');
  const didPublish = attempted.some(item => item.stages?.published === true);
  const status = healthy ? (didPublish ? 'PUBLISHED' : 'UNCHANGED') : statuses.size === 1 ? items[0].status :
    items.every(item => item.status === 'PENDING_SOURCE' || item.status === 'UNCHANGED' || (!fresh.has(item.id) && item.status === 'PUBLISHED'))
      ? 'PENDING_SOURCE' : 'PARTIAL';
  const stages = {
    sourceChecked:attempted.every(item => item.stages?.sourceChecked === true),
    acquired:attempted.every(item => item.stages?.acquired === true),
    validated:attempted.every(item => item.stages?.validated === true),
    persisted:attempted.every(item => item.stages?.persisted === true),
    published:didPublish,
    readBack:attempted.every(item => item.stages?.readBack === true),
  };
  const commonFloor = (dates:(string | null | undefined)[]) =>
    dates.every((date):date is string => !!date) ? dates.sort()[0] : null;
  const effectiveDate = commonFloor(items.map(item => item.effectiveDate));
  const previousDate = commonFloor(items.map(item => fresh.has(item.id) ? item.previousDate : item.effectiveDate));
  const dataHash = items.every(item => item.dataHash)
    ? createHash('sha256').update(JSON.stringify(items.map(item => [item.id,item.effectiveDate,item.dataHash]))).digest('hex') : null;
  return {status:status === 'RETAINED' && !effectiveDate ? 'PARTIAL' : status, previousDate, effectiveDate, dataHash, stages, items,
    error:healthy || status === 'PENDING_SOURCE' ? null : items.find(item => item.error)?.error ?? 'PARTIAL_SOURCE'};
}
