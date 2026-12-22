import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {createRequire} from 'node:module';
import ts from 'typescript';
const realRequire=createRequire(import.meta.url);
function compile(file, require, clock = Date, runtime = process){const loaded={exports:{}};const source=readFileSync(new URL(file,import.meta.url),'utf8');const js=ts.transpileModule(source,{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;new Function('require','module','exports','Date','process',js)(require,loaded,loaded.exports,clock,runtime);return loaded.exports;}
test('Home and both dashboard consumers share one capture and the unchanged legacy calculation',async()=>{
 const calls={};const loaded=name=>{calls[name]=(calls[name]||0)+1;};const legacy={current:'Incompleto',regimeScore:null,confidence:null};
 const providers={
  getSectorEtfsData:async()=>{loaded('sector');return {module:{id:'sectors'},rotation:null,quantRisk:null};},
  getBtcEtfFlowsData:async()=>{loaded('legacyBtc');return {module:{id:'btc-flows'}};},
  getVixData:async()=>{loaded('vix');return {module:{id:'vix'}};},
  getVixTermStructureData:async()=>null,getGldFlowPressure:async()=>null,
  getMcClellanData:async()=>{loaded('breadth');return null;},
  getPublishedCapitalFlows:async()=>{loaded('newFlows');return [{id:'btc'},{id:'ewj'}];},
  getRadarRows:()=>[],
  buildRegimeSummary:()=>legacy,
 };
 let cached;
 const req=id=>{
  if(id==='react')return {cache:fn=>fn};
  if(id==='next/cache.js')return {unstable_cache:fn=>()=>cached??=(fn())};
  if(id==='node:crypto')return realRequire(id);
  if(id.includes('dashboard/')||id.startsWith('./'))return providers;
  throw new Error('Unexpected dependency '+id);
 };
 const dashboard=compile('./get-dashboard-data.ts',req);
 const financialEnvironment={sourceHash:'shared-ofr-fixture'};
 const home=compile('./get-home-dashboard-preview-data.ts',name=>name==='./get-ofr-fsi-data'?{getOfrFsiData:async()=>financialEnvironment}:dashboard);
 const [a,b,c]=await Promise.all([dashboard.getDashboardData(),dashboard.getDashboardData(),home.getHomeDashboardPreviewData()]);
 assert.deepEqual(a,b);assert.equal(c.regimeSummary,a.regimeSummary);assert.equal(c.marketContext.id,a.marketContext.id);assert.equal(c.marketContext.capturedAt,a.marketContext.capturedAt);
 assert.deepEqual(calls,{sector:3,legacyBtc:1,vix:1,breadth:1,newFlows:1});assert.deepEqual(a.marketContext.flows.map(f=>f.id),['btc','ewj']);assert.equal(c.regimeSummary,legacy);assert.equal(c.financialEnvironment,financialEnvironment);
});

test('a same-close publication is visible on the next production render while the five-minute capture is warm', async () => {
  let shortCapture, volatileReads = 0, edition = 1;
  const {AsyncLocalStorage} = realRequire('node:async_hooks');
  const scopes = new AsyncLocalStorage();
  const next = {unstable_cache: fn => () => shortCapture ??= scopes.run('capture', fn)};
  const checkReader = () => assert.notEqual(scopes.getStore(), 'capture');
  const providers = {
    getBtcEtfFlowsData: async () => { volatileReads++; return {module:{id:'BTC'}}; },
    getVixData: async () => ({module:{id:'VIX'}}), getGldFlowPressure: async () => null,
    getSectorEtfsData: async () => ({module:{id:'sectors'}}), buildRegimeSummary: () => ({}), getRadarRows: () => [],
    getVixTermStructureData: async () => { checkReader(); return {edition}; },
    getMcClellanData: async () => { checkReader(); return {cutoffDate:'2026-12-01', edition}; },
    getPublishedCapitalFlows: async () => { checkReader(); return [{cutoffDate:'2026-12-01', edition}]; },
  };
  const runtime = {env:{VERCEL_ENV:'production'}};
  const dashboard = compile('./get-dashboard-data.ts', name => name === 'next/cache.js' ? next
    : name === 'react' ? {cache:fn=>fn} : name === 'node:crypto' ? realRequire(name) : providers, Date, runtime);
  const home = compile('./get-home-dashboard-preview-data.ts', name => name.includes('get-ofr')
    ? {getOfrFsiData: async () => ({})} : dashboard);
  const first = await home.getHomeDashboardPreviewData();
  edition++;
  const second = await dashboard.getDashboardData();
  assert.equal(volatileReads, 1);
  assert.equal(second.vixTermStructure.edition, 2);
  assert.equal(second.marketContext.breadth.edition, 2);
  assert.equal(second.marketContext.flows[0].edition, 2);
  assert.notEqual(first.marketContext.id, second.marketContext.id);
});

test('removing the sector index preserves every other published quantitative value',async()=>{
 const math=await import('./math.ts');
 const current=await import('./risk-models.ts');
 // Original lib/dashboard/risk-models.ts at af4329a8ffdc02cc783421144a1d1b90862503e8.
 const source = readFileSync(new URL('../../scripts/qa-dashboard-historical/fixtures/risk-models-af4329a8.ts.txt', import.meta.url), 'utf8');
 assert.equal(createHash('sha256').update(source).digest('hex'), 'd13513032ff1fd3815a53e40e1845695cd056b847a729dc4b5078f06504aa5fd');
 const loaded={exports:{}};const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('require','module','exports',js)(()=>math,loaded,loaded.exports);
 for(const [amplitude,reading,dispersion] of [[0,'mixta',0],[.001,'growth',2],[.03,'defensiva',9],[.07,'cíclica',5]]){
  const sectors=Array.from({length:11},(_,i)=>({group:i<3?'defensive':i<7?'growth':'cyclical',dailyReturns:Array.from({length:100},(_,n)=>amplitude*Math.sin(n*.67+i*.03))}));
  const metrics={reading,sectorDispersion1w:dispersion,sectorDispersion1m:dispersion};
  const before=loaded.exports.buildQuantRiskData(sectors,metrics,'2026-11-24');const after=current.buildQuantRiskData(sectors,metrics,'2026-11-24');
  const {fragilityScore,fragilityLabel,fragilityInterpretation,...preserved}=before;
  assert.deepEqual(after,preserved);
  assert.equal('fragilityScore' in after,false);assert.equal('fragilityLabel' in after,false);assert.equal('fragilityInterpretation' in after,false);
  assert.equal(typeof fragilityScore,'number');assert.equal(typeof fragilityLabel,'string');assert.equal(typeof fragilityInterpretation,'string');
  const legacy={...before,fragilityComponents:[],fragilityUsesEwmaFallback:true};
  assert.deepEqual(current.withoutRetiredSectorIndex(legacy),after);
  assert.equal('fragilityScore' in legacy,true,'retiring cached fields must not mutate the retained source');
 }
});

test('sector recovery is independent of an already cached aggregate containing other market sources',async()=>{
 let common,calls=0,sectors=0;
 const req=name=>{
  if(name==='react')return {cache:fn=>fn};
  if(name==='next/cache.js')return {unstable_cache:fn=>()=>common??=fn()};
  if(name==='node:crypto')return realRequire(name);
  if(name.includes('sector-etfs'))return {getSectorEtfsData:async()=>({module:{id:'sectors'},rotation:null,quantRisk:{dataStatus:++sectors===1?'unavailable':'delayed',lastUpdated:'2026-11-25',ewmaVolAnnualized:sectors===1?null:18.4}})};
  return {getBtcEtfFlowsData:async()=>{calls++;return {module:{id:'btc-flows'}};},getVixData:async()=>({module:{id:'vix'}}),
    getVixTermStructureData:async()=>null,getGldFlowPressure:async()=>null,getMcClellanData:async()=>null,getPublishedCapitalFlows:async()=>[],
    buildRegimeSummary:()=>({current:'Incompleto'}),getRadarRows:()=>[]};
 };
 const {getDashboardData}=compile('./get-dashboard-data.ts',req);
 const unavailable=await getDashboardData(),retained=await getDashboardData();
 assert.equal(unavailable.quantRisk.ewmaVolAnnualized,null);assert.equal(retained.quantRisk.ewmaVolAnnualized,18.4);
 assert.equal(calls,1);assert.equal(sectors,2);assert.equal(unavailable.marketContext.capturedAt,retained.marketContext.capturedAt);
});

test('the first home and dashboard reads after inactivity use the validated source editions in the same response', async () => {
  const {AsyncLocalStorage} = await import('node:async_hooks');
  globalThis.AsyncLocalStorage = AsyncLocalStorage;
  const {unstable_cache} = realRequire('next/cache.js');
  const {workAsyncStorage} = realRequire('next/dist/server/app-render/work-async-storage.external.js');
  let instant = Date.parse('2026-11-30T08:31:58.924Z');
  let cutoff = '2026-11-27', amount = 1529.1, acquisitions = 0;
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [instant])); }
    static now() { return instant; }
  }
  const entries = new Map();
  const cache = {
    generateSimpleCacheKey: async key => key,
    get: async key => { const entry = entries.get(key); return entry ? {value: entry.value, isStale: instant - entry.at >= entry.value.revalidate * 1000} : null; },
    set: async (key, value) => { entries.set(key, {value, at: instant}); },
  };
  const providers = {
    getBtcEtfFlowsData: async () => ({module:{id:'BTC'}}), getVixData: async () => ({module:{id:'VIX'}}),
    getVixTermStructureData: async () => null, getGldFlowPressure: async () => null,
    getMcClellanData: async () => ({cutoffDate:cutoff, stale:false}),
    getPublishedCapitalFlows: async () => { acquisitions++; return [{id:'sp500',cutoffDate:cutoff,amount,refreshStatus:'current'}]; },
    getSectorEtfsData: async () => ({module:{id:'sectors'}}), buildRegimeSummary: () => ({}), getRadarRows: () => [],
  };
  function instance() {
    const dashboard = compile('./get-dashboard-data.ts', name => name === 'react' ? {cache:fn=>fn}
      : name === 'node:crypto' ? realRequire(name) : name === 'next/cache.js' ? {unstable_cache} : providers, Clock);
    const home = compile('./get-home-dashboard-preview-data.ts', name => name.includes('get-ofr') ? {getOfrFsiData:async()=>({})} : dashboard, Clock);
    return {dashboard:dashboard.getDashboardData,home:home.getHomeDashboardPreviewData};
  }
  async function request(route, read) {
    const store = {route,incrementalCache:cache,isStaticGeneration:false,nextFetchId:1,pendingRevalidates:{}};
    const response = await workAsyncStorage.run(store,read);
    await Promise.all(Object.values(store.pendingRevalidates));
    return response.marketContext;
  }
  const original = await request('/',instance().home);
  assert.equal(original.flows[0].cutoffDate, '2026-11-27');
  instant = Date.parse('2026-12-02T09:16:20Z'); cutoff = '2026-12-01'; amount = -5947.8;
  const warmCacheColdProcess = instance();
  const observed = await Promise.all([
    request('/',warmCacheColdProcess.home),request('/en',warmCacheColdProcess.home),
    request('/dashboard',warmCacheColdProcess.dashboard),request('/en/dashboard',warmCacheColdProcess.dashboard),
  ]);
  for (const context of observed) {
    assert.equal(context.breadth.cutoffDate,cutoff);
    assert.deepEqual(context.flows,[{id:'sp500',cutoffDate:cutoff,amount,refreshStatus:'current'}]);
    assert.equal(context.capturedAt, new Clock().toISOString());
    assert.equal(context.id,observed[0].id); assert.notEqual(context.id,original.id);
  }
  assert.equal(acquisitions,2,'stale readers share the in-flight source acquisition');
});

