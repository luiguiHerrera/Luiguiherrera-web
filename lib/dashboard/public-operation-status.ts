import 'server-only';
import {unstable_cache} from 'next/cache';
import {readHostedJournal} from '../operations/hosted';
import type {FlowId, OperationReceipt, ProcessId} from '../operations/receipts';
import {operationStatusTag} from '../operations/status-tag';
import {hostedCacheLoader} from './hosted-cache-loader';

type Facts = Pick<OperationReceipt, 'status' | 'effectiveDate' | 'dataHash'>;
const facts = ({status,effectiveDate,dataHash}: Facts): Facts => ({status,effectiveDate,dataHash});

// Cache one small projection per process for both locales and all flow vehicles.
// Producers expire the tag after the final journal write, including failed attempts.
async function loadStatus(id: ProcessId) {
  if (process.env.NEXT_PHASE === 'phase-production-build') return null;
  const tag = operationStatusTag(id);
  const read = unstable_cache(hostedCacheLoader(async () => {
    const journal = await readHostedJournal(id);
    if (journal === null) return 'absent' as const;
    const latest = journal?.recent.at(-1);
    if (!latest) return null;
    return {
      latest: facts(latest),
      items: latest.items?.map(item => ({id:item.id,...facts(item)})),
      incident: !!journal?.openIncident,
      affected: journal?.openIncident?.items?.filter(item =>
        !['PUBLISHED','UNCHANGED','PENDING_SOURCE'].includes(item.status)).map(item => item.id) ?? [],
      incidentTarget: journal?.openIncident?.targetSession ?? null,
      unverifiableRun: latest.status === 'VERIFICATION_FAILED' && !latest.items?.some(item => item.status === 'VERIFICATION_FAILED'),
    };
  }), [tag, 'distinguish-absent-v2'], {tags:[tag], revalidate:86400});
  try { return await read(); }
  catch (error) {
    if (error instanceof Error && 'digest' in error) throw error;
    return null;
  }
}

// API route handlers and server rendering can request five vehicles in parallel.
// Share only the pending read here; Next owns the cross-request retention.
const inFlight = new Map<ProcessId, ReturnType<typeof loadStatus>>();
function readStatus(id: ProcessId) {
  const running = inFlight.get(id);
  if (running) return running;
  const reading = loadStatus(id).finally(() => inFlight.delete(id));
  inFlight.set(id, reading);
  return reading;
}

export async function publishedOperationState(id: ProcessId, date: string, hash: string, asset?: FlowId) {
  const projection = await readStatus(id);
  if (projection === 'absent') return id === 'capital-flows' && asset ? 'no-flow-journal' : 'unverified';
  const observed = asset ? projection?.items?.find(i => i.id === asset) : projection?.latest;
  if (!observed || observed.effectiveDate !== date || observed.dataHash !== hash) return 'unverified';
  if (projection?.unverifiableRun || !asset && projection?.incident) return 'retained';
  if (asset && projection?.affected.includes(asset) &&
      (observed.status === 'PENDING_SOURCE' || !projection.incidentTarget || date < projection.incidentTarget)) return 'retained';
  if (observed.status === 'PUBLISHED' || observed.status === 'UNCHANGED') return 'verified';
  if (observed.status === 'PENDING_SOURCE') return 'pending';
  return 'retained';
}
