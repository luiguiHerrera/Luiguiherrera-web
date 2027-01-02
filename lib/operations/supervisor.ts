import { expectedOfrObservation, ofrWithinReleaseWindow } from '../dashboard/operations-targets.ts';
import { isClosed, sessionDates } from '../research/mcclellan-core.mjs';
import { expectedEthFlowSession } from '../dashboard/eth-capital-flows-source.mjs';
import { btcFlowRefreshStatus, overnightFlowAvailability } from '../dashboard/capital-flows-source.mjs';
import { scheduledDateFor, type ProcessId, type OperationJournal, type OperationReceipt, type OperationStatus } from './receipts.ts';
import { flowKeys, type ObservationKey, type ObservedDashboard } from './supervisor-visible.ts';

const day = 86_400_000;
const hour = 3_600_000;
const firstPossibleStart = (slot: number) => Math.floor(slot/hour)*hour;
const minute = 60_000;
// Vercel may start a daily invocation anywhere within an hour. Runtime is bounded to five minutes.
const invocationWindow = 60 * minute, maximumRuntime = 5 * minute;
const slotTimes: Record<ProcessId,string> = {
  'mcclellan':'23:00', 'ofr-fsi':'17:15', 'capital-flows':'07:00', 'historical-risk':'23:15', 'sector-models':'23:15', 'cboe-vx':'23:15',
};
export type ReaderEvidence = { es: ObservedDashboard | null; en: ObservedDashboard | null };
export type CheckResult = {
  process: ProcessId | 'statistical-levels' | 'supervisor';
  status: OperationStatus;
  cause: string | null;
  expected: string | null;
  visible: string | null;
  impact: string;
  intervention: boolean;
  checks?: { openIncident: {runId:string; scheduledDate:string; status:OperationStatus; cause:string|null; affected:string[]} | null;
    deliveryIssues: string[];
    vehicles?: {id:string;status:OperationStatus;error:string|null;effectiveDate:string|null}[];
    executionClaim: boolean; runId: string | null; startedAt: string | null; finishedAt: string | null;
    producerStatus: OperationStatus | null; stages: OperationJournal['recent'][number]['stages'] | null;
    initialRunId: string | null; retryOf: string | null; retryStartedAt: string | null; manualReceipts: number; lateStartSeconds: number | null; nativeSchedulerIdentityVerified: false; visibleParity: boolean | null; visibleEdition: boolean | null; scheduledDate: string; attempts: number };
  affected?: string[];
};

export function plannedSlot(process: ProcessId, now: Date) {
  const start = Date.parse(scheduledDateFor(process, now) + 'T' + slotTimes[process] + ':00Z');
  const matured = now.getTime() >= start + invocationWindow + maximumRuntime ? start : start - day;
  return { latest: start, matured };
}

function target(process: ProcessId, slot: number) {
  const asOf = new Date(slot).toISOString();
  if (process === 'ofr-fsi') return expectedOfrObservation(asOf);
  for (let d=slot, n=0; n<14; n++,d-=day) {
    const date = new Date(d).toISOString().slice(0,10);
    if (isClosed(date,asOf)) return date;
  }
  throw Error('CALENDAR_UNAVAILABLE');
}

/** Observe the displayed VIX only. A market close is a reference, never a FRED publication deadline. */
export function inspectVixSpot(now: Date, {es,en}: ReaderEvidence) {
  const left=es?.vixSpot, right=en?.vixSpot;
  const parity=left && right ? left.date===right.date && left.level===right.level && left.status===right.status : null;
  const result={es:left?.date ?? null,en:right?.date ?? null,parity};
  let marketClose:string|null=null, gap:number|null=null;
  try {
    marketClose=target('historical-risk',now.getTime());
    if (parity && left?.date && isClosed(left.date,now.toISOString())) {
      gap=sessionDates(left.date,marketClose).length-1;
    }
  } catch { /* Missing calendar coverage is confined to this observation. */ }
  const status=parity===null ? 'UNVERIFIED' : !parity ? 'LOCALE_MISMATCH'
    : !left?.date || left.level===null || left.status==='unavailable' ? 'UNAVAILABLE'
    : gap===null ? 'UNVERIFIED' : left.status==='delayed' ? 'DELAYED' : gap ? 'BEHIND_CLOSE' : 'ALIGNED';
  return {...result,marketClose,gap,status};
}

