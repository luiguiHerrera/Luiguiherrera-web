import test from "node:test";
import assert from "node:assert/strict";
import { hashData, DataAttemptError, publishEdition, sourceErrorCategory, type Edition, type EditionStore } from "./operation-edition.ts";
import { expectedOfrObservation, ofrWithinReleaseWindow } from "./operations-targets.ts";
import { recordedOutcome } from "../operations/receipts.ts";

const edition = (date: string, value: string): Edition<string> => ({date,value,hash:hashData(value),acquiredAt:"2026-12-03T20:00:00Z"});
const old = edition("2026-12-01","old"), fresh = edition("2026-12-02","new");
const options = {target:"2026-12-02",initial:async () => old,fetch:async () => fresh};
function memory(initial: Edition<string>|null = old) {
  let value = initial, version = 1;
  const store:EditionStore<string> = {
    read:async () => value && {edition:structuredClone(value),etag:String(version)},
    write:async (next,etag) => {
      if (value && etag !== String(version) || !value && etag) throw new Error("conflict");
      value = structuredClone(next);
      version++;
    }
  };
  return store;
}
test("a publication needs a conditional write and an identical archive read",async()=>{
  const store=memory(); const result=await publishEdition(store,options);
  assert.equal(recordedOutcome(result,"historical-risk").status,"PUBLISHED");
  assert.deepEqual([result.previousDate,result.effectiveDate,result.dataHash], [old.date,fresh.date,fresh.hash]);
  assert.equal(result.stages?.readBack,true);
  assert.equal((await store.read())?.edition.value,"new");
  const second=await publishEdition(store,options);
  assert.equal(second.status,"UNCHANGED");assert.equal(second.stages?.published,false);
  assert.equal((await store.read())?.etag,"2");
});
test("materializing a legacy edition records persistence without inventing a new publication",async()=>{
  const store=memory(null); const result=await publishEdition(store,{...options,target:old.date,fetch:async()=>old});
  assert.equal(result.status,"UNCHANGED");assert.equal(result.stages?.persisted,true);assert.equal(result.stages?.published,false);
  assert.equal((await store.read())?.edition.hash,old.hash);
});
test("a race does not certify our write or roll back the winning cutoff",async()=>{
  const store=memory(),write=store.write;
  store.write=async (_candidate,etag)=>{await write(edition(fresh.date,"winner"),etag);throw new Error("conflict");};
  const result=await publishEdition(store,options);
  assert.equal(result.status,"VERIFICATION_FAILED");assert.equal(result.error,"CONFLICT");
  assert.equal(result.effectiveDate,fresh.date);assert.equal((await store.read())?.edition.value,"winner");
});
test("unreadable archive blocks acquisition, ambiguous read-back blocks claims",async()=>{
  const store=memory();let fetches=0;
  store.read=async()=>{throw new Error("unavailable");};
  assert.equal((await publishEdition(store,{...options,fetch:async()=>{fetches++;return fresh;}})).status,"VERIFICATION_FAILED");assert.equal(fetches,0);
  const displaced=memory();const read=displaced.read;let reads=0;
  displaced.read=async()=>{if(++reads>1)throw new Error("storage");return read();};
  const result=await publishEdition(displaced,options);
  assert.equal(result.status,"VERIFICATION_FAILED");assert.equal(result.stages?.persisted,true);
  assert.equal(result.stages?.published,false);assert.equal(result.stages?.readBack,false);
});
test("upstream 429/503, corrupt data, wrong identity, or missing sessions preserves the previous date and bytes",async()=>{
  for (const [error,expected] of [
    [new Error("Adjusted history HTTP 429"),"RATE_LIMIT"],[new Error("Source HTTP 503"),"TRANSPORT"],
    [new SyntaxError("Malformed document"),"INVALID_DATA"],[new Error("Unexpected source universe"),"IDENTITY"],
    [new DataAttemptError("PARTIAL_SOURCE",true),"PARTIAL_SOURCE"],[new DataAttemptError("STALE",true),"STALE"]
  ] as const){
    const store=memory(); const before=await store.read();
    const r=await publishEdition(store,{...options,fetch:async()=>{throw error;}});
    assert.equal(sourceErrorCategory(error),expected);assert.equal(r.error,expected);
    assert.equal(r.status,"RETAINED");assert.equal(r.effectiveDate,old.date);assert.deepEqual(await store.read(),before);
  }
  const empty=await publishEdition(memory(null),{...options,initial:async()=>null,fetch:async()=>{throw Error("Source HTTP 503");}});
  assert.equal(empty.status,"UNAVAILABLE");assert.equal(empty.effectiveDate,null);
});
test("older, incomplete, unrepresentable or future candidates never replace the archive",async()=>{
  for(const [date,status] of [["2026-11-30","STALE"],["2026-02-31","INTEGRITY"],["2026-12-04","INTEGRITY"]]){
    const store=memory();const result=await publishEdition(store,{...options,fetch:async()=>edition(date,"new")});
    assert.equal(result.status,"RETAINED");assert.equal(result.error,status);assert.equal((await store.read())?.edition.hash,old.hash);
  }
  const store=memory();assert.equal((await publishEdition(store,{...options,continuous:()=>false})).error,"PARTIAL_SOURCE");
  assert.equal((await store.read())?.edition.hash,old.hash);
});
test("verified unchanged source within its publication window is pending; stale source outside is retained",async()=>{
  assert.equal((await publishEdition(memory(),{...options,fetch:async()=>old,allowPending:()=>true})).status,"PENDING_SOURCE");
  assert.equal((await publishEdition(memory(),{...options,fetch:async()=>old})).status,"RETAINED");
});
test("OFR target uses two preceding business days and does not advance on holidays or Sundays",()=>{
  assert.equal(expectedOfrObservation("2026-12-02T17:15:00Z"),"2026-11-30");
  assert.equal(expectedOfrObservation("2026-11-27T17:15:00Z"),"2026-11-24");
  assert.equal(expectedOfrObservation("2026-11-29T17:15:00Z"),"2026-11-24");
  assert.equal(expectedOfrObservation("2026-11-12T17:15:00Z"),"2026-11-09");
  assert.equal(ofrWithinReleaseWindow("2026-11-27","2026-12-02T17:15:00Z"),true);
  assert.equal(ofrWithinReleaseWindow("2026-11-25","2026-12-02T17:15:00Z"),false);
});
test("an unchanged candidate cannot attest to an older archive after a concurrent revision",async()=>{
  const base=memory(),read=base.read;let reads=0;
  base.read=async()=>{if(++reads===2)await base.write(edition(old.date,"revision"),"1");return read();};
  const r=await publishEdition(base,{...options,target:old.date,fetch:async()=>old});
  assert.equal(r.status,"VERIFICATION_FAILED");assert.equal(r.error,"CONFLICT");
  assert.equal(r.dataHash,hashData("revision"));assert.equal(r.stages?.published,false);
});

test("a cold read with identical economics and a different source revision cannot certify the write",async()=>{
  const store=memory(), write=store.write;
  const candidate={...fresh,revision:"a".repeat(40)};
  store.write=(value,etag)=>write({...value,revision:"b".repeat(40)},etag);
  const result=await publishEdition(store,{...options,fetch:async()=>candidate});
  assert.equal(result.status,"VERIFICATION_FAILED");
  assert.equal(result.error,"READER");
  assert.equal(result.sourceRevision,"b".repeat(40));
  assert.equal(result.stages?.readBack,false);
  assert.equal(result.stages?.published,false);
});
