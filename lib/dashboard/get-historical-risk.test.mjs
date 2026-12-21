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