export function operationalCheck(process: ProcessId, now: Date, enabledSince: Date,
  journal: OperationJournal | null | undefined, pages: ReaderEvidence): CheckResult {
  const times = plannedSlot(process, now);
  const recent = journal?.recent ?? [];
  const forSlot = (start:number) => recent.filter(r => r.trigger === 'authenticated-cron-request'
    && r.environment === 'production' && r.scheduledDate === new Date(start).toISOString().slice(0,10)
    && Date.parse(r.startedAt) >= firstPossibleStart(start) && Date.parse(r.startedAt) <= now.getTime());
  // A new execution supersedes a completed slot; an unstarted new slot cannot mask yesterday's missed run.
  const latest = forSlot(times.latest);
  const slot = latest.length ? times.latest : times.matured;
  const recorded = forSlot(slot);
  const attempts = recorded.filter(r => r.schedulerClaim);
  const primary = attempts.find(r => !r.retryOf);
  const receipt = primary && attempts.filter(r => !r.retryOf || r.retryOf === primary.runId).at(-1);
  const keys: ObservationKey[] = process === 'capital-flows' ? [...flowKeys] : [process];
  const visibleDates = keys.map(k => pages.es?.[k].date);
  const visible = visibleDates.every(d => typeof d === 'string') ? (visibleDates as string[]).sort()[0] : null;
  const failedVehicles = (r:OperationReceipt) => r.items?.filter(i =>
    !['PUBLISHED','UNCHANGED','PENDING_SOURCE'].includes(i.status)).map(i => i.id) ?? [];
  const incident = journal?.openIncident;
  const deliveryIssues:string[]=[];
  const parity = pages.es && pages.en ? keys.every(k => {
    const es=pages.es![k], en=pages.en![k];
    return es.date === en.date && es.hash === en.hash && JSON.stringify(es.values) === JSON.stringify(en.values);
  }) : null;
  if (parity===null) deliveryIssues.push('PUBLIC_READ_UNAVAILABLE');
  else if (!parity) deliveryIssues.push('LOCALE_MISMATCH');
  const checks: NonNullable<CheckResult['checks']> = {
    deliveryIssues,
    ...(process==='capital-flows' && receipt?.items ? {vehicles:receipt.items.map(({id,status,error,effectiveDate}) =>
      ({id,status,error,effectiveDate}))} : {}),
    openIncident:incident ? {runId:incident.runId,scheduledDate:incident.scheduledDate,status:incident.status,
      cause:incident.error,affected:failedVehicles(incident)} : null,
    executionClaim: !!primary, initialRunId:primary?.runId ?? null, retryOf:receipt?.retryOf ?? null,
    retryStartedAt:receipt?.retryOf ? receipt.startedAt : null, manualReceipts:recorded.length-attempts.length, runId: receipt?.runId ?? null, startedAt: receipt?.startedAt ?? null,
    finishedAt: receipt?.finishedAt ?? null, producerStatus:receipt?.status ?? null, stages:receipt?.stages ?? null,
    lateStartSeconds:primary ? Math.max(0, Math.floor((Date.parse(primary.startedAt) - firstPossibleStart(slot) - invocationWindow) / 1000)) : null,
    nativeSchedulerIdentityVerified:false, visibleParity:parity, visibleEdition:null, scheduledDate: new Date(slot).toISOString().slice(0,10), attempts:attempts.length,
  };
  const expected = target(process, slot);
  const result = (status:OperationStatus, cause:string|null, impact:string, intervention=false, affected?:string[]): CheckResult => {
    if (!intervention && incident && incident.runId !== receipt?.runId) {
      return {process,status:incident.status,cause:incident.error ?? 'PRODUCER_REPORTED_INCIDENT',expected,visible,
        impact:'An earlier producer incident still lacks verified recovery.',intervention:true,checks,affected:failedVehicles(incident)};
    }
    return {process,status,cause,expected,visible,impact,intervention,checks,...(affected?.length ? {affected} : {})};
  };
  if (journal === undefined) return result('VERIFICATION_FAILED','RECEIPT_STORE_UNREADABLE','Execution evidence could not be read.',true);
  if (slot < enabledSince.getTime() && !receipt) return result('PENDING_SOURCE','BEFORE_FIRST_SLOT','Awaiting first eligible scheduled run.');
  if (!primary && attempts.some(r => r.retryOf)) return result('VERIFICATION_FAILED','PRIMARY_EXECUTION_UNVERIFIED','A retry cannot establish the initial scheduled run.',true);
  if (!receipt && recorded.length) return result('VERIFICATION_FAILED','SCHEDULER_ORIGIN_UNVERIFIED','Only an authenticated manual or unclassified execution is recorded.',true);
  if (!receipt) return result('MISSED','NO_AUTHENTICATED_SCHEDULE_CLAIM','The expected execution was not recorded.',true);
  if (receipt.status === 'RUNNING') {
    return now.getTime() - Date.parse(receipt.startedAt) <= maximumRuntime
      ? result('RUNNING',null,'An authenticated invocation is still within its execution window.')
      : result('FAILED','INTERRUPTED','No terminal receipt arrived before the execution deadline.',true);
  }
  if (!receipt.finishedAt) return result('VERIFICATION_FAILED','INVALID_RECEIPT','Terminal receipt has no completion time.',true);
  const mismatches: string[] = [], missing: string[] = [], stale: string[] = [];
  if (pages.es && pages.en) {
    for (const k of keys) {
      const pub = pages.es[k];
      const fact = process === 'capital-flows' ? receipt.items?.find(i => i.id === k) : receipt;
      if (!fact || !pub.date || pub.values.some(n => n === null)) { missing.push(k); continue; }
      if (fact.effectiveDate && pub.date < fact.effectiveDate) mismatches.push(k);
      // A newer date proves neither equality nor loss; a subsequent edition may legitimately have superseded the receipt.
      else if (pub.date !== fact.effectiveDate || !fact.dataHash || !pub.hash) missing.push(k);
      else if (pub.hash !== fact.dataHash) mismatches.push(k);
      if (pub.date < expected) {
        const observedAt = now.toISOString();
        if (k === 'ofr-fsi') {
          if (!ofrWithinReleaseWindow(pub.date,observedAt)) stale.push(k);
        } else if (k === 'btc') {
          if (btcFlowRefreshStatus(pub.date,observedAt) === 'delayed') stale.push(k);
        } else if (k === 'eth') {
          if (pub.date < expectedEthFlowSession(observedAt)) stale.push(k);
        } else if (overnightFlowAvailability(pub.date,observedAt).refreshStatus === 'delayed') stale.push(k);
      }
    }
    checks.visibleEdition = mismatches.length ? false : missing.length ? null : true;
    if (mismatches.length) deliveryIssues.push('PUBLIC_EDITION_MISMATCH');
    if (missing.length) deliveryIssues.push('PUBLIC_EDITION_UNPROVEN');
    if (stale.length) deliveryIssues.push('STALE');
  }
  if (!['PUBLISHED','UNCHANGED','PENDING_SOURCE'].includes(receipt.status)) {
    return result(receipt.status,receipt.error ?? 'PRODUCER_REPORTED_INCIDENT','See the last visible date and producer stages.',
      receipt.error !== 'NOT_DUE',failedVehicles(receipt));
  }
  if (!pages.es || !pages.en) return result('VERIFICATION_FAILED','PUBLIC_READ_UNAVAILABLE','At least one language could not be verified.',true);
  if (!checks.visibleParity) return result('VERIFICATION_FAILED','LOCALE_MISMATCH','The public language editions disagree.',true);
  if (mismatches.length) return result('VERIFICATION_FAILED','PUBLIC_EDITION_MISMATCH','A public edition differs from the recorded edition.',true,mismatches);
  if (stale.length) return result('RETAINED','STALE','The recorded public observation is behind the due session.',true,stale);
  if (missing.length) return result('VERIFICATION_FAILED','PUBLIC_EDITION_UNPROVEN','The current publication could not be matched by date and fingerprint.',true,missing);
  if (receipt.status === 'PENDING_SOURCE') return result('PENDING_SOURCE',receipt.error,receipt.error === 'NOT_DUE'
    ? 'No new session is due. The existing publication is visible.' : 'Provider availability window remains open.');
  return result(receipt.status,null,'The dated publication is visible in both languages.');
}
