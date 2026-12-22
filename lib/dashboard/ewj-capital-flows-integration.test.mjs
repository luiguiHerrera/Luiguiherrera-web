import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {AsyncLocalStorage} from 'node:async_hooks';
import ts from 'typescript';
import {createDevelopmentSourceCache} from './development-source-cache.mjs';
import {capitalFlowAvailability} from './capital-flows-source.mjs';
import * as handover from './flow-handover.ts';

// Exercise the actual pipeline and Next's cache branches. Provider validation
// has its own tests; these small inputs stand for already-validated models.
globalThis.AsyncLocalStorage = AsyncLocalStorage;
const require = createRequire(import.meta.url);
const {unstable_cache} = require('next/cache.js');
const {workAsyncStorage} = require('next/dist/server/app-render/work-async-storage.external.js');
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
class SourceError extends Error {}

function compile(file, dependencies, environment = {}) {
  const loaded = {exports:{}};
  const code = ts.transpileModule(read(file), {
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true},
  }).outputText;
  new Function('require','module','exports','process',code)(dependencies,loaded,loaded.exports,{env:{NODE_ENV:'production',...environment}});
  return loaded.exports;
}

function harness(t, environment = {}, calendarInstant) {
  let clock = 0, expected = '2026-11-24';
  const calls = [], cacheOptions = [], entries = new Map(), stores = [];
  const failures = new Map();
  const models = new Map(['sp500','gold','btc','eth','ewj'].map(id => [id, {
    id, vehicles:[id==='ewj'?'EWJ':id.toUpperCase()], cutoffDate:'2026-11-24',
    refreshMode:'automatic', retrievedAt:'2026-11-25T07:00:00.000Z',sourceHash:`${id}-original`,
    points:[{date:'2026-11-24',flow:25,complete:true,funds:[]}],comparisons:[],
  }]));
  const seed = JSON.parse(read('./ewj-etf-flows-published.json'));
  const original = {cache:globalThis.__incrementalCache,error:console.error,warn:console.warn};
  const cache = {
    generateSimpleCacheKey:async key=>key,
    get:async(key,context)=>{
      const entry=entries.get(key);
      return entry?{...entry,isStale:(clock-entry.lastModified)/1000>(context.revalidate||entry.value.revalidate)}:null;
    },
    set:async(key,value)=>{entries.set(key,{value:JSON.parse(JSON.stringify(value)),lastModified:clock});},
  };
  globalThis.__incrementalCache=cache;
  console.error=()=>{};console.warn=()=>{};
  async function provider(id) {
    calls.push(id);
    if(failures.has(id))throw failures.get(id);
    return models.get(id);
  }
  const dependencies = name => {
    if(name==='server-only')return {};
    if(name==='next/cache')return {unstable_cache:(callback,keys,options)=>{
      cacheOptions.push({keys,options});return unstable_cache(callback,keys,options);
    }};
    if(name==='./capital-flows-published.json')return JSON.parse(read('./capital-flows-published.json'));
    if(name==='./flow-handover')return handover;
    if(name==='./ewj-etf-flows-published.json')return seed;
    if(name.endsWith('capital-flows-source.mjs')&&!name.endsWith('eth-capital-flows-source.mjs'))return {
      CAPITAL_FLOW_IDS:['sp500','gold','btc'],CapitalFlowSourceError:SourceError,
      fetchCapitalFlowSource:provider,capitalFlowAvailability:(id, cut) => calendarInstant
        ? capitalFlowAvailability(id, cut, calendarInstant) : {refreshStatus:cut>=expected?'current':'delayed',latestClosedSession:expected},
    };
    if(name.endsWith('get-eth-capital-flows'))return {getEthAutomaticModel:()=>provider('eth')};
    if(name.endsWith('get-ewj-capital-flows'))return {getEwjAutomaticModel:()=>provider('ewj')};
    if(name.endsWith('get-rolling-capital-flows'))return {getRollingAutomaticModel:provider,rollingFlowFallback:async()=>models.get('sp500')};
    if(name.endsWith('get-spy-capital-flows'))return {getSpyAutomaticModel:()=>provider('sp500')};
    if(name.endsWith('development-source-cache.mjs'))return {createDevelopmentSourceCache};
    throw new Error(`Unexpected dependency: ${name}`);
  };
  const pipeline=compile('./get-published-capital-flows.ts',dependencies,environment);
  async function request(callback=pipeline.getPublishedCapitalFlows) {
    const store={route:'/dashboard',incrementalCache:cache,isStaticGeneration:false,nextFetchId:1,pendingRevalidates:{}};
    stores.push(store);
    return {value:await workAsyncStorage.run(store,callback),settle:()=>Promise.all(Object.values(store.pendingRevalidates))};
  }
  const publication = () => [...entries.values()].find(entry=>JSON.parse(entry.value.data.body).id==='ewj')?.value.data.body;
  t.after(async()=>{
    await Promise.allSettled(stores.flatMap(store=>Object.values(store.pendingRevalidates)));
    globalThis.__incrementalCache=original.cache;console.error=original.error;console.warn=original.warn;
  });
  return {pipeline,request,models,failures,calls,cacheOptions,entries,seed,publication,
    age:()=>{clock+=86_401_000;},due:date=>{expected=date;}};
}

