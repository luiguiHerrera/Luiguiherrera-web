import {randomUUID} from 'node:crypto';
import {blankStages, flowIds, processSources, recordedOutcome, scheduledDateFor, validDate, withinOperationSlot} from './receipts.ts';
import type {FlowId, OperationError, OperationJournal, OperationReceipt, OperationalOutcome, ProcessId, RunResult} from './receipts.ts';

export const operationLeaseMs = 5 * 60_000;
const maxRecent = 40;
const maxRecoveries = 8;
const maxCasAttempts = 4;
const retryable = new Set<OperationError>(['TIMEOUT','TRANSPORT','STORAGE','INTERRUPTED','CONFLICT','READER']);
const healthy = (s: OperationReceipt['status']) => s === 'PUBLISHED' || s === 'UNCHANGED';
function incident(r:OperationReceipt) {
  return !healthy(r.status) && r.status !== 'PENDING_SOURCE' && r.status !== 'RUNNING';
}
// Both receipts must already have passed the financial evidence contract.
// Public language parity is assessed independently by the supervisor.
function recovers(opened:OperationReceipt, later:OperationReceipt):boolean {
  return incident(opened) && healthy(later.status) && !!later.effectiveDate &&
    later.runId !== opened.runId && !!opened.finishedAt && later.startedAt >= opened.finishedAt &&
    (!opened.schedulerClaim || later.schedulerClaim) &&
    [opened.effectiveDate, opened.targetSession, later.targetSession].every(
      floor => !floor || later.effectiveDate! >= floor);
}
export class JournalIntegrityError extends Error {}
function storageError(error:unknown):OperationError {
  return error instanceof JournalIntegrityError ? 'INTEGRITY' : 'STORAGE';
}
export interface OperationStore {
  read(process: ProcessId): Promise<{journal: OperationJournal; etag:string} | null>;
  write(process: ProcessId, journal: OperationJournal, etag:string | null): Promise<void>;
  isConflict(error:unknown): boolean;
}
interface RunOptions {
  store: OperationStore;
  process: ProcessId;
  targetSession: string | null;
  commit: string | null;
  schedulerClaim: boolean;
  now?: () => Date;
  newId?: () => string;
}
const freshJournal = (process:ProcessId): OperationJournal =>
  ({version:1, process, recent:[], lastPublished:null, lastVerified:null, openIncident:null, recoveries:[]});
function finiteInstant(value: string) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}
const factKeys = ['status','previousDate','effectiveDate','dataHash','sourceRevision','stages','error'];
const receiptKeys = [...factKeys,'version','process','runId','commit','environment','trigger','schedulerClaim',
  'source','scheduledDate','targetSession','startedAt','finishedAt','items','retryOf','retriedItems'];
function onlyKnown(object: unknown, allowed:readonly string[]) {
  return !!object && typeof object === 'object' && !Array.isArray(object) &&
    Object.keys(object).every(k=>allowed.includes(k));
}
function safeFacts(facts:unknown) {
  const keys=Object.keys(blankStages());
  if(!facts || typeof facts!=='object' || !('stages' in facts)) return false;
  const stages=facts.stages;
  return onlyKnown(stages,keys) && Object.keys(stages as object).length===keys.length;
}

