import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url),ts=require('typescript');
class RiskHistorySourceError extends Error {}
const seed=JSON.parse(readFileSync(new URL('./risk-history-seed.json',import.meta.url),'utf8'));
const published=JSON.parse(readFileSync(new URL('./risk-published-20261218.json',import.meta.url),'utf8'));

function getterHarness(read){
  let configuration;
  const saved={exports:{}};
  const code=ts.transpileModule(readFileSync(new URL('./get-historical-risk.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const req=name=>{
    if(name==='server-only')return {};
    if(name==='next/cache')return {unstable_cache:(callback,keys,options)=>{configuration={callback,keys,options};return read;}};
    if(name.endsWith('risk-history-seed.json'))return seed;
    if(name.endsWith('risk-published-20261218.json'))return published;
    if(name.endsWith('risk-history-source'))return {RiskHistorySourceError,fetchHistoricalRiskSource:()=>{throw new RiskHistorySourceError('bad source');},metricsFromRiskHistory:source=>({spy:{lastUpdated:source.cutoffDate},absorption:{lastUpdated:source.cutoffDate},updatedAt:source.acquiredAt,updateStatus:'current'})};
    throw new Error(name);
  };
  new Function('require','module','exports',code)(req,saved,saved.exports);
  return {...saved.exports,configuration};
}

test('persistent cache stores source histories and rejects invalid refresh candidates',async()=>{
  const source={...seed,cutoffDate:'2026-11-23',acquiredAt:'2026-11-24T19:00:00Z'};
  const h=getterHarness(async()=>source);
  const metrics=await h.getHistoricalRiskMetrics();
  assert.equal(metrics.spy.lastUpdated,'2026-11-23');
  assert.equal(metrics.updatedAt,source.acquiredAt);
  assert.equal(h.configuration.options.revalidate,86400);
  assert.deepEqual(h.configuration.options.tags,[h.HISTORICAL_RISK_CACHE_TAG]);
  await assert.rejects(async()=>h.configuration.callback(),RiskHistorySourceError);
});

test('cold cache failure preserves immutable seed dates rather than stamping current dates',async()=>{
  const h=getterHarness(async()=>{throw new RiskHistorySourceError('provider offline');});
  const metrics=await h.getHistoricalRiskMetrics();
  assert.equal(metrics.spy.lastUpdated,'2026-11-20');
  assert.equal(metrics.absorption.lastUpdated,'2026-11-20');
  assert.equal(metrics.updatedAt,seed.acquiredAt);
  assert.equal(metrics.updateStatus,'retained');
});

test('framework control flow and programming errors remain visible',async()=>{
  for(const error of [new TypeError('programming bug'),Object.assign(new Error('redirect'),{digest:'NEXT_REDIRECT'})]){
    const h=getterHarness(async()=>{throw error;});
    await assert.rejects(h.getHistoricalRiskMetrics(),value=>value===error);
  }
});

test('cold production readers use a newer legacy cached history without provider access or financial writes on Blob outage or first migration',async()=>{
  const {withoutRiskAcquisition,fetchHistoricalRiskSource,metricsFromRiskHistory}=await import('./risk-history-source.ts');
  const code=ts.transpileModule(readFileSync(new URL('./get-historical-risk.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  for(const primary of ['unavailable',null]){
    for(const [cachedDate,ratio] of [['2026-12-01',0.6],['2026-12-21',0.6],['2026-12-21',null],[null,null]]){
      const legacy={...seed,cutoffDate:cachedDate};
      let reads=0,transports=0,writes=0;
      const loaders=[],keys=[];
      const deps=name=>{
        if(name==='server-only')return {};
        if(name.endsWith('private-operation-edition'))return {getPublishedModel:async()=>primary};
        if(name==='next/cache')return {unstable_cache:(callback,key,options)=>{
          loaders.push(callback);keys.push(key);
          return async()=>{
            reads++;assert.equal(options.revalidate,false);
            if(cachedDate)return legacy;
            const source=await callback();writes++;return source;
          };
        }};
        if(name.endsWith('risk-history-seed.json'))return seed;
        if(name.endsWith('risk-published-20261218.json'))return published;
        if(name.endsWith('risk-history-source'))return {RiskHistorySourceError,withoutRiskAcquisition,
          metricsFromRiskHistory: s=>s===legacy?{spy:{...published.spy,lastUpdated:s.cutoffDate},absorption:{...published.absorption,lastUpdated:s.cutoffDate,ratio},updatedAt:s.acquiredAt}:metricsFromRiskHistory(s),
          fetchHistoricalRiskSource:()=>fetchHistoricalRiskSource({fetcher:async()=>{transports++;throw Error('forbidden');}})};
        throw Error(name);
      };
      const loaded={exports:{}};
      new Function('require','exports','module','process',code)(deps,loaded.exports,loaded,{env:{VERCEL_ENV:'production'}});
      const result=await loaded.exports.getHistoricalRiskMetrics();
      if(cachedDate === '2026-12-21' && ratio !== null) assert.equal(result.spy.lastUpdated,cachedDate);
      else assert.deepEqual(result,published);
      assert.equal(result.updateStatus,'retained');assert.equal(reads,1);assert.equal(transports,0);assert.equal(writes,0);
      assert.equal(loaders[0],loaders[1]);assert.deepEqual(keys[0],keys[1]);
    }
  }
});

function load(file, dependencies) {
  const source=readFileSync(new URL(file,import.meta.url),'utf8');
  const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}});
  const mod={exports:{}};
  new Function('require','exports','module','process',outputText)(name=>dependencies[name]??{},mod.exports,mod,{env:{VERCEL_ENV:'production'}});
  return mod.exports;
}

test('production legacy cache rejects damaged histories and preserves the published handover',async t=>{
  const risk=await import('./risk-history-source.ts');
  function read(cached, metricsFromRiskHistory=risk.metricsFromRiskHistory) {
    return load('./get-historical-risk.ts',{
      './risk-history-source':{...risk,metricsFromRiskHistory,fetchHistoricalRiskSource:()=>assert.fail('provider invoked')},
      './risk-history-seed.json':seed,'./risk-published-20261218.json':published,
      'next/cache':{unstable_cache:()=>async()=>cached},
      './private-operation-edition':{getPublishedModel:async()=>null},
    }).getHistoricalRiskMetrics();
  }
  const recent={...seed,cutoffDate:published.spy.lastUpdated};
  for(const [name,cached] of [
    ['broken provenance',{...recent,provenance:[]}],['missing provenance',{...recent,provenance:undefined}],
    ['null provenance record',{...recent,provenance:[null,...recent.provenance.slice(1)]}],
    ['missing SPY history',{...recent,spy:undefined}],['invalid SPY close record',{...recent,spy:[null]}],
    ['invalid sector series',{...recent,sectors:[{symbol:'XLB',prices:null}]}],
  ]){
    await t.test(name,async()=>assert.deepEqual(await read(cached),published));
  }
  for(const error of [new TypeError('unexpected model bug'),Object.assign(new risk.RiskHistorySourceError('redirect'),{digest:'NEXT_REDIRECT'})]){
    await t.test(error.message,async()=>assert.rejects(read(recent,()=>{throw error;}),value=>value===error));
  }
});

test('first risk cron acquires each symbol once and distinguishes operational editions from the published handover',async t=>{
  const risk=await import('./risk-history-source.ts');
  const editions=await import('./operation-edition.ts');
  const asOf='2026-12-22T23:15:00.000Z';
  const target='2026-12-22';
  function harness(prior,fetcher) {
    const requests=[];
    const saved=[];
    const source={
      ...risk,
      fetchHistoricalRiskSource:()=>risk.fetchHistoricalRiskSource({asOf,fetcher:async url=>{
        const symbol=new URL(url).pathname.split('/').at(-1);
        requests.push(symbol);
        return fetcher(symbol);
      }}),
    };
    const store={read:async()=>saved.length ? {edition:saved.at(-1),etag:'local'} : null,write:async e=>{saved.push(e);}};
    const privateEditions={productionEditionStore:()=>store,getPublishedModel:async()=>null};
    const reader=load('./get-historical-risk.ts',{
      './risk-history-source':source,'./risk-history-seed.json':seed,'./risk-published-20261218.json':published,
      'next/cache':{unstable_cache:callback=>async()=>prior??callback()},'./private-operation-edition':privateEditions,
    });
    const scheduler=load('./scheduled-dashboard-models.ts',{
      './risk-history-source':source,'./get-historical-risk':reader,'./risk-history-seed.json':seed,
      './operation-edition':editions,'./private-operation-edition':privateEditions,
    });
    return {run:()=>scheduler.runScheduledAdjustedRisk(target,asOf),readPublic:reader.getHistoricalRiskMetrics,requests,saved};
  }
  const symbols=seed.provenance.map(row=>row.symbol).sort();
  const denied=()=>new Response(null,{status:503});
  for (const [name,prior] of [
    ['empty cache and private store',null],['legacy edition predates the handover',seed],
    ['invalid legacy provenance cannot block the first scheduled acquisition',{...seed,provenance:[]}],
  ]) {
    await t.test(name,async()=>{
      const h=harness(prior,denied);
      const outcome=await h.run();
      assert.deepEqual(await h.readPublic(),published);
      assert.deepEqual(h.requests.toSorted(),symbols);
      assert.equal(h.saved.length,0);
      assert.equal(outcome.status,'UNAVAILABLE');
      assert.equal(outcome.error,'TRANSPORT');
      assert.equal(outcome.effectiveDate,null);
      assert.equal(outcome.dataHash,null);
    });
  }
  await t.test('successful scheduled publication reads back the new edition, and a later migration can retain the same cut',async()=>{
    // Test transport only: put the fixture prices on the sessions of the test clock.
    const sessions=risk.riskSessionDates('2020-01-01',target);
    function chart(symbol) {
      const prices=symbol==='SPY' ? seed.spy : seed.sectors.find(row=>row.symbol===symbol).prices;
      return Response.json({chart:{result:[{
        meta:{symbol,currency:'USD',exchangeTimezoneName:'America/New_York',dataGranularity:'1d'},
        timestamp:sessions.slice(-prices.length).map(date=>Date.parse(date+'T15:00Z')/1000),
        indicators:{adjclose:[{adjclose:prices.map(row=>row.close)}]},
      }]}});
    }
    const h=harness(null,chart);
    const publishedOutcome=await h.run();
    assert.deepEqual(h.requests.toSorted(),symbols);
    assert.equal(h.saved.length,1);
    assert.equal(publishedOutcome.status,'PUBLISHED');
    assert.equal(publishedOutcome.effectiveDate,target);
    assert.equal(publishedOutcome.dataHash,h.saved[0].hash);
    assert.equal(publishedOutcome.stages.readBack,true);
    const previous=await risk.fetchHistoricalRiskSource({asOf,fetcher:url=>chart(new URL(url).pathname.split('/').at(-1))});
    const migration=harness(previous,denied);
    const held=await migration.run();
    assert.deepEqual(migration.requests.toSorted(),symbols);
    assert.equal(migration.saved.length,0);
    assert.equal(held.status,'RETAINED');
    assert.equal(held.effectiveDate,target);
    assert.equal(held.dataHash,publishedOutcome.dataHash);
  });
});