test('EWJ joins automatic coverage with its own daily persistent cache and existing invalidation tag',async t=>{
  const h=harness(t);
  assert.deepEqual(h.pipeline.PUBLISHED_CAPITAL_FLOW_IDS,['sp500','gold','btc','eth','ewj']);
  const entry=h.cacheOptions.find(({keys})=>keys.some(key=>key.includes('ewj')));
  assert.equal(entry.options.revalidate,86400);
  assert.deepEqual(entry.options.tags,[h.pipeline.CAPITAL_FLOWS_CACHE_TAG]);
  const first=await h.request();await first.settle();
  assert.equal(first.value.filter(model=>model.id==='ewj').length,1);
  assert.equal(first.value.find(model=>model.id==='ewj').refreshMode,'automatic');
  await h.request();assert.equal(h.calls.filter(id=>id==='ewj').length,1);
});

test('public flow models expose the closed session and respect separate ETH and BTC deadlines', async t => {
  const h = harness(t, {}, '2026-12-22T07:00:00Z');
  for (const id of ['eth', 'btc']) h.models.set(id, {...h.models.get(id), cutoffDate:'2026-12-18'});
  const {value} = await h.request();
  for (const [id, status] of [['eth','delayed'], ['btc','pending']]) {
    const model = value.find(m => m.id === id);
    assert.equal(model.cutoffDate, '2026-12-18');
    assert.equal(model.refreshStatus, status);
    assert.equal(model.latestClosedSession, '2026-12-21');
    assert.equal(model.closedSessionsBehind, 1);
  }
});

test('real Next cache retains EWJ date/hash/bytes after failure and admits a recovered publication',async t=>{
  const h=harness(t);
  const warm=await h.request();await warm.settle();
  const original=h.publication();
  h.age();h.due('2026-11-25');h.failures.set('ewj',new SourceError('EWJ provider offline'));
  const stale=await h.request();await stale.settle();
  const retained=stale.value.find(model=>model.id==='ewj');
  assert.equal(retained.cutoffDate,'2026-11-24');assert.equal(retained.refreshStatus,'delayed');
  assert.equal(retained.retrievedAt,'2026-11-25T07:00:00.000Z');assert.equal(retained.sourceHash,'ewj-original');
  assert.equal(h.publication(),original);
  h.failures.delete('ewj');
  h.models.set('ewj',{...h.models.get('ewj'),cutoffDate:'2026-11-25',sourceHash:'ewj-recovered',retrievedAt:'2026-11-26T07:00:00.000Z'});
  const recovering=await h.request();await recovering.settle();
  const recovered=await h.request();await recovered.settle();
  const fresh=recovered.value.find(model=>model.id==='ewj');
  assert.equal(fresh.cutoffDate,'2026-11-25');assert.equal(fresh.sourceHash,'ewj-recovered');assert.equal(fresh.refreshStatus,'current');
  assert.notEqual(h.publication(),original);
});

test('cold EWJ failure returns its pinned public close without caching it or blocking the other assets',async t=>{
  const h=harness(t);h.failures.set('ewj',new SourceError('EWJ source unavailable'));
  const result=await h.request();await result.settle();
  const ewj=result.value.find(model=>model.id==='ewj');
  assert.equal(result.value.length,5);
  const pin=JSON.parse(read('./flow-handover-20261222.json')).editions.ewj;
  assert.equal(ewj.cutoffDate,'2026-12-18');assert.equal(ewj.sourceHash,pin.sourceHash);assert.equal(ewj.retrievedAt,pin.observedAt);
  assert.equal(handover.handoverFingerprint(ewj),pin.editionHash);
  assert.deepEqual(ewj.points.slice(0,383),h.seed.points.slice(17));
  assert.equal(ewj.refreshMode,'snapshot');assert.equal(ewj.refreshStatus,'unavailable');
  assert.ok(ewj.lastRefreshError);assert.equal(ewj.operationStatus,undefined);
  assert.equal(h.publication(),undefined);assert.equal(h.entries.size,3);
  assert.ok(result.value.filter(model=>model.id!=='ewj').every(model=>model.refreshStatus==='current'));
});