export function isOperationJournal(value: unknown, process: ProcessId): value is OperationJournal {
  if (!value || typeof value !== 'object') return false;
  const j = value as OperationJournal;
  function valid(r: OperationReceipt): boolean {
    if (!onlyKnown(r,receiptKeys) || !safeFacts(r) || (r.items!==undefined && (!Array.isArray(r.items) || !r.items.every(
      i=>onlyKnown(i,[...factKeys,'id']) && safeFacts(i)))) || r.version !== 1 || r.process !== process || typeof r.runId !== 'string' ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(r.runId) || typeof r.commit !== 'string' || !/^[a-f0-9]{40}$/.test(r.commit) ||
      r.environment !== 'production' || r.trigger !== 'authenticated-cron-request' || typeof r.schedulerClaim !== 'boolean' ||
      r.source !== processSources[process] || !finiteInstant(r.startedAt) || !validDate(r.scheduledDate) ||
      (r.targetSession !== null && !validDate(r.targetSession))) return false;
    if (r.retryOf !== undefined || r.retriedItems !== undefined) {
      if (process !== 'capital-flows' || typeof r.retryOf !== 'string' || r.retryOf === r.runId ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(r.retryOf) || !Array.isArray(r.retriedItems) ||
        !r.retriedItems.length || r.retriedItems.length > flowIds.length ||
        new Set(r.retriedItems).size !== r.retriedItems.length || !r.retriedItems.every(id=>flowIds.includes(id))) return false;
    }
    if (r.status === 'RUNNING') return r.finishedAt === null && r.effectiveDate === null && r.error === null &&
      r.previousDate === null && r.dataHash === null && r.sourceRevision === null && !r.items &&
      !!r.stages && Object.entries(blankStages()).every(([k]) => r.stages[k as keyof typeof r.stages]===null);
    if (!r.finishedAt || !finiteInstant(r.finishedAt) || Date.parse(r.finishedAt)<Date.parse(r.startedAt)) return false;
    try { recordedOutcome({...r, status:r.status}, process, r.retriedItems); return true; } catch { return false; }
  }
  return onlyKnown(j,['version','process','recent','lastPublished','lastVerified','openIncident','recoveries']) && j.version === 1 && j.process === process && Array.isArray(j.recent) && j.recent.length <= maxRecent &&
    j.recent.every(valid) && new Set(j.recent.map(r=>r.runId)).size === j.recent.length &&
    j.recent.filter(r=>r.status==='RUNNING').length <= 1 &&
    (j.lastPublished===null || valid(j.lastPublished) && j.lastPublished.status==='PUBLISHED') &&
    (j.lastVerified===null || valid(j.lastVerified) && healthy(j.lastVerified.status)) &&
    (j.openIncident===null || valid(j.openIncident) && incident(j.openIncident)) &&
    Array.isArray(j.recoveries) && j.recoveries.length <= maxRecoveries &&
    j.recoveries.every(x => onlyKnown(x,['opened','recovered']) && valid(x.opened) && valid(x.recovered) && recovers(x.opened,x.recovered));
}
function remember(journal:OperationJournal, result:OperationReceipt): OperationJournal {
  const prior = journal.recent.findIndex(x=>x.runId===result.runId);
  const recent = [...journal.recent];
  if (prior===-1) recent.push(result);
  else recent[prior]=result;
  const next = {...journal,recent:recent.slice(-maxRecent)};
  if (result.status==='RUNNING' || result.status==='PENDING_SOURCE') return next;
  if (result.status==='PUBLISHED') next.lastPublished=result;
  if (healthy(result.status)) {
    next.lastVerified=result;
    if (next.openIncident && recovers(next.openIncident,result)) {
      next.recoveries=[...journal.recoveries,{opened:next.openIncident,recovered:result}].slice(-maxRecoveries);
      next.openIncident=null;
    }
  } else if (!next.openIncident) next.openIncident=result;
  return next;
}
export function makeInitialReceipt(options: Omit<RunOptions,'store'>): OperationReceipt {
  const started = (options.now ?? (()=>new Date()))();
  return {version:1,process:options.process,runId:(options.newId ?? randomUUID)(),commit:options.commit,
    environment:'production',trigger:'authenticated-cron-request',schedulerClaim:options.schedulerClaim,
    source:processSources[options.process],scheduledDate:scheduledDateFor(options.process,started),targetSession:options.targetSession,
    startedAt:started.toISOString(),finishedAt:null,status:'RUNNING',previousDate:null,effectiveDate:null,dataHash:null,
    sourceRevision:null,stages:blankStages(),error:null};
}
export function unverified(r:OperationReceipt, error:OperationError, at:Date): RunResult {
  return {...r,status:'VERIFICATION_FAILED',error,finishedAt:at.toISOString(),receiptPersisted:false,duplicate:false};
}
type Work = (started: OperationReceipt) => Promise<OperationalOutcome>;
export type FlowRecoveryWork = (started: OperationReceipt, previous: OperationReceipt, ids: readonly FlowId[]) => Promise<OperationalOutcome>;
type RecoveryOptions = { retryOf: string; work: FlowRecoveryWork };
const flowRetryErrors = new Set<OperationError>(['NOT_DUE','STALE','TIMEOUT','TRANSPORT','READER','STORAGE','INTERRUPTED','CONFLICT']);

function recoverableFlows(first: OperationReceipt): FlowId[] {
  if (first.process !== 'capital-flows' || !first.schedulerClaim || first.retryOf || !first.finishedAt ||
      healthy(first.status) || !first.items || first.items.length !== flowIds.length) return [];
  // The secondary invocation may repair only a real morning attempt.
  if (!withinOperationSlot('capital-flows', first.scheduledDate, Date.parse(first.startedAt))) return [];
  return first.items.filter(item => !healthy(item.status) && (
    item.error ? flowRetryErrors.has(item.error) : item.status === 'PENDING_SOURCE'
  )).map(item=>item.id);
}