test('cold public dashboard, home and weekly builder propagate independent errors by identity', async () => {
  const sources = ['sector', 'vix'];
  const errors = [
    new TypeError('unexpected adapter defect'),
    Object.assign(new Error('redirect'), {digest: 'NEXT_REDIRECT;replace;/offline;307;'}),
    Object.assign(new Error('dynamic'), {digest: 'DYNAMIC_SERVER_USAGE'}),
  ];
  for (const source of sources) for (const error of errors) {
    const sector = {module: {id: 'sectors'}, rotation: null, quantRisk: {dataStatus: 'unavailable'}};
    const providers = {
      getSectorEtfsData: async () => { if (source === 'sector') throw error; return sector; },
      getVixData: async () => { if (source === 'vix') throw error; return {module: {id: 'vix'}}; },
      getBtcEtfFlowsData: async () => ({module: {id: 'btc-flows'}}),
      getVixTermStructureData: async () => null, getGldFlowPressure: async () => null,
      getMcClellanData: async () => null, getPublishedCapitalFlows: async () => [],
    };
    const dashboard = compile('./get-dashboard-data.ts', name => {
      if (name === 'react') return {cache: fn => fn};
      if (name === 'next/cache.js') return {unstable_cache: fn => fn};
      if (name === 'node:crypto') return realRequire(name);
      return providers;
    });
    const home = compile('./get-home-dashboard-preview-data.ts', name =>
      name === './get-ofr-fsi-data' ? {getOfrFsiData: async () => null} : dashboard);
    const weekly = compile('../reports/build-weekly-report-data.ts', name =>
      name.endsWith('get-dashboard-data') ? dashboard : {getOptionsProxyData: async () => null});
    for (const reader of [dashboard.getDashboardData, home.getHomeDashboardPreviewData, weekly.buildWeeklyReportData]) {
      await assert.rejects(reader(), actual => actual === error);
    }
  }
});
