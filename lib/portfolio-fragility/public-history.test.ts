import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { decodePublicHistory, loadPublicHistory, PUBLIC_PACK_URL, PUBLIC_PACK_AVAILABLE, PUBLIC_PACK_REVIEW, PUBLIC_PACK_AVAILABLE_FROM } from "./public-history.ts";

const time = "2026-12-01T18:00:00Z";
const bytes = () => readFile(new URL("../../public"+PUBLIC_PACK_URL,import.meta.url));
function asBuffer(bytes:ArrayLike<number>) { return Uint8Array.from(bytes).buffer; }

test("published dataset has source-backed attribution and only the five admitted histories", async () => {
  const bundle = await bytes();
  const data = await decodePublicHistory(asBuffer(bundle), time);
  assert.deepEqual(Object.keys(data.receipt!.identities).sort(), ["EWJ","FXI","GLD","SPY","TLT"]);
  assert.equal(data.rows.length, 731*5);
  assert.equal(data.receipt!.publicSource?.edition,"2026-11-30");
  const parsed = JSON.parse(bundle.toString());
  assert.equal(parsed.series.length,6);
  const review = await readFile(new URL("../../docs/research/pfl-spy-source-check-20261201.json",import.meta.url));
  const reviewHash = createHash("sha256").update(Uint8Array.from(review)).digest("hex");
  const spy = parsed.series.find((s:{ticker:string})=>s.ticker==="SPY");
  assert.equal(spy.windowReview.sha256,reviewHash);
  assert.deepEqual(spy.limitations,["DISTRIBUTION_CHECK_UNRESOLVED"]);
  assert.equal(JSON.parse(review.toString()).days_tested,730);
  assert.deepEqual(Object.keys(data.receipt!.identities).sort(),[...PUBLIC_PACK_AVAILABLE].sort());
  assert.deepEqual(parsed.series.filter((s:{limitations:string[];windowReview?:unknown})=>s.limitations.length && !s.windowReview).map((s:{ticker:string})=>s.ticker).sort(),[...PUBLIC_PACK_REVIEW].sort());
  assert.equal(data.receipt!.publicSource!.acquiredUtc.slice(0,10),PUBLIC_PACK_AVAILABLE_FROM);
  for (const series of parsed.series) {
    assert.equal("close" in series,false);
    assert.equal("distributions" in series,false);
  }
  for (const asset of Object.keys(data.receipt!.identities)) {
    const rows=data.rows.filter(row=>row.assetId===asset);
    assert.equal(rows[0].date,"2024-01-02");
    assert.equal(rows.at(-1)!.date, "2026-11-30");
    assert.ok(rows.every(row=>row.returnBasis==="TOTAL_RETURN" && row.source.includes("https://etfiq.com/funds/"+asset.toLowerCase())));
    assert.ok(rows[0].closedDates!.includes("2025-01-09"));
    assert.ok(rows.every(row=>!row.closedDates!.includes(row.date)));
  }
});

test("reject an altered field, a truncated download and an oversized payload", async () => {
  const data=await bytes();
  const changed=Buffer.from(data.toString().replace("2026-11-30","2026-11-29"));
  for (const sample of [changed,data.subarray(0,data.length-1),new Uint8Array(200001)]) {
    await assert.rejects(decodePublicHistory(asBuffer(sample),time),/PUBLIC_PACK_INVALID/);
  }
});


test("the protected preview authenticates only to its own fixed asset; public requests omit credentials",async t=>{
  const original=process.env.NEXT_PUBLIC_VERCEL_ENV;
  t.after(()=>{ if (original===undefined) delete process.env.NEXT_PUBLIC_VERCEL_ENV; else process.env.NEXT_PUBLIC_VERCEL_ENV=original; });
  const calls:{url:string; options?:RequestInit}[]=[];
  t.mock.method(globalThis,"fetch",async (url:string,options?:RequestInit)=>{
    calls.push({url,options});
    return new Response(null,{status:503});
  });
  for (const [environment,credentials] of [["preview","same-origin"],["production","omit"],["development","omit"],["","omit"]]) {
    process.env.NEXT_PUBLIC_VERCEL_ENV=environment;
    await assert.rejects(loadPublicHistory(),/PUBLIC_PACK_UNAVAILABLE/);
    const call=calls.pop()!;
    assert.equal(call.url,PUBLIC_PACK_URL);
    assert.ok(/^\/pfl\/[a-z0-9.-]+$/.test(call.url));
    assert.deepEqual(call.options,{credentials,mode:"same-origin",referrerPolicy:"no-referrer",redirect:"error"});
  }
});

test("chunked public editions have a decoded byte cap even without content-length",async t=>{
  let cancelled=false;
  const body=new ReadableStream<Uint8Array>({
    pull(controller){controller.enqueue(new Uint8Array(80_000));},
    cancel(){cancelled=true;},
  });
  t.mock.method(globalThis,"fetch",async()=>new Response(body));
  await assert.rejects(loadPublicHistory(),/PUBLIC_PACK_UNAVAILABLE/);
  assert.equal(cancelled,true);
});
