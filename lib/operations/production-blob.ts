import { AsyncLocalStorage } from 'node:async_hooks';
import { get as blobGet, put as blobPut } from '@vercel/blob';
import { operationProcesses, type ProcessId } from './receipts.ts';

const writer = new AsyncLocalStorage<{ process: ProcessId; active: boolean }>();

export async function withProducerWrites<T>(processId: ProcessId, work: () => Promise<T>): Promise<T> {
  const grant = { process: processId, active: true };
  try {
    return await writer.run(grant, work);
  } finally {
    grant.active = false;
  }
}

function owner(path: string): ProcessId | undefined {
  for (const id of operationProcesses) {
    if (path === 'dashboard-operations/production/v1/' + id + '.json') return id;
  }
  const edition = /^dashboard-publication\/production\/(ofr-fsi|mcclellan|historical-risk)-v1\.json$/.exec(path);
  if (edition) return edition[1] as ProcessId;
  if (/^dashboard-flows\/production\/(eth|ewj|btc|gold|sp500)-history-v1\.json$/.test(path)) return 'capital-flows';
  if (path === 'dashboard-vx/production/last-valid-v1.json') return 'cboe-vx';
  if (path === 'dashboard-sectors/production/last-valid-v1.json' ||
      /^dashboard-sectors\/production\/acquisitions\/[a-f0-9]{64}\.json$/.test(path)) return 'sector-models';
}

function hostedRuntime() {
  return process.env.VERCEL_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build';
}

export function productionBlobAccess(transport = { get: blobGet, put: blobPut }) {
  const get: typeof blobGet = async (path, options) => {
    if (!hostedRuntime()) return null;
    const id = owner(path);
    const grant = writer.getStore();
    if (!id || (path.includes('/acquisitions/') && !(grant?.active && grant.process === id))) {
      throw new Error('Private Blob read outside the allowed scope');
    }
    return transport.get(path, options);
  };
  const put: typeof blobPut = async (path, body, options) => {
    const grant = writer.getStore();
    if (!hostedRuntime() || !grant?.active || grant.process !== owner(path)) {
      throw new Error('Private Blob write outside the allowed scope');
    }
    return transport.put(path, body, options);
  };
  return { get, put };
}

export const { get, put } = productionBlobAccess();
