import type {CapitalFlowAssetPreview} from './capital-flows-preview-types';
import type {DurableFlowStore} from './durable-flow-publication.mjs';

// A dashboard read may use the last published bytes even if a source is late.
// It has no provider callback and never takes a writer lease.
export function makeFlowEditionReader(readStore:(id:CapitalFlowAssetPreview['id'])=>Pick<DurableFlowStore,'read'>,
  fallback:(id:CapitalFlowAssetPreview['id'])=>Promise<CapitalFlowAssetPreview>) {
  const last = new Map<CapitalFlowAssetPreview['id'],CapitalFlowAssetPreview>();
  return async (id:CapitalFlowAssetPreview['id']): Promise<CapitalFlowAssetPreview & {legacyFormat?:boolean}> => {
    try {
      const record = await readStore(id).read();
      const row = record?.value;
      const model = row?.model;
      const tail = model?.points?.at(-1);
      if (!row || row.schemaVersion !== 1 || row.id !== id || model?.id !== id || !tail?.complete ||
          tail.date !== model.cutoffDate || !Number.isFinite(tail.flow) || !/^[a-f0-9]{64}$/.test(model.sourceHash ?? '') ||
          !row.history?.points?.length || !Number.isFinite(Date.parse(row.checkedAt))) {
        throw new Error('Unverified flow archive');
      }
      const cached = last.get(id);
      if (cached?.cutoffDate && model.cutoffDate < cached.cutoffDate) throw new Error('Archived date regressed');
      last.set(id,model);
      return row.lastRefreshError ? {...model,lastRefreshError:'Latest source check retained this publication'}
        : {...model,legacyFormat:record?.legacyFormat === true};
    } catch {
      const prior = last.get(id) ?? await fallback(id);
      return {...prior,lastRefreshError:'Latest durable flow edition could not be verified'};
    }
  };
}