test('the public status API reports the same EWJ cache identity and its automatic mode',async t=>{
  const h=harness(t);
  const route=compile('../../app/api/dashboard/capital-flows/status/route.ts',()=>h.pipeline);
  const response=await h.request(route.GET);await response.settle();
  const body=await response.value.json();
  const ewj=body.assets.find(model=>model.asset==='ewj');
  const served=(await h.request()).value.find(model=>model.id==='ewj');
  assert.equal(response.value.status,200);assert.equal(body.assets.filter(model=>model.asset==='ewj').length,1);
  assert.equal(ewj.refreshMode,'automatic');assert.equal(ewj.cutoffDate,served.cutoffDate);
  assert.equal(ewj.sourceHash,served.sourceHash);assert.equal(ewj.retrievedAt,served.retrievedAt);assert.deepEqual(ewj.universe,['EWJ']);
  assert.equal(response.value.headers.get('cache-control'),'no-store');
});

test('SPY with a valid cut on 24 is delayed on 26, and a later failure preserves that cut explicitly',async t=>{
  const h=harness(t); h.due('2026-11-25');
  const first=await h.request(); await first.settle();
  const spy=first.value.find(model=>model.id==='sp500');
  assert.equal(spy.cutoffDate,'2026-11-24'); assert.equal(spy.refreshStatus,'delayed');
  assert.equal(spy.lastRefreshError,undefined);
  h.models.set('sp500',{...h.models.get('sp500'),lastRefreshError:'Source HTTP 503'});
  const second=await h.request(); await second.settle();
  const retained=second.value.find(model=>model.id==='sp500');
  assert.equal(retained.cutoffDate,spy.cutoffDate); assert.equal(retained.sourceHash,spy.sourceHash);
  assert.deepEqual(retained.points,spy.points); assert.equal(retained.refreshStatus,'unavailable');
  assert.equal(retained.lastRefreshError,'Latest scheduled check could not be verified');
});

