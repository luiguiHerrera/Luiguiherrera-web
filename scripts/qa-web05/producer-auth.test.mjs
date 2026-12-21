import assert from "node:assert/strict";
import * as crypto from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { statusHttpCode } from "../../lib/operations/receipts.ts";

const root = new URL("../../", import.meta.url);
const schedule = JSON.parse(readFileSync(new URL("vercel.json", root))).crons;
const expectedCalls = {
  "capital-flows": ["flows"],
  "mcclellan": ["mcclellan", "breadth-receipt"],
  "ofr-fsi": ["ofr-fsi", "flow-recovery"],
  "risk": ["historical-risk", "sector-models", "cboe-vx"],
  "statistical-levels-watch": ["watch"],
};
const workerSecret = "synthetic-web05-cron";
const readerSecret = "synthetic-web05-reader";

function loadSource(path, imports, env) {
  const source = readFileSync(new URL(path, root), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports, Response, TextEncoder, process: { env },
    require(name) {
      assert.ok(Object.hasOwn(imports, name), "Unsimulated import: " + name);
      return imports[name];
    },
  }, { filename: path });
  return exports;
}

for (const { path } of schedule) {
  const name = path.split("/").at(-1);
  test("production credential admission: " + name, async () => {
    const env = { NODE_ENV: "production", VERCEL_ENV: "production", OPERATIONS_READ_SECRET: readerSecret };
    const calls = [];
    const receipt = { status: "UNCHANGED", stages: { validated: true }, receiptPersisted: false };
    const called = (name, value) => { calls.push(name); return value; };
    // Compile the actual guard. This harness grants no network, Blob SDK or host environment.
    const hosted = loadSource("lib/operations/hosted.ts", {
      "node:crypto": crypto, "next/cache.js": {}, "./status-tag.ts": {},
      "@vercel/blob": {}, "./production-blob.ts": {}, "./journal.ts": {}, "./receipts.ts": {},
    }, env);
    const route = loadSource("app" + path + "/route.ts", {
      "@/lib/operations/hosted": {
        authorizeProductionCron: hosted.authorizeProductionCron,
        executeHostedProcess: async id => called(id, receipt),
      },
      "@/lib/operations/receipts": { statusHttpCode },
      "@/lib/dashboard/scheduled-flows": {
        runScheduledFlows: async () => called("flows", receipt),
        recoverScheduledFlows: async () => called("flow-recovery", null),
      },
      "@/lib/dashboard/operations-targets": { expectedOfrObservation: () => "2026-12-03" },
      "@/lib/dashboard/risk-history-source": { latestRiskSession: () => "2026-12-03" },
      "@/lib/dashboard/scheduled-dashboard-models": { publishedBreadthBlob: async () => called("breadth-receipt", null) },
      "@/lib/dashboard/model-cache-invalidation": {}, "@/lib/dashboard/sector-scheduled": {},
      "@/lib/dashboard/adapters/vix-term-structure": {}, "node:crypto": crypto,
      "@/lib/statistical-levels/producer-watch": { inspectProducerSlot: async () => called("watch", { ok: true }) },
      "@/lib/statistical-levels/published-data": {},
    }, env);

    for (const [label, configured, offered, status] of [
      ["unset on both sides", undefined, undefined, 401],
      ["unset on server", undefined, workerSecret, 401],
      ["missing bearer", workerSecret, undefined, 401],
      ["incorrect bearer", workerSecret, "incorrect-web05-cron", 401],
      ["supervisor credential", workerSecret, readerSecret, 401],
      ["overlapping credentials", readerSecret, readerSecret, 401],
      ["valid bearer", workerSecret, workerSecret, 200],
    ]) {
      if (configured === undefined) delete env.CRON_SECRET;
      else env.CRON_SECRET = configured;
      calls.length = 0;
      const headers = { "user-agent": "vercel-cron/1.0" };
      if (offered !== undefined) headers.authorization = "Bearer " + offered;
      const response = await route.GET(new Request("http://127.0.0.1" + path, { headers }));
      assert.equal(response.status, status, label);
      assert.match(response.headers.get("cache-control"), /no-store/, label);
      assert.deepEqual(calls, status === 401 ? [] : expectedCalls[name], label);
      if (status === 401) assert.deepEqual(await response.json(), { error: "Unauthorized" }, label);
    }
    for (const environment of ["preview", "development", ""]) {
      env.VERCEL_ENV = environment;
      env.CRON_SECRET = workerSecret;
      calls.length = 0;
      const response = await route.GET(new Request("http://127.0.0.1" + path, {
        headers: { authorization: "Bearer " + workerSecret },
      }));
      assert.equal(response.status, 403);
      assert.deepEqual(calls, []);
    }
  });
}
