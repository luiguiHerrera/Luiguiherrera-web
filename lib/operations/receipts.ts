import {createHash} from 'node:crypto';

/** Operational evidence for dashboard producers. The underlying financial publication remains authoritative. */
export const operationProcesses = ['ofr-fsi', 'mcclellan', 'capital-flows', 'historical-risk', 'sector-models', 'cboe-vx'] as const;
export type ProcessId = typeof operationProcesses[number];
export const operationStatuses = ['PUBLISHED', 'UNCHANGED', 'PENDING_SOURCE', 'RETAINED', 'PARTIAL', 'FAILED',
  'MISSED', 'RUNNING', 'UNAVAILABLE', 'VERIFICATION_FAILED'] as const;
export type OperationStatus = typeof operationStatuses[number];
export type FinalStatus = Exclude<OperationStatus, 'RUNNING' | 'MISSED'>;
export const operationErrors = ['TRANSPORT', 'TIMEOUT', 'RATE_LIMIT', 'QUOTA', 'INVALID_DATA', 'IDENTITY', 'METHOD',
  'STALE', 'PARTIAL_SOURCE', 'STORAGE', 'CONFLICT', 'AUTHORIZATION', 'UNKNOWN', 'READER', 'INTEGRITY',
  'INTERRUPTED', 'CONFIGURATION', 'NOT_DUE'] as const;
export type OperationError = typeof operationErrors[number];
const stageNames = ['sourceChecked', 'acquired', 'validated', 'persisted', 'published', 'readBack'] as const;
export type OperationStages = Record<typeof stageNames[number], boolean | null>;
export const flowIds = ['sp500', 'gold', 'btc', 'eth', 'ewj'] as const;
export type FlowId = typeof flowIds[number];