test('the existing authenticated cron checks EWJ independently and revalidates both language routes',async t=>{
  const h=harness(t),tags=[],paths=[];
  const log=t.mock.method(console,'info',()=>{});
  const aggregate=compile('./capital-flow-operation.ts',name=>require(name));
  const observe=async id=>{
    try {
      const model=await h.pipeline.fetchUncachedCapitalFlow(id);
      return {effectiveDate:model.cutoffDate,dataHash:'a'.repeat(64),status:'PUBLISHED',
        stages:{sourceChecked:true,acquired:true,validated:true,persisted:true,published:true,readBack:true}};
    } catch {
      return {status:'RETAINED',effectiveDate:h.models.get(id).cutoffDate,error:'TRANSPORT',stages:{validated:false}};
    }
  };
  const host={
    authorizeProductionCron:req=>req.headers.get('authorization')==='Bearer synthetic-test-secret' ? null : Response.json({}, {status:401}),
    executeHostedProcess:async (_id,_session,req,work)=>({...await work(),schedulerClaim:req.headers.get('user-agent')==='vercel-cron/1.0'}),
  };
  const dependencies = name=>{
    if(name==='server-only')return {};
    if(name==='next/cache')return {revalidateTag:(...args)=>tags.push(args),revalidatePath:path=>paths.push(path)};
    if(name.endsWith('/operations/hosted'))return host;
    if(name.endsWith('/operations/receipts'))return {statusHttpCode:s=>s==='PARTIAL'?503:200};
    if(name.endsWith('/capital-flow-operation'))return aggregate;
    if(name.endsWith('/capital-flows-source.mjs'))return {latestClosedFlowSession:()=> '2026-11-24'};
    if(name.endsWith('/get-rolling-capital-flows'))return {observeRollingFlow:observe};
    if(name.endsWith('/get-ewj-capital-flows'))return {observeEwjFlow:()=>observe('ewj')};
    if(name.endsWith('/get-eth-capital-flows'))return {observeEthFlow:()=>observe('eth')};
    if(name.endsWith('/get-published-capital-flows'))return h.pipeline;
    throw Error('Unexpected dependency '+name);
  };
  const scheduled=compile('./scheduled-flows.ts',dependencies);
  const route=compile('../../app/api/cron/capital-flows/route.ts',name=>name.endsWith('/scheduled-flows') ? scheduled : dependencies(name));
  assert.equal((await route.GET(new Request('https://local.invalid/api/cron/capital-flows'))).status,401);
  assert.equal(h.calls.length,0);
  assert.equal(log.mock.callCount(),0);
  h.failures.set('ewj',new SourceError('EWJ unavailable'));
  const result=await h.request(()=>route.GET(new Request('https://local.invalid/api/cron/capital-flows',{headers:{authorization:'Bearer synthetic-test-secret','user-agent':'vercel-cron/1.0'}})));
  await result.settle();
  const body=await result.value.json();
  assert.deepEqual(log.mock.calls.at(-1).arguments, ['[dashboard:capital-flows:cron]', { results:body.results, scheduledUserAgent:true }]);
  assert.equal(result.value.status,503);
  assert.equal(body.receipt.status,'PARTIAL');
  assert.equal(body.receipt.items.length,5);
  assert.equal(body.receipt.items.find(row=>row.id==='ewj').status,'RETAINED');
  assert.deepEqual(body.results.find(result=>result.asset==='ewj'),{asset:'ewj',validated:false,retainedPrevious:true});
  assert.ok(body.results.filter(result=>result.asset!=='ewj').every(result=>result.validated));
  assert.ok(tags.some(([tag,profile])=>tag===h.pipeline.CAPITAL_FLOWS_CACHE_TAG&&profile==='max'));
  assert.deepEqual(paths,['/dashboard','/en/dashboard']);

  // Retry only EWJ; published stages from the morning on its four peers cannot invalidate the cache again.
  const retryRequest=new Request('https://local.invalid/api/cron/ofr-fsi');
  host.recoverHostedFlows=async (req,work)=>{
    assert.equal(req,retryRequest);return work({},body.receipt,['ewj']);
  };
  h.calls.length=0;paths.length=0;tags.length=0;
  const stillUnavailable=await scheduled.recoverScheduledFlows(retryRequest);
  assert.deepEqual(h.calls,['ewj']);assert.equal(stillUnavailable.status,'PARTIAL');assert.deepEqual(paths,[]);assert.deepEqual(tags,[]);
  h.calls.length=0; h.failures.delete('ewj');
  const recovered=await scheduled.recoverScheduledFlows(retryRequest);
  assert.deepEqual(h.calls,['ewj']);assert.equal(recovered.status,'PUBLISHED');
  assert.deepEqual(paths,['/dashboard','/en/dashboard']);assert.deepEqual(tags,[[h.pipeline.CAPITAL_FLOWS_CACHE_TAG,'max']]);
  for(const old of body.receipt.items.filter(item=>item.id!=='ewj')) assert.deepEqual(recovered.items.find(item=>item.id===old.id),old);
});

test('deployed previews serve five dated snapshots without opening a store or an issuer connection',async t=>{
  const h=harness(t,{VERCEL_ENV:'preview'});
  const {value}=await h.request();
  assert.equal(value.length,5);
  for(const item of value) {
    assert.equal(item.refreshMode,'snapshot');
    assert.match(item.cutoffDate,/^\d{4}-\d{2}-\d{2}$/);
  }
  assert.deepEqual(h.calls,[]);
  assert.equal(h.entries.size,0);
  const eth=value.find(m=>m.id==='eth'), spy=value.find(m=>m.id==='sp500');
  assert.equal(eth.cutoffDate,'2026-12-18');
  assert.equal(eth.coverage.latestPartial.date,'2026-12-21');
  assert.equal(eth.coverage.latestPartial.reported,6);
  assert.deepEqual(eth.comparisons.map(x=>x.current),[43000000,47800000,-722900000]);
  assert.equal(spy.cutoffDate,'2026-12-21');
  assert.equal(spy.points.at(-1).flow,29559061939.6);
  for(const id of ['btc','gold','ewj']) {
    const item=value.find(m=>m.id===id);
    assert.equal(item.cutoffDate,id==='gold'?'2026-12-21':'2026-12-18');
    assert.equal(item.points.length,400);
    assert.ok(handover.matchesHandoverEdition(item));
  }
  assert.ok(value.every(m=>!m.operationStatus));
});

