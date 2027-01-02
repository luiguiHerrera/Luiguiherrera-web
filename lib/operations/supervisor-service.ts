import { loadPublishedPage } from '../statistical-levels/published-data';
import { inspectPublicationCoverage } from '../statistical-levels/publication-coverage.ts';
import { lastDueProducerDay } from '../statistical-levels/operational-freshness.ts';
import { matchesBearer, readHostedJournal } from './hosted.ts';
import { operationProcesses } from './receipts.ts';
import { inspectVixSpot, operationalCheck, type CheckResult } from './supervisor.ts';
import { readPublicDashboard } from './supervisor-visible.ts';

const headers = {'Cache-Control':'private, no-store', 'X-Robots-Tag':'noindex'};
const empty = (status: number, error: string) => Response.json({error}, {status, headers});

async function withinInspectionBudget<T>(promise: Promise<T>, budgetMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise,new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(Error('INSPECTION_TIMEOUT')),budgetMs);
    })]);
  } finally { clearTimeout(timer); }
}

export async function inspectIndependentPublication(now: Date) {
  const {data,snapshot,publication} = await loadPublishedPage({asset:'SPY'});
  const coverage = inspectPublicationCoverage({...publication,revision:snapshot.revision,summaries:data.manifest.summaries},now.toISOString());
  const result: CheckResult = {
    process:'statistical-levels',status:'PUBLISHED',cause:null,expected:lastDueProducerDay(now.toISOString()),
    visible:publication.publishedAt?.slice(0,10) ?? null,impact:'Independent publication receipt and approved universe inspected.',intervention:false,
  };
  if (publication.readFailure || !coverage.dateVerified || !coverage.universeComplete) {
    Object.assign(result,{status:'VERIFICATION_FAILED',cause:'INDEPENDENT_RECEIPT_UNVERIFIED',impact:'Refer to the independent producer and its watchdog.',intervention:true});
  } else if (coverage.affected.length) {
    Object.assign(result,{status:'PARTIAL',cause:'INDEPENDENT_UNIVERSE_BEHIND',impact:'Refer to instrument-level coverage in the independent publication.',
      intervention:true,affected:coverage.affected.map(item => item.ticker).sort()});
  }
  return {...result,authority:{revision:snapshot.revision,publishedAt:publication.publishedAt,producerRunId:publication.producerRunId,
    laterProducerFailureAt:publication.producerFailureAt, coverage,watchdog:'/api/cron/statistical-levels-watch',scheduledExecutionIndependentlyCheckedHere:false}};
}

export async function inspectOperations(request: Request, dependencies = {
  readJournal: readHostedJournal, readPublic: readPublicDashboard, readIndependent: inspectIndependentPublication, now: () => new Date(),
}) {
  if (process.env.OPERATIONS_READ_SECRET === process.env.CRON_SECRET || !matchesBearer(request,process.env.OPERATIONS_READ_SECRET)) return empty(401,'UNAUTHORIZED');
  // A probe never turns a preview into a reader of production's private store.
  if (process.env.VERCEL_ENV !== 'production') return empty(403,'PRODUCTION_ONLY');
  const commit = process.env.VERCEL_GIT_COMMIT_SHA;
  const start = process.env.OPERATIONS_MONITOR_SINCE ?? '';
  if (!commit || !/^[0-9a-f]{40}$/.test(commit) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(start)
    || !Number.isFinite(Date.parse(start))) return empty(503,'MONITOR_CONFIGURATION');
  const now = dependencies.now();
  const epoch = new Date(start);
  if (epoch.toISOString().slice(0,19) !== start.slice(0,19) || epoch.getTime()>now.getTime()) return empty(503,'MONITOR_CONFIGURATION');
  const [es,en,journals,independent] = await Promise.all([
    dependencies.readPublic('es',commit).catch(() => null),dependencies.readPublic('en',commit).catch(() => null),
    Promise.all(operationProcesses.map(id => withinInspectionBudget(dependencies.readJournal(id),12_000).catch(() => undefined))),
    withinInspectionBudget(dependencies.readIndependent(now),45_000).catch(():CheckResult => ({process:'statistical-levels',status:'VERIFICATION_FAILED',
      cause:'INDEPENDENT_READER_UNAVAILABLE',expected:null,visible:null,impact:'Independent read failed.',intervention:true})),
  ]);
  const processes = operationProcesses.map((id,i): CheckResult => {
    try { return operationalCheck(id,now,epoch,journals[i],{es,en}); }
    catch { return {process:id,status:'VERIFICATION_FAILED',cause:'SUPERVISOR_CHECK_FAILED',expected:null,
      visible:null,impact:'The operational verifier could not complete its check.',intervention:true}; }
  });
  const result = {version:1,checkedAt:now.toISOString(),commit,enabledSince:start,processes:[...processes,independent],
    vixSpot:inspectVixSpot(now,{es,en})};
  // 200 identifies an available report. The consumers evaluate each process separately.
  return Response.json(result,{status:200,headers});
}
