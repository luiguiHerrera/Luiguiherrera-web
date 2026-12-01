import { statisticalAssetUniverse } from './asset-universe.ts';
import { evaluateFreshness, lastDueProducerDay } from './operational-freshness.ts';

const repositoryId = 1263772150;
const workflowId = 306145344;
const branch = 'vercel-deployment';
const endpoint = `https://api.github.com/repos/luiguiHerrera/Luiguiherrera-web/actions/workflows/${workflowId}/runs`;
const reviewedTickers = new Set(statisticalAssetUniverse.map(asset => asset.ticker));

type Run = {
  id: number; workflow_id: number; head_branch: string; event: string;
  repository: {id: number}; head_repository: {id: number};
  status: string; conclusion: string | null; created_at: string; run_started_at: string;
};
type VisibleAuthority = {
  revision?: string | null; publishedAt: string | null; producerRunId: number | null;
  readFailure: string | null; producerFailureAt: string | null;
  summaries: readonly {ticker: string; historicalThroughDate?: string}[];
};

// This independent read never calls the producer, assumes a role or requests a market-data file.
async function readRuns(day: string, request: typeof fetch) {
  const query = new URLSearchParams({branch, created: `${day}..${day}`, per_page: '100'});
  const response = await request(`${endpoint}?${query}`, {
    cache:'no-store', redirect:'error', signal:AbortSignal.timeout(8000),
    headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'Statistical-Levels-Schedule-Monitor'},
  });
  if (!response.ok) throw new Error('RUN_INDEX_HTTP_' + response.status);
  const listing = await response.json();
  if (!Array.isArray(listing.workflow_runs) || listing.total_count !== listing.workflow_runs.length || listing.total_count > 100) {
    throw new Error('INCOMPLETE_RUN_INDEX');
  }
  const runs: Run[] = listing.workflow_runs;
  for (const run of runs) {
    if (run?.workflow_id !== workflowId || run.head_branch !== branch || run.repository?.id !== repositoryId ||
        run.head_repository?.id !== repositoryId || !Number.isSafeInteger(run.id) || !['schedule','workflow_dispatch'].includes(run.event) ||
        !(run.created_at ?? '').startsWith(day + 'T') || !run.status || (run.status === 'completed' && !run.conclusion)) {
      throw new Error('UNEXPECTED_PRODUCER_RUN');
    }
  }
  return runs;
}

export async function inspectProducerSlot(nowUtc: string, readVisible: () => Promise<VisibleAuthority>, request = fetch) {
  const day = lastDueProducerDay(nowUtc);
  if (!day) throw new Error('INVALID_MONITOR_CLOCK');
  const runs = await readRuns(day, request);
  const attempts = runs.map(run => ({id:run.id, event:run.event, status:run.status, conclusion:run.conclusion}));
  const slot = {day, checkedAt:nowUtc, scheduleObserved:runs.some(run => run.event === 'schedule'), runs:attempts};
  if (!runs.length) return {...slot, ok:false, state:'NO_RUN_REGISTERED'};
  const completed = runs.filter(r => r.status === 'completed');
  const succeeded = completed.filter(r => r.conclusion === 'success');
  if (!succeeded.length) {
    return {...slot, ok:false, state:completed.length < runs.length ? 'PRODUCER_IN_PROGRESS' : 'PRODUCER_UNSUCCESSFUL'};
  }
  const visible = await readVisible();
  const receiptRun = succeeded.find(r => visible.producerRunId === r.id);
  const evidence = {revision:visible.revision ?? null, publishedAt:visible.publishedAt, producerRunId:visible.producerRunId};
  if (visible.readFailure) return {...slot, ...evidence, ok:false, state:'PUBLICATION_READ_FAILED'};
  if (visible.producerFailureAt) return {...slot, ...evidence, ok:false, state:'PREVIOUS_CUT_RETAINED'};
  if (!receiptRun || !visible.publishedAt?.startsWith(day + 'T') || !visible.revision?.match(/^[0-9a-f]{40}$/)) {
    return {...slot, ...evidence, ok:false, state:'NO_NEW_PUBLICATION_VERIFIED'};
  }
  if (visible.summaries.length !== reviewedTickers.size || new Set(visible.summaries.map(row => row.ticker)).size !== reviewedTickers.size ||
      visible.summaries.some(row => !reviewedTickers.has(row.ticker))) throw new Error('INCOMPLETE_VISIBLE_UNIVERSE');
  const affected = visible.summaries.flatMap(asset => {
    const freshness = evaluateFreshness({ticker:asset.ticker, observedSession:asset.historicalThroughDate ?? null, nowUtc});
    return ['current','pending'].includes(freshness.status) ? [] : [{ticker:asset.ticker, status:freshness.status,
      observedSession:freshness.observedSession, expectedSession:freshness.expectedSession}];
  });
  return {...slot, ...evidence, ok:affected.length === 0, state:affected.length ? 'OBSERVATIONS_INCOMPLETE' : 'PUBLICATION_VISIBLE', affected};
}