test('a cold read failure keeps the reviewed SPY and complete ETH closes without certifying a receipt',()=>{
  const snapshots=JSON.parse(read('./capital-flows-published.json'));
  for(const id of ['eth','sp500']) {
    const seed={...snapshots.find(m=>m.id===id),lastRefreshError:'Read error'};
    const held=handover.reviewedFlowBackup(seed);
    assert.equal(held.id,id);
    assert.equal(held.cutoffDate,id==='eth'?'2026-12-18':'2026-12-21');
    assert.equal(held.refreshMode,'snapshot');
    assert.equal(held.lastRefreshError,seed.lastRefreshError);
    assert.equal(held.operationStatus,undefined);
    assert.equal(held.points.at(-1).date,held.cutoffDate);
    assert.equal(held.points.at(-1).complete,true);
    assert.equal(held.points.at(-1).flow,held.comparisons[0].current);
    if(id==='eth'){
      assert.equal(held.coverage.reported,11);
      assert.equal(held.coverage.latestPartial.missing.length,5);
      assert.ok(held.points.every(p=>p.date<held.coverage.latestPartial.date));
    }
    const newer={...seed,cutoffDate:'2026-12-22'};
    assert.equal(handover.reviewedFlowBackup(newer),newer);
  }
});

test('cold GLD, BTC and EWJ reads preserve the published edition, attribution and failure without modifying producer seeds',()=>{
  const {editions}=JSON.parse(read('./flow-handover-20261222.json'));
  const seeds=[...JSON.parse(read('./capital-flows-published.json')),JSON.parse(read('./ewj-etf-flows-published.json'))];
  for(const id of ['gold','btc','ewj']) {
    const seed=seeds.find(item=>item.id===id);
    const original=structuredClone(seed);
    const held=handover.reviewedFlowBackup({...seed,lastRefreshError:'Read error'});
    assert.deepEqual(seed,original);
    assert.equal(held.id,id);
    assert.equal(held.refreshMode,'snapshot');
    assert.equal(held.lastRefreshError,'Read error');
    assert.equal(held.operationStatus,undefined);
    assert.equal(held.refreshStatus,undefined);
    assert.equal(held.cutoffDate,id==='gold'?'2026-12-21':'2026-12-18');
    assert.equal(held.retrievedAt,editions[id].observedAt);
    assert.equal(held.sourceHash,editions[id].sourceHash);
    assert.equal(handover.handoverFingerprint(held),editions[id].editionHash);
    assert.equal(handover.matchesHandoverEdition(held),false);
    assert.deepEqual(held.sources,seed.sources);
    assert.equal(held.points.length,400);
    assert.equal(held.points.at(-1).date,held.cutoffDate);
    assert.ok(held.points.every(p=>p.complete && Number.isFinite(p.flow) && !p.funds.length));
    for (const cutoffDate of [held.cutoffDate,'2026-12-22']) {
      const current={...held,cutoffDate};
      assert.equal(handover.reviewedFlowBackup(current),current);
    }
  }
});

test('a different seed, altered flow or missing licence cannot be used to extend a cold snapshot',()=>{
  const seed=JSON.parse(read('./capital-flows-published.json')).find(m=>m.id==='btc');
  for(const change of ['none','base','tail','attribution','decimal','bundler']){
    const reader=compile('flow-handover.ts',name=>{
      if(!name.endsWith('.json'))return require(name);
      const data=JSON.parse(read(name));
      if(name==='./flow-backup-delta-20261222.json'){
        if(change==='base')data.btc.baseCutoff='2026-11-27';
        const exact=JSON.parse(data.btc.exactJson);
        if(change==='tail')exact.tail.at(-1).flow+=1;
        if(change==='decimal')exact.decimalFlows[Object.keys(exact.decimalFlows)[0]]+=1;
        data.btc.exactJson=JSON.stringify(exact);
      }
      if(name==='./capital-flows-published.json' && change==='attribution')data.find(m=>m.id==='btc').sources.splice(1,1);
      if(name==='./capital-flows-published.json' && change==='bundler'){
        const point=data.find(m=>m.id==='btc').points.slice(14).find(p=>!Number.isInteger(p.flow));
        point.flow+=Math.abs(point.flow)*Number.EPSILON;
      }
      return data;
    });
    const held=reader.reviewedFlowBackup(seed);
    if(change==='none'||change==='bundler')assert.equal(held.cutoffDate,'2026-12-18');
    else assert.equal(held,seed);
  }
});
