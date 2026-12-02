import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { isClosed, sessionDates, researchSnapshot } from "../research/mcclellan-core.mjs";
import { buildMcClellanData, fetchMcClellanSource, McClellanSourceError } from "./mcclellan-source.mjs";

const asOf = "2026-11-23T17:00:00Z", commit = "a".repeat(40);
function fixture() {
  let total = 0;
  return { metadata: { universe: "S&P 500", total_stocks: 503, generated_at: "2026-11-23T15:00:00Z" },
    data: sessionDates("2024-11-22", "2026-11-20").map((date, i) => {
      const advances = 250 + Math.round(150 * Math.sin(i / 19)), declines = 500 - advances;
      return { date, advances, declines, net_advances: advances - declines, ad_line: total += advances - declines };
    }) };
}
function fetchFixture(snapshot = fixture()) {
  const calls = [], content = JSON.stringify(snapshot);
  return { calls, content, fetcher: async (url, options) => {
    calls.push({ url, options });
    return new Response(calls.length === 1 ? JSON.stringify([{ sha: commit }]) : content);
  } };
}
test("immutable bounded source fetch matches the existing calculation and never downloads prices", async () => {
  const f = fetchFixture(), source = await fetchMcClellanSource({ fetcher: f.fetcher, asOf });
  const expectedBlob = createHash("sha1").update(`blob ${Buffer.byteLength(f.content)}\0`).update(f.content).digest("hex");
  assert.equal(source.blob, expectedBlob);
  assert.equal(source.commit, commit);
  assert.ok(Number.isFinite(Date.parse(source.retrievedAt)));
  assert.equal(buildMcClellanData(source, asOf).sourceRetrievedAt, source.retrievedAt);
  assert.equal(buildMcClellanData({...source, retrievedAt: undefined}, asOf).sourceRetrievedAt, null);
  assert.equal(f.calls.length, 2);
  assert.ok(f.calls[1].url.includes(`/${commit}/advance-decline/ad_line_historical.json`));
  assert.ok(f.calls.every(c => c.options.cache === "no-store" && c.options.redirect === "error"));
  const data = buildMcClellanData(source, asOf), existing = researchSnapshot(source.snapshot, { asOf });
  assert.equal(data.cutoffDate, "2026-11-20");
  assert.equal(data.points.length, 251);
  assert.equal(data.points.at(-1).oscillator, existing.series.at(-1).oscillator);
  assert.equal(data.points.at(-1).summation, existing.series.at(-1).summation);
  assert.ok(data.points.every(p => !Object.keys(p).some(key => /price|close|open|high|low/i.test(key))));
});
test("freshness is recomputed from a saved good source; stale candidates cannot replace it", async () => {
  const f = fetchFixture(), source = await fetchMcClellanSource({ fetcher: f.fetcher, asOf });
  const later = "2026-11-24T15:00:00Z";
  assert.equal(buildMcClellanData(source, later).stale, true);
  assert.equal(buildMcClellanData(source, later).cutoffDate, "2026-11-20");
  const retry = fetchFixture();
  await assert.rejects(fetchMcClellanSource({ fetcher: retry.fetcher, asOf: later }), /Latest closed session/);
});

test("a delayed complete source remains readable without being admitted to the fresh cache", async () => {
  const f = fetchFixture();
  await assert.rejects(fetchMcClellanSource({ fetcher:f.fetcher, asOf:"2026-11-24T15:00:00Z" }), error => {
    assert.ok(error instanceof McClellanSourceError);
    const delayed = buildMcClellanData(error.validatedSource, "2026-11-24T15:00:00Z");
    assert.equal(delayed.stale, true);
    assert.equal(delayed.cutoffDate, "2026-11-20");
    assert.ok(delayed.points.length > 120);
    return true;
  });
});
test("HTTP errors, excessive bodies, wrong revisions and malformed source fail closed", async () => {
  for (const fetcher of [
    async () => new Response("limited", { status: 429 }),
    async () => new Response("x".repeat(100001)),
    async () => new Response("[]"),
    async () => new Response("{broken json"),
    async () => { throw new TypeError("fetch failed"); },
  ]) await assert.rejects(fetchMcClellanSource({ fetcher, asOf }), McClellanSourceError);
  const bad = fixture(); bad.data.splice(30, 1);
  const f = fetchFixture(bad);
  await assert.rejects(fetchMcClellanSource({ fetcher: f.fetcher, asOf }), McClellanSourceError);
});

