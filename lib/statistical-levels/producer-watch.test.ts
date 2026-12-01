import assert from 'node:assert/strict';
import { test } from 'node:test';
import { statisticalAssetUniverse } from './asset-universe.ts';
import { inspectProducerSlot } from './producer-watch.ts';

const clock = '2026-12-01T21:37:00Z';
const successful = { id:321, workflow_id:306145344, status:'completed', conclusion:'success', event:'schedule', head_branch:'vercel-deployment',
  created_at:'2026-12-01T17:00:00Z', run_started_at:'2026-12-01T17:01:00Z', repository:{id:1263772150}, head_repository:{id:1263772150} };
const visible = { revision:'d'.repeat(40), publishedAt:'2026-12-01T17:15:00Z', producerRunId:321, readFailure:null, producerFailureAt:null,
  summaries:statisticalAssetUniverse.map(asset => ({ticker:asset.ticker, historicalThroughDate:'2026-11-30'})) };
const forbidden = () => { throw Error('Must not claim evidence or call market provider'); };
function feed(runs: unknown[], total = runs.length): typeof fetch {
  return async (url, init) => {
    assert.equal(init?.cache, 'no-store'); assert.equal(init?.redirect,'error'); assert.equal(init?.method ?? 'GET','GET');
    assert.equal(new Headers(init?.headers).get('authorization'),null);
    const request = new URL(String(url)); assert.equal(request.origin + request.pathname,'https://api.github.com/repos/luiguiHerrera/Luiguiherrera-web/actions/workflows/306145344/runs');
    assert.equal(request.searchParams.get('branch'),'vercel-deployment'); assert.equal(request.searchParams.get('created'),'2026-12-01..2026-12-01');
    return Response.json({total_count:total,workflow_runs:runs});
  };
}

test('absence after deadline is independently observable without provider or publication access', async () => {
  const result = await inspectProducerSlot(clock,forbidden,feed([]));
  assert.equal(result.state,'NO_RUN_REGISTERED'); assert.equal(result.ok,false); assert.equal(result.scheduleObserved,false);
});
test('HTTP failure and incomplete or wrong-run results cannot be interpreted as a missed schedule', async () => {
  await assert.rejects(inspectProducerSlot(clock,forbidden, async () => new Response(null,{status:429})),/HTTP_429/);
  await assert.rejects(inspectProducerSlot(clock,forbidden,feed([],1)),/INCOMPLETE_RUN_INDEX/);
  await assert.rejects(inspectProducerSlot(clock,forbidden,feed([{...successful, head_branch:'main'}])),/UNEXPECTED_PRODUCER_RUN/);
  await assert.rejects(inspectProducerSlot(clock,forbidden,feed([{...successful, head_repository:{id:1}}])),/UNEXPECTED_PRODUCER_RUN/);
});
test('pending and failed producer have distinct outcomes', async () => {
  assert.equal((await inspectProducerSlot(clock,forbidden,feed([{...successful, status:'queued',conclusion:null}]))).state,'PRODUCER_IN_PROGRESS');
  assert.equal((await inspectProducerSlot(clock,forbidden,feed([{...successful, conclusion:'failure'}]))).state,'PRODUCER_UNSUCCESSFUL');
});
test('a green run must be connected to the visible authority of that UTC day',async()=>{
  const input = feed([successful]);
  for(const changed of [{producerRunId:123},{publishedAt:'2026-11-28T17:15:00Z'},{publishedAt:'2026-12-01T22:15:00Z'},{revision:null}]) {
    assert.equal((await inspectProducerSlot(clock,async()=>({...visible,...changed}),input)).state,'NO_NEW_PUBLICATION_VERIFIED');
  }
  assert.equal((await inspectProducerSlot(clock,async()=>({...visible,readFailure:'HTTP_503'}),input)).state,'PUBLICATION_READ_FAILED');
  assert.equal((await inspectProducerSlot(clock,async()=>({...visible,producerRunId:123,producerFailureAt:'2026-12-01T19:00:00Z'}),input)).state,'PREVIOUS_CUT_RETAINED');
});
test('actually published manual recovery is distinguished from a scheduled delivery; a later successful noop may coexist',async()=>{
  const list = [{...successful,id:322}, {...successful, event:'workflow_dispatch'}];
  const both = await inspectProducerSlot(clock,async()=>visible,feed(list)); assert.equal(both.ok,true); assert.equal(both.scheduleObserved,true);
  const manual = await inspectProducerSlot(clock,async()=>visible,feed([list[1]])); assert.equal(manual.state,'PUBLICATION_VISIBLE'); assert.equal(manual.scheduleObserved,false);
});
test('a later rejected delivery preserves the evidence of a complete publication earlier that day', async () => {
  const failedAt = '2026-12-01T19:00:00Z';
  const later = {...successful, id:419, conclusion:'failure', created_at:failedAt, run_started_at:failedAt};
  const result = await inspectProducerSlot(clock, async () => ({...visible, producerFailureAt:failedAt}), feed([later, successful]));
  assert.equal(result.ok, true);
  assert.equal(result.state, 'PUBLICATION_VISIBLE');
  assert.ok('laterAttemptFailedAt' in result);
  assert.equal(result.laterAttemptFailedAt, failedAt);
  assert.equal(result.runs.find(run => run.id === later.id)?.conclusion, 'failure');
  const summaries=visible.summaries.map(row => row.ticker === 'BTCUSD' ? {...row,historicalThroughDate:'2026-11-29'} : row);
  const partial=await inspectProducerSlot(clock,async()=>({...visible,summaries,producerFailureAt:failedAt}),feed([later,successful]));
  assert.equal(partial.state,'OBSERVATIONS_INCOMPLETE');
  assert.equal(partial.ok,false);
});
test('the last completed daily interval for each of the 40 instruments is tested independently', async()=>{
  const summaries=visible.summaries.map(v=>v.ticker==='SPY'?{...v,historicalThroughDate:'2026-11-27',lastDate:'2026-12-01'}:v);
  const result=await inspectProducerSlot(clock,async()=>({...visible,summaries}),feed([successful]));
  assert.equal(result.state,'OBSERVATIONS_INCOMPLETE'); assert.ok('affected' in result); assert.deepEqual(result.affected,[{ticker:'SPY',status:'delayed',observedSession:'2026-11-27',expectedSession:'2026-11-30'}]);
  await assert.rejects(inspectProducerSlot(clock,async()=>({...visible,summaries:summaries.slice(1)}),feed([successful])),/INCOMPLETE_VISIBLE_UNIVERSE/);
});