export interface OutcomeFacts {
  status: FinalStatus;
  previousDate?: string | null;
  effectiveDate?: string | null;
  dataHash?: string | null;
  sourceRevision?: string | null;
  stages?: Partial<OperationStages>;
  error?: OperationError | null;
}
export interface OperationalOutcome extends OutcomeFacts {
  items?: Array<OutcomeFacts & { id: FlowId }>;
}
/** Canonical vehicle order, independent of the order in a selective attempt. */
export function flowEvidenceHash(items: readonly (OutcomeFacts & {id:FlowId})[]): string | null {
  const members = flowIds.map(id => items.find(item => item.id === id));
  if (!members.every(item => item?.dataHash && item.effectiveDate)) return null;
  const evidence = members.map(item => [item!.id,item!.effectiveDate,item!.dataHash]);
  return createHash('sha256').update(JSON.stringify(evidence)).digest('hex');
}
interface RecordedFacts extends Required<Omit<OutcomeFacts, 'status' | 'stages'>> {
  stages: OperationStages;
}
export interface OperationReceipt extends RecordedFacts {
  version: 1;
  process: ProcessId;
  runId: string;
  retryOf?: string;
  retriedItems?: FlowId[];
  commit: string | null;
  environment: 'production';
  trigger: 'authenticated-cron-request';
  schedulerClaim: boolean;
  source: string;
  scheduledDate: string;
  targetSession: string | null;
  startedAt: string;
  finishedAt: string | null;
  status: Exclude<OperationStatus, 'MISSED'>;
  items?: Array<RecordedFacts & { id: FlowId; status: FinalStatus }>;
}
export type RunResult = OperationReceipt & {receiptPersisted: boolean; duplicate: boolean};
export interface OperationJournal {
  version: 1;
  process: ProcessId;
  recent: OperationReceipt[];
  lastPublished: OperationReceipt | null;
  lastVerified: OperationReceipt | null;
  openIncident: OperationReceipt | null;
  recoveries: Array<{opened: OperationReceipt; recovered: OperationReceipt}>;
}
const sourceNames: Record<ProcessId, string> = {
  'ofr-fsi': 'OFR', mcclellan: 'DeanFI', 'capital-flows': 'ETF flow sources by vehicle',
  'historical-risk': 'Yahoo adjusted prices', 'sector-models': 'Alpha Vantage unadjusted daily close', 'cboe-vx':'Cboe CFE VX settlements',
};
export const processSources = Object.freeze(sourceNames);
export function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value + 'T00:00:00.000Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}
export function blankStages(): OperationStages {
  return {sourceChecked:null, acquired:null, validated:null, persisted:null, published:null, readBack:null};
}
export function statusHttpCode(status: OperationStatus): number {
  switch (status) {
    case 'PUBLISHED': case 'UNCHANGED': return 200;
    case 'PENDING_SOURCE': case 'RUNNING': return 202;
    default: return 503;
  }
}
function recordFacts(v: OutcomeFacts) {
  if (!operationStatuses.includes(v.status) || ['RUNNING', 'MISSED'].includes(v.status)
    || [v.previousDate, v.effectiveDate].some(date => date != null && !validDate(date))
    || v.dataHash != null && (typeof v.dataHash !== 'string' || !/^[a-f0-9]{64}$/.test(v.dataHash))
    || v.sourceRevision != null && (typeof v.sourceRevision !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(v.sourceRevision))
    || v.error != null && !operationErrors.includes(v.error)) throw new Error('Invalid operational evidence');
  const stages = blankStages();
  for (const key of stageNames) {
    const value = v.stages?.[key];
    if (value != null && typeof value !== 'boolean') throw new Error('Invalid stage');
    stages[key] = value ?? null;
  }
  if (v.status === 'PUBLISHED' && (!v.effectiveDate || !v.dataHash || v.error ||
      !stageNames.every(k => stages[k] === true))) {
    throw new Error('Publication is not evidenced');
  }
  if (v.status === 'UNCHANGED' && (!v.effectiveDate || !v.dataHash || v.error || stages.sourceChecked !== true ||
      stages.validated !== true || stages.readBack !== true || stages.published !== false)) throw new Error('Unchanged source not evidenced');
  if (v.status === 'RETAINED' && !v.effectiveDate) throw new Error('Retained cut missing');
  return {status:v.status, previousDate:v.previousDate ?? null, effectiveDate:v.effectiveDate ?? null,
    dataHash:v.dataHash ?? null, sourceRevision:v.sourceRevision ?? null, stages, error:v.error ?? null};
}
/** Copy only enumerated fields. No provider URLs, authorization headers, exception strings or user-agent values. */
export function recordedOutcome(v: OperationalOutcome, process: ProcessId, retriedItems?: readonly FlowId[]): RecordedFacts & {status:FinalStatus; items?:OperationReceipt['items']} {
  const facts = recordFacts(v);
  const flowSuccess = process === 'capital-flows' && (v.status === 'PUBLISHED' || v.status === 'UNCHANGED');
  const flowPending = process === 'capital-flows' && v.status === 'PENDING_SOURCE';
  if ((flowSuccess || flowPending) && v.items?.length !== flowIds.length) throw new Error('Flow set is incomplete');
  if (!v.items) return facts;
  if (process !== 'capital-flows' || !Array.isArray(v.items) || v.items.length > flowIds.length
      || new Set(v.items.map(x => x.id)).size !== v.items.length || !v.items.every(x => flowIds.includes(x.id))) {
    throw new Error('Invalid flow evidence');
  }
  const items = v.items.map(x => ({ id:x.id, ...recordFacts(x) }));
  if (flowPending && (facts.error && facts.error !== 'NOT_DUE' ||
      !items.some(item => item.status === 'PENDING_SOURCE') ||
      items.some(item => !['PUBLISHED','UNCHANGED','PENDING_SOURCE'].includes(item.status) ||
        item.status === 'PENDING_SOURCE' && item.error && item.error !== 'NOT_DUE'))) {
    throw new Error('Pending aggregate contradicts individual evidence');
  }
  const freshPublication = items.some(item => item.status === 'PUBLISHED' && (!retriedItems || retriedItems.includes(item.id)));
  if (flowSuccess && (!items.every(item => item.status === 'PUBLISHED' || item.status === 'UNCHANGED') ||
      (v.status === 'PUBLISHED') !== freshPublication ||
      facts.effectiveDate !== items.map(item => item.effectiveDate!).sort()[0] || facts.dataHash !== flowEvidenceHash(items))) {
    throw new Error('Successful flow aggregate contradicts individual evidence');
  }
  return {...facts, items};
}
// Minutes of the existing Vercel cron expressions, UTC. Sector models run within the risk slot.
const nominalMinute: Record<ProcessId, number> = {
  'ofr-fsi':17*60+15, mcclellan:23*60, 'capital-flows':7*60, 'historical-risk':23*60+15, 'sector-models':23*60+15, 'cboe-vx':23*60+15,
};
/** Hobby can invoke at any minute in the named hour, including before the scheduled minute. */
export function scheduledDateFor(process: ProcessId, started: Date): string {
  const hour = Math.floor(nominalMinute[process] / 60);
  return new Date(started.getTime() - (started.getUTCHours() < hour ? 86_400_000 : 0)).toISOString().slice(0,10);
}
// Accept the named hour and retain the existing grace through one hour after the nominal minute.
export function withinOperationSlot(process: ProcessId, scheduledDate: string, startedMs: number): boolean {
  const midnight = Date.parse(scheduledDate + 'T00:00:00Z');
  const minute = nominalMinute[process];
  const opens = midnight + Math.floor(minute / 60) * 3_600_000;
  const closes = midnight + (minute + 60) * 60_000;
  return startedMs >= opens && startedMs < closes;
}