const require = createRequire(import.meta.url), ts = require("typescript");
function cronHarness({ fail = false, environment = "production" } = {}) {
  const calls = [], logs = [];
  const compile = (file, deps, logger = console) => {
    const source = readFileSync(new URL(file,import.meta.url), "utf8");
    const code = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    const loaded = {exports:{}};
    new Function("require","module","exports","console",code)(deps,loaded,loaded.exports,logger);
    return loaded.exports;
  };
  const expected = {cutoff:"2026-11-20",hash:"c".repeat(64),commit:"a".repeat(40),blob:"b".repeat(40)};
  const invalidate = compile("./model-cache-invalidation.ts",name => {
    if(name==="next/cache")return {revalidateTag:(tag,p)=>calls.push(["tag",tag,p]),revalidatePath:path=>calls.push(["path",path])};
    if(name.endsWith("private-operation-edition"))return {editionTag:()=> "mc"};
    throw new Error(name);
  });
  const deps=name=>{
    if(name.endsWith("operations/hosted"))return {
      authorizeProductionCron(request) {
        if(environment!=="production") return new Response(null,{status:403});
        const expectedHeader=process.env.CRON_SECRET && "Bearer "+process.env.CRON_SECRET;
        return expectedHeader && expectedHeader===request.headers.get("authorization") ? null : new Response(null,{status:401});
      },
      async executeHostedProcess(id,target,request,work) {
        calls.push(["start",id,target]);
        return {...await work(),runId:"fixture",schedulerClaim:request.headers.get("user-agent")==="vercel-cron/1.0",receiptPersisted:true};
      }
    };
    if(name.endsWith("operations/receipts"))return {statusHttpCode:status=>status==="PUBLISHED"?200:503};
    if(name.endsWith("risk-history-source"))return {latestRiskSession:()=>expected.cutoff};
    if(name.endsWith("scheduled-dashboard-models"))return {
      runScheduledBreadth:async()=>{
        calls.push(["preflight"]);
        if(fail)return {status:"RETAINED",effectiveDate:expected.cutoff,sourceRevision:expected.commit,dataHash:expected.hash,stages:{sourceChecked:true,validated:false}};
        calls.push(["conditional-write"],["read-back"]);
        return {status:"PUBLISHED",effectiveDate:expected.cutoff,sourceRevision:expected.commit,dataHash:expected.hash,
          stages:{sourceChecked:true,acquired:true,validated:true,persisted:true,published:true,readBack:true}};
      },
      publishedBreadthBlob:async()=>expected.blob,
    };
    if(name.endsWith("model-cache-invalidation"))return invalidate;
    throw new Error(name);
  };
  const {GET}=compile("../../app/api/cron/mcclellan/route.ts",deps,{info:(...args)=>logs.push(args)});
  return {GET,calls,logs,expected};
}
test("cron rejects missing or incorrect authentication before acquisition and disables preview",async()=>{
  const previous=process.env.CRON_SECRET;
  try {
    for(const secret of [undefined,"test-only"]){
      if(secret)process.env.CRON_SECRET=secret;else delete process.env.CRON_SECRET;
      const h=cronHarness();
      assert.equal((await h.GET(new Request("https://test.invalid/api/cron/mcclellan"))).status,401);
      assert.deepEqual(h.logs,[]);assert.deepEqual(h.calls,[]);
    }
    const h=cronHarness({environment:"preview"});
    assert.equal((await h.GET(new Request("https://test.invalid/api/cron/mcclellan",{headers:{authorization:"Bearer test-only"}}))).status,403);
    assert.deepEqual(h.calls,[]);
  } finally {if(previous===undefined)delete process.env.CRON_SECRET;else process.env.CRON_SECRET=previous;}
});
test("successful cron invalidates only after archive write and read-back, then identifies the source in its log",async()=>{
  const previous=process.env.CRON_SECRET;process.env.CRON_SECRET="test-only";
  try{
    const h=cronHarness();
    const response=await h.GET(new Request("https://test.invalid/api/cron/mcclellan",{headers:{authorization:"Bearer test-only","user-agent":"vercel-cron/1.0"}}));
    assert.equal(response.status,200);
    const result={status:"PUBLISHED",runId:"fixture",refreshRequested:true,cutoffDate:h.expected.cutoff,
      sourceCommit:h.expected.commit,retainedPrevious:false,dataHash:h.expected.hash,receiptPersisted:true};
    assert.deepEqual(await response.json(),result);
    assert.deepEqual(h.logs,[["[dashboard:mcclellan:cron]",{...result,sourceBlob:h.expected.blob,scheduledUserAgent:true}]]);
    assert.deepEqual(h.calls,[["start","mcclellan",h.expected.cutoff],["preflight"],["conditional-write"],["read-back"],["tag","mc",{expire:0}],
      ...["/","/en","/dashboard","/en/dashboard"].map(path=>["path",path])]);
  }finally{if(previous===undefined)delete process.env.CRON_SECRET;else process.env.CRON_SECRET=previous;}
});
test("failed refresh preserves the known cut and never invalidates public routes",async()=>{
  const previous=process.env.CRON_SECRET;process.env.CRON_SECRET="test-only";
  try{
    const h=cronHarness({fail:true});
    const response=await h.GET(new Request("https://test.invalid/api/cron/mcclellan",{headers:{authorization:"Bearer test-only"}}));
    const result=await response.json();
    assert.equal(response.status,503);assert.equal(result.status,"RETAINED");assert.equal(result.refreshRequested,false);
    assert.equal(result.retainedPrevious,true);assert.equal(result.cutoffDate,h.expected.cutoff);
    assert.deepEqual(h.logs,[["[dashboard:mcclellan:cron]",{...result,sourceBlob:h.expected.blob,scheduledUserAgent:false}]]);
    assert.deepEqual(h.calls,[["start","mcclellan",h.expected.cutoff],["preflight"]]);
  }finally{if(previous===undefined)delete process.env.CRON_SECRET;else process.env.CRON_SECRET=previous;}
});

test("the hosted check follows the regular or early close and the protected provider buffer", () => {
  const { crons } = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"));
  const [entry] = crons.filter(cron => cron.path === "/api/cron/mcclellan");
  assert.equal(entry.schedule, "0 23 * * *");
  for (const [day, generated] of [
    ["2026-07-14", "2026-07-14T21:06:32Z"], // summer time, regular close
    ["2026-11-27", "2026-11-27T21:48:52Z"], // early close
    ["2026-11-30", "2026-11-30T22:06:32Z"],
    ["2026-12-01", "2026-12-01T22:06:25Z"],
  ]) {
    assert.equal(isClosed(day, day + "T17:00:00Z"), false);
    assert.ok(isClosed(day, generated));
    assert.ok(Date.parse(day + "T23:00:00Z") >= Date.parse(generated));
  }
});
