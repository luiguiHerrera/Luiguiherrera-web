import { novemberOfrFixture } from "../../scripts/qa-ofr-november-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import * as operations from "./operation-edition.ts";
import * as receipts from "../operations/receipts.ts";
import {runOperationalProcess} from "../operations/journal.ts";
import {parseOfrFsiCsv} from "./ofr-fsi.ts";
import * as ofrSource from "./ofr-fsi-source.ts";
import {expectedOfrObservation,ofrWithinReleaseWindow,ofrObservationStatus} from "./operations-targets.ts";

const require = createRequire(import.meta.url),ts=require("typescript");
const source=novemberOfrFixture(JSON.parse(readFileSync(new URL("./ofr-fsi-published.json",import.meta.url),"utf8")));
const initial={dataset:parseOfrFsiCsv(source.csv),refreshStatus:"current",retrievedAt:source.retrievedAt,sourceHash:source.sourceHash};
const initialDate=initial.dataset.observations.at(-1).date;
const instant = new Date(Date.parse(initialDate + "T17:15:00Z")+5*86_400_000);
const sha="a".repeat(40);
const request = new Request("https://test.invalid/api/cron/ofr-fsi",{headers:{authorization:"Bearer local-fixture"}});
function compile(file, dependencies, fetcher, now = () => instant) {
  const code=ts.transpileModule(readFileSync(new URL(file,import.meta.url),"utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const mod={exports:{}};
  const fixedDate=class extends Date{constructor(...date){super(...(date.length?date:[now()]));}static now(){return now().getTime();}};
  const req=k=>Object.hasOwn(dependencies,k)?dependencies[k]:assert.fail("Unexpected dependency "+k);
  new Function("require","exports","module","fetch","Date","process",code)(req,mod.exports,mod,fetcher,fixedDate,{env:{VERCEL_ENV:"production"}});
  return mod.exports;
}
function harness(fetcher, recoverScheduledFlows = async () => null, now = () => instant) {
  let publication=null,editionVersion=0,journalVersion=0;
  const journals=new Map(),invalidations=[];
  const store={
    async read(){return publication && {edition:structuredClone(publication),etag:String(editionVersion)};},
    async write(candidate,etag){assert.equal(etag,publication?String(editionVersion):undefined);publication=structuredClone(candidate);editionVersion++;},
  };
  const journalStore={
    async read(id){return journals.has(id)?structuredClone(journals.get(id)):null;},
    async write(id,journal,etag){assert.equal(etag,journals.get(id)?.etag??null);journals.set(id,{journal:structuredClone(journal),etag:String(++journalVersion)});},
    isConflict:()=>false
  };
  const models=compile("./scheduled-dashboard-models.ts",{
    "server-only":{}, "./legacy-operation-slot":{legacySlot:async()=>initial},
    "./mcclellan-source.mjs":{}, "./risk-history-source":{}, "./get-historical-risk":{}, "./risk-history-seed.json":{},
    "./ofr-fsi-source":ofrSource,"./get-ofr-fsi-data":{ofrSeed:initial,OFR_FSI_CACHE_TAG:"legacy"},
    "./get-mcclellan-data":{},"./private-operation-edition":{productionEditionStore:()=>store},
    "./operation-edition":operations, "./operations-targets":{ofrWithinReleaseWindow}
  },fetcher);
  const hosted={
    authorizeProductionCron:r=>r.headers.get("authorization")==="Bearer local-fixture"?null:new Response(null,{status:401}),
    executeHostedProcess:(id,target,r,work)=>runOperationalProcess({process:id,targetSession:target,store:journalStore,
      schedulerClaim:false,commit:sha,now},work)
  };
  const invalidate=(id,result)=>{if(result.stages?.persisted&&result.stages.readBack)invalidations.push(id);return result;};
  const deps={"@/lib/dashboard/scheduled-flows":{recoverScheduledFlows},"@/lib/operations/hosted":hosted,"@/lib/operations/receipts":receipts,
    "@/lib/dashboard/model-cache-invalidation":{invalidatePublishedModel:invalidate},"@/lib/dashboard/scheduled-dashboard-models":models,
    "@/lib/dashboard/operations-targets":{expectedOfrObservation}};
  return {GET:compile("../../app/api/cron/ofr-fsi/route.ts",deps,fetcher,now).GET,journals,store,invalidations,hosted,invalidate};
}
test("OFR route: upstream 503/429 or invalid HTTP 200 returns a durable failure with the unchanged economic date",async()=>{
  for(const [code,category] of [[503,"TRANSPORT"],[429,"RATE_LIMIT"],[200,"INVALID_DATA"]]){
    const h=harness(async()=>new Response("unusable content",{status:code}));
    const response=await h.GET(request);const receipt=await response.json();
    assert.equal(response.status,503);assert.equal(receipt.status,"RETAINED");assert.equal(receipt.error,category);
    assert.equal(receipt.effectiveDate,initialDate);assert.equal(receipt.receiptPersisted,true);
    assert.equal(receipt.stages.published,false);assert.equal(receipt.stages.acquired,code===200);
    assert.equal(await h.store.read(),null);assert.deepEqual(h.invalidations,[]);
    assert.equal(h.journals.get("ofr-fsi").journal.recent.at(-1).runId,receipt.runId);
  }
});
test("OFR route publishes a verified observation, invalidates the reader and deduplicates the same slot",async()=>{
  const target=expectedOfrObservation(instant.toISOString());assert.ok(target>initialDate);
  const last=source.csv.trimEnd().split(/\r?\n/).at(-1);
  const csv=source.csv.trimEnd()+"\n"+last.replace(initialDate,target)+"\n";
  let calls=0;const h=harness(async()=>{calls++;return new Response(csv);});
  const first=await h.GET(request);const published=await first.json();
  assert.equal(first.status,200);assert.equal(published.effectiveDate,target);assert.equal(published.dataHash,operations.hashData(csv));
  assert.equal(published.status,"PUBLISHED");assert.equal(published.stages.readBack,true);
  assert.equal((await h.store.read()).edition.value.dataset.observations.at(-1).date,target);
  assert.deepEqual(h.invalidations,["ofr-fsi"]);
  assert.equal((await (await h.GET(request)).json()).duplicate,true);assert.equal(calls,1);
});
test("risk route preserves three independent durable outcomes on sector denial, VX outage and adjusted publication",async()=>{
  const h=harness(async()=>assert.fail());
  const get=compile("../../app/api/cron/risk/route.ts",{
    "@/lib/operations/hosted":h.hosted,"@/lib/operations/receipts":receipts,
    "@/lib/dashboard/risk-history-source":{latestRiskSession:()=>initialDate},
    "@/lib/dashboard/model-cache-invalidation":{invalidatePublishedModel:h.invalidate},
    "@/lib/dashboard/scheduled-dashboard-models":{runScheduledAdjustedRisk:async()=>({status:"PUBLISHED",effectiveDate:initialDate,dataHash:source.sourceHash,
      stages:{sourceChecked:true,acquired:true,validated:true,persisted:true,published:true,readBack:true}})},
    "@/lib/dashboard/adapters/vix-term-structure":{runScheduledVx:async()=>({status:"RETAINED",error:"TRANSPORT",effectiveDate:initialDate,
      dataHash:"b".repeat(64),stages:{sourceChecked:true,acquired:false,readBack:true,published:false}})},
    "@/lib/dashboard/sector-scheduled":{runScheduledSectorRefresh:async()=>({status:"RETAINED",error:"AUTHORIZATION",effectiveDate:"2026-11-25",
      stages:{sourceChecked:false,acquired:false,published:false}})}
  }).GET;
  const response=await get(request);const {sector,adjusted,vx}=await response.json();
  assert.equal(response.status,503);assert.equal(sector.status,"RETAINED");assert.equal(adjusted.status,"PUBLISHED");
  assert.equal(vx.status,"RETAINED");assert.equal(vx.error,"TRANSPORT");assert.equal(sector.error,"AUTHORIZATION");
  assert.equal(new Set([sector.runId,adjusted.runId,vx.runId]).size,3);
  assert.deepEqual(new Set(h.journals.keys()),new Set(["sector-models","historical-risk","cboe-vx"]));
  const duplicate=await (await get(request)).json();
  for (const [id,receipt] of Object.entries({sector,adjusted,vx})) {
    const stored=h.journals.get(receipt.process).journal.recent;
    assert.equal(stored.length,1);assert.equal(stored[0].status,receipt.status);
    assert.equal(stored[0].dataHash,receipt.dataHash);assert.equal(receipt.receiptPersisted,true);
    assert.equal(duplicate[id].duplicate,true);assert.equal(duplicate[id].runId,receipt.runId);
    assert.equal(duplicate[id].status,receipt.status);
  }
});
test("an official file with a new row but missing index cannot publish a misleading OFR cutoff",async()=>{
  const target=expectedOfrObservation(instant.toISOString());const row=source.csv.trimEnd().split(/\r?\n/).at(-1).split(",");
  row[0]=target;row[1]="";
  const h=harness(async()=>new Response(source.csv.trimEnd()+"\n"+row.join(",")+"\n"));
  const response=await h.GET(request);const receipt=await response.json();
  assert.equal(response.status,503);assert.equal(receipt.status,"RETAINED");assert.equal(receipt.error,"PARTIAL_SOURCE");
  assert.equal(receipt.effectiveDate,initialDate);assert.equal(receipt.dataHash,source.sourceHash);
  assert.equal(await h.store.read(),null);assert.deepEqual(h.invalidations,[]);
});

test("OFR status and receipt stay independent of flow recovery and authentication precedes both",async()=>{
  const target=expectedOfrObservation(instant.toISOString());
  const last=source.csv.trimEnd().split(/\r?\n/).at(-1);
  const csv=source.csv.trimEnd()+"\n"+last.replace(initialDate,target)+"\n";
  let recoverCalls=0,sourceCalls=0;
  const h=harness(async()=>{sourceCalls++;return new Response(csv);},async()=>{recoverCalls++;throw Error('recovery unavailable');});
  const denied=await h.GET(new Request(request.url));assert.equal(denied.status,401);assert.equal(recoverCalls,0);assert.equal(sourceCalls,0);
  const response=await h.GET(request);const result=await response.json();
  assert.equal(response.status,200);assert.equal(result.status,'PUBLISHED');assert.equal(result.receiptPersisted,true);
  assert.equal(result.flowRecovery.status,'VERIFICATION_FAILED');assert.equal(result.flowRecovery.receiptPersisted,false);
  assert.equal(recoverCalls,1);assert.equal(sourceCalls,1);
  const retained=harness(async()=>new Response('unavailable',{status:503}),async()=>({process:'capital-flows',status:'UNCHANGED',receiptPersisted:true}));
  const failed=await retained.GET(request);const independent=await failed.json();assert.equal(failed.status,503);
  assert.equal(independent.status,'RETAINED');assert.equal(independent.flowRecovery.status,'UNCHANGED');
});

test("production OFR reader preserves the edition and reports a later failed cron even on a current cut",async()=>{
  let now = new Date("2026-12-01T17:20:00Z");
  const target = "2026-11-30";
  const csv = source.csv.trimEnd()+"\n"+source.csv.trimEnd().split(/\r?\n/).at(-1).replace(initialDate,target)+"\n";
  let calls = 0, failed = false;
  const h = harness(async()=>{calls++;return failed?new Response(null,{status:503}):new Response(csv);},undefined,()=>now);
  const first = await (await h.GET(request)).json();
  assert.equal(first.status,"PUBLISHED");
  const archived = await h.store.read();
  const next = {unstable_cache:cb=>cb};
  const getStatus = compile("./public-operation-status.ts",{
    "server-only":{}, "next/cache":next, "../operations/hosted":{readHostedJournal:async id=>h.journals.get(id).journal},
    "../operations/status-tag":{operationStatusTag:id=>id}, "./hosted-cache-loader":{hostedCacheLoader:cb=>cb}
  });
  const reader = compile("./get-ofr-fsi-data.ts",{
    "node:async_hooks":require("node:async_hooks"),"next/cache":next, "./hosted-cache-loader":{},
    "./ofr-fsi-published.json":source,"./ofr-fsi":{parseOfrFsiCsv},"./ofr-fsi-source":{refreshOfrFsiSnapshot:assert.fail},
    "./private-operation-edition":{getPublishedModel:async()=> (await h.store.read()).edition},
    "./public-operation-status":getStatus, "./operations-targets":{ofrObservationStatus}
  },assert.fail,()=>now);
  assert.equal((await reader.getOfrFsiData()).refreshStatus,"current");
  now = new Date("2026-12-02T17:20:00Z"); failed=true;
  const second = await (await h.GET(request)).json();
  assert.equal(second.status,"RETAINED");
  for (const [date,status] of [["2026-12-02","current"],["2026-12-03","pending"],["2026-12-04","delayed"]]) {
    now = new Date(date+"T17:20:00Z");
    const result = await reader.getOfrFsiData();
    assert.equal(result.sourceHash,first.dataHash);
    assert.equal(result.refreshStatus,"retained");
    assert.equal(result.observationStatus,status);
    assert.deepEqual(result.dataset,archived.edition.value.dataset);
  }
  assert.equal(calls,2);
  assert.deepEqual(await h.store.read(),archived);
});

test('only an explicitly missing flows journal permits the handover snapshot', async () => {
  const fact = {id:'eth',status:'UNCHANGED',effectiveDate:'2026-12-18',dataHash:sha};
  let journal = null;
  let readFails = false;
  const status = compile('./public-operation-status.ts', {
    'server-only': {}, 'next/cache': {unstable_cache: fn => fn},
    '../operations/hosted': {readHostedJournal: async () => {
      if (readFails) throw new Error('test transport unavailable');
      return journal;
    }},
    '../operations/status-tag': {operationStatusTag: id => id},
    './hosted-cache-loader': {hostedCacheLoader: fn => fn},
  });
  const read = () => status.publishedOperationState('capital-flows',fact.effectiveDate,sha,'eth');
  assert.equal(await read(),'no-flow-journal');
  assert.equal(await status.publishedOperationState('historical-risk',fact.effectiveDate,sha),'unverified');
  readFails = true;
  assert.equal(await read(),'unverified');
  readFails = false;
  journal = {recent:[]};
  assert.equal(await read(),'unverified');
  journal = {recent:[{...fact,items:[{...fact,dataHash:'b'.repeat(64)}]}]};
  assert.equal(await read(),'unverified');
  journal.recent[0].items = [fact];
  assert.equal(await read(),'verified');
});

test("OFR home and dashboard cannot inherit a regional cache older than the bundled cut", async () => {
  const bundle = JSON.parse(readFileSync(new URL("./ofr-fsi-published.json",import.meta.url),"utf8"));
  const now = () => new Date("2026-12-22T09:45:00Z");
  const latest = {...initial, dataset:parseOfrFsiCsv(bundle.csv),sourceHash:bundle.sourceHash,retrievedAt:bundle.retrievedAt};
  const edition = snapshot => ({value:snapshot,hash:snapshot.sourceHash,acquiredAt:snapshot.retrievedAt,
    date:snapshot.dataset.observations.at(-1).date});
  const read = (model, cached) => compile("./get-ofr-fsi-data.ts", {
    "node:async_hooks":require("node:async_hooks"),"next/cache":{unstable_cache:assert.fail},"./hosted-cache-loader":{},
    "./ofr-fsi-published.json":bundle,"./ofr-fsi":{parseOfrFsiCsv},
    "./ofr-fsi-source":{...ofrSource,refreshOfrFsiSnapshot:assert.fail},
    "./private-operation-edition":{getPublishedModel:async()=>model},
    "./legacy-operation-slot":{legacySlot:async()=>cached},
    "./public-operation-status":{publishedOperationState:async()=>"verified"},
    "./operations-targets":{ofrObservationStatus}
  },assert.fail,now).getOfrFsiData();
  for(const [model, cached] of [[null,initial],["unavailable",initial],[null,null],[null,latest],[edition(initial),null]]) {
    const result = await read(model,cached);
    assert.equal(result.sourceHash,bundle.sourceHash);
    assert.equal(result.dataset.observations.at(-1).date,"2026-12-17");
    assert.equal(result.refreshStatus,"retained");
    assert.equal(result.observationStatus,"pending");
  }
  // An independently verified next edition must still supersede the fallback.
  const nextRow = bundle.csv.trimEnd().split("\n").at(-1).replace("2026-12-17","2026-12-18");
  const newer = await ofrSource.refreshOfrFsiSnapshot(latest,async()=>new Response(bundle.csv+nextRow+"\n"),now);
  assert.notEqual(newer.sourceHash,bundle.sourceHash);
  assert.equal((await read(null,newer)).sourceHash,newer.sourceHash);
  const served = await read(edition(newer),initial);
  assert.equal(served.sourceHash,newer.sourceHash);
  assert.equal(served.refreshStatus,"current");
});