export function runOperationalProcess(options:RunOptions, work:Work): Promise<RunResult> {
  return performOperation(options, work);
}
export function recoverOperationalFlows(options:RunOptions, retryOf:string, work:FlowRecoveryWork): Promise<RunResult|null> {
  return performOperation(options, null, {retryOf,work});
}
function performOperation(options:RunOptions, work:Work):Promise<RunResult>;
function performOperation(options:RunOptions, work:null, recovery:RecoveryOptions):Promise<RunResult|null>;
async function performOperation(options:RunOptions, work:Work|null, recovery?:RecoveryOptions):Promise<RunResult|null> {
  const {store,process}=options;
  const now=options.now??(()=>new Date());
  const started=makeInitialReceipt(options);
  if (!started.commit || !/^[a-f0-9]{40}$/.test(started.commit) ||
      started.targetSession!==null && !validDate(started.targetSession)) return unverified(started,'CONFIGURATION',now());

  // Acknowledge one start in durable storage before a single producer is allowed to contact its provider.
  let reserved=false;
  let previous: OperationReceipt | undefined;
  if (recovery) {
    const time = Date.parse(started.startedAt);
    if (process !== 'capital-flows' || !started.schedulerClaim || !withinOperationSlot('ofr-fsi', started.scheduledDate, time)) return null;
  }
  for(let n=0;n<maxCasAttempts && !reserved;n++) {
    try {
      const current=await store.read(process);
      let journal=current?.journal??freshJournal(process);
      if (recovery) {
        const attempts = journal.recent.filter(r=>r.scheduledDate===started.scheduledDate);
        const first = attempts[0];
        if (!first || first.runId !== recovery.retryOf) return null;
        const second = attempts[1];
        if (second) return second.retryOf === first.runId ? {...second,receiptPersisted:true,duplicate:true} : null;
        const eligible = recoverableFlows(first);
        if (!eligible.length || now().getTime()-Date.parse(first.finishedAt!)<operationLeaseMs) return null;
        previous = first;
        started.retryOf = first.runId;
        started.retriedItems = eligible;
        started.targetSession = first.targetSession;
      }
      const running=journal.recent.find(r=>r.status==='RUNNING');
      if (running) {
        if (now().getTime()-Date.parse(running.startedAt) < operationLeaseMs) {
          return {...running,receiptPersisted:true,duplicate:true};
        }
        // The producer might have committed separately before it died. A missing finish never certifies that write.
        journal=remember(journal,{...running,status:'VERIFICATION_FAILED',error:'INTERRUPTED',finishedAt:now().toISOString()});
      }
      const attempts=journal.recent.filter(r=>r.scheduledDate===started.scheduledDate);
      const last=attempts.at(-1);
      const canRetry=last?.error && retryable.has(last.error) && attempts.length<2 &&
        (last.error==='INTERRUPTED' || now().getTime()-Date.parse(last.finishedAt!)>=operationLeaseMs);
      if (!recovery && last && !canRetry) {
        if(running) await store.write(process,journal,current!.etag);
        return {...last,receiptPersisted:true,duplicate:true};
      }
      await store.write(process,remember(journal,started),current?.etag??null);
      const confirmation=await store.read(process);
      const claim=confirmation?.journal.recent.find(r=>r.runId===started.runId);
      if(!claim || JSON.stringify(claim)!==JSON.stringify(started)) return unverified(started,'STORAGE',now());
      reserved=true;
    } catch (error) {
      if(!store.isConflict(error)) return unverified(started,storageError(error),now());
    }
  }
  if(!reserved) return unverified(started,'CONFLICT',now());
  let facts: ReturnType<typeof recordedOutcome>;
  try {
    const value = recovery
      ? await recovery.work(started, previous!, [...started.retriedItems!])
      : await work!(started);
    try {
      facts=recordedOutcome(value,process,started.retriedItems);
      if (previous?.items && facts.items && started.retriedItems) {
        const {items:original}=recordedOutcome({status:'PARTIAL',items:previous.items},process);
        for (const before of original!) {
          if (started.retriedItems.includes(before.id)) continue;
          const after=facts.items.find(item=>item.id===before.id);
          if (JSON.stringify(before)!==JSON.stringify(after)) throw new Error('Unattempted flow evidence changed');
        }
      }
    }
    catch {facts=recordedOutcome({status:'VERIFICATION_FAILED',error:'INTEGRITY'},process);}
  } catch {
    // The adapter must classify known exceptions. Never log the exception message: it can contain a signed URL.
    facts=recordedOutcome({status:'FAILED',error:'UNKNOWN'},process);
  }
  const done:OperationReceipt={...started,...facts,finishedAt:now().toISOString()};
  for(let n=0;n<maxCasAttempts;n++) {
    try {
      const stored=await store.read(process);
      if(!stored || !stored.journal.recent.some(r=>r.runId===done.runId && r.status==='RUNNING')) {
        return unverified(done,'CONFLICT',now());
      }
      await store.write(process,remember(stored.journal,done),stored.etag);
      const verified=await store.read(process);
      const exact=verified?.journal.recent.find(r=>r.runId===done.runId);
      if(!exact || JSON.stringify(exact)!==JSON.stringify(done)) return unverified(done,'STORAGE',now());
      return {...done,receiptPersisted:true,duplicate:false};
    } catch(error) {
      if(!store.isConflict(error)) return unverified(done,storageError(error),now());
    }
  }
  return unverified(done,'CONFLICT',now());
}
