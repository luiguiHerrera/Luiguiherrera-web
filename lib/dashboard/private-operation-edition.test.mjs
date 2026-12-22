import { novemberOfrFixture } from "../../scripts/qa-ofr-november-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import * as targets from "./operations-targets.ts";
import * as operations from "./operation-edition.ts";
import {parseOfrFsiCsv} from "./ofr-fsi.ts";
import {refreshOfrFsiSnapshot, compareOfrHistory, ofrHandover} from "./ofr-fsi-source.ts";

const require = createRequire(import.meta.url), ts=require("typescript");
const source=readFileSync(new URL("./private-operation-edition.ts",import.meta.url),"utf8");
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
const seed=novemberOfrFixture(JSON.parse(readFileSync(new URL("./ofr-fsi-published.json",import.meta.url),"utf8")));
const previous={dataset:parseOfrFsiCsv(seed.csv),retrievedAt:seed.retrievedAt,sourceHash:seed.sourceHash,refreshStatus:"current"};
const archive=s=>({value:s,date:s.dataset.observations.filter(p=>p.fsi!==null).at(-1).date,hash:s.sourceHash,acquiredAt:s.retrievedAt});
function harness(env="production") {
  const runtime = {env:{VERCEL_ENV:env,VERCEL_DEPLOYMENT_ID:"test-a"}};
  let body=null, version=0,weak=false;const calls=[];
  const sdk={
    get:async (path,options)=>{
      calls.push({type:"read",path,options});
      return body && {statusCode:200,stream:new Response(body).body,blob:{etag:(weak?'W/':'')+'"'+version+'"',size:Buffer.byteLength(body)}};
    },
    put:async (path,value,options)=>{
      calls.push({type:"write",path,options});
      if(body && options.ifMatch!=='"'+version+'"' || !body && options.allowOverwrite)throw Error('conflict');
      body=value;version++;
    }
  };
  const make=()=>{
    const loaded={exports:{}};
    const deps=k=>{
      if(k==="server-only")return {};
      if(k==="next/cache")return {unstable_cache:cb=>cb};
      if(k.endsWith("/production-blob.ts"))return sdk;
      if(k.endsWith("operation-edition"))return operations;
      if(k.endsWith("hosted-cache-loader"))return {hostedCacheLoader:cb=>cb.bind(undefined)};
      throw Error(k);
    };
    new Function("require","module","exports","process",outputText)(deps,loaded,loaded.exports,runtime);
    return loaded.exports;
  };
  return {make,calls,runtime,original:()=>body,modify:(cb)=>{body=cb(body);},weak:()=>{weak=true;}};
}
test("a real OFR revision is acquired once, hashed, conditionally written, and served from an independent cold reader",async()=>{
  const headerAndRows=seed.csv.trimEnd().split(/\r?\n/);
  const csv=headerAndRows.map((row,i)=>i===1?row.replace(/^([^,]+),[^,]+/,"$1,1.234"):row).join("\n")+"\n";
  const prior=archive(previous), asOf=prior.date+"T23:59:00Z";
  const h=harness();const store=h.make().productionEditionStore("ofr-fsi");
  let fetches=0;
  const options={initial:async()=>prior,target:prior.date,
    fetch:async p=>archive(await refreshOfrFsiSnapshot(p.value,async()=>{fetches++;return new Response(csv);},()=>new Date(asOf))),
    continuous:(a,b)=>compareOfrHistory(a.dataset,b.dataset)!==null};
  const first=await operations.publishEdition(store,options);
  assert.equal(first.status,"PUBLISHED");assert.equal(first.effectiveDate,prior.date);assert.equal(fetches,1);
  assert.equal(first.dataHash,operations.hashData(csv));assert.deepEqual(first.stages,{
    sourceChecked:true,acquired:true,validated:true,persisted:true,published:true,readBack:true});
  const newProcess=h.make();const publicCut=await newProcess.getPublishedModel("ofr-fsi");
  assert.equal(publicCut.value.dataset.observations[0].fsi,1.234);
  assert.equal(publicCut.value.sourceHash,first.dataHash);
  assert.equal((await operations.publishEdition(newProcess.productionEditionStore("ofr-fsi"),options)).status,"UNCHANGED");
  assert.equal(h.calls.filter(c=>c.type==="write").length,1);
  assert.ok(h.calls.filter(c=>c.type==="read").every(c=>c.options.headers["Accept-Encoding"]==="identity"&&!c.options.useCache));
});
test("private read rejects corrupted payloads and conditional writes reject a lost race and weak etags",async()=>{
  const h=harness(), m=h.make(), store=m.productionEditionStore("ofr-fsi");
  await store.write(archive(previous));
  const read=await store.read();await store.write(archive(previous),read.etag);
  await assert.rejects(store.write(archive(previous),read.etag),/conflict/);
  h.modify(raw=>{const envelope=JSON.parse(raw);envelope.edition.value.dataset.observations[0].fsi+=1;return JSON.stringify(envelope);});
  await assert.rejects(store.read(),e=>e.category==="INTEGRITY");
  assert.equal(await m.getPublishedModel("ofr-fsi"),"unavailable");
  h.weak();await assert.rejects(store.read(),/Invalid edition response/);
});
test("preview and an unscoped development process cannot touch production editions",async()=>{
  for(const scope of ["preview","development",undefined]){
    const h=harness(scope===undefined?"":scope),m=h.make();
    assert.equal(await m.getPublishedModel("ofr-fsi"),null);
    const store=m.productionEditionStore("ofr-fsi");
    await assert.rejects(store.read(),/access denied/); await assert.rejects(store.write(archive(previous)),/access denied/);
    assert.deepEqual(h.calls,[]);
  }
});

test("a Blob outage keeps the last verified edition warm but cannot reuse a different deployment's in-memory snapshot",async()=>{
  const h=harness(),engine=h.make(),store=engine.productionEditionStore("ofr-fsi");
  await store.write(archive(previous));
  const ok=await engine.getPublishedModel("ofr-fsi");
  assert.equal(ok.hash,previous.sourceHash);
  h.modify(()=>"{bad data");
  const warm=await engine.getPublishedModel("ofr-fsi");
  assert.equal(warm.hash,ok.hash);assert.equal(warm.date,ok.date);assert.equal(warm.retained,true);
  h.runtime.env.VERCEL_DEPLOYMENT_ID="test-b";
  assert.equal(await engine.getPublishedModel("ofr-fsi"),"unavailable");
  assert.equal(await h.make().getPublishedModel("ofr-fsi"),"unavailable");
});
test("OFR and McClellan public reads cannot acquire or write data while the production archive is absent or unavailable",async()=>{
  for (const id of ["ofr-fsi","mcclellan"]) {
    for (const primary of [null,"unavailable"]) {
      for (const warm of [false,true]) {
        let acquisitions=0,writes=0,lookups=0;
        const old=id==="ofr-fsi"?previous:{commit:"a".repeat(40),cutoffDate:"2026-11-27"};
        const cache={unstable_cache:(load,_keys,options)=>async()=>{
          lookups++;
          assert.equal(options.revalidate,false);
          if(warm)return old;
          const value=await load();writes++;return value;
        }};
        const blocked=()=>{acquisitions++;throw Error("unexpected financial acquisition");};
        const compile=(file,deps)=>{
          const src=readFileSync(new URL(file,import.meta.url),"utf8");
          const code=ts.transpileModule(src,{compilerOptions:{esModuleInterop:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
          const mod={exports:{}};
          new Function("require","exports","module","process",code)(key=>Object.hasOwn(deps,key)?deps[key]:assert.fail(key),mod.exports,mod,{env:{VERCEL_ENV:"production"}});
          return mod.exports;
        };
        const legacy=compile("./legacy-operation-slot.ts",{"server-only":{},"next/cache":cache,"./hosted-cache-loader":{hostedCacheLoader:cb=>cb.bind(undefined)}});
        const deps={"server-only":{},"node:async_hooks":require("node:async_hooks"),"next/cache":cache,"next/cache.js":cache,
          "./hosted-cache-loader":{hostedCacheLoader:cb=>cb.bind(undefined)},"./ofr-fsi-published.json":seed,
          "./ofr-fsi":{parseOfrFsiCsv},"./ofr-fsi-source":{ofrHandover,refreshOfrFsiSnapshot:blocked},
          "./development-source-cache.mjs":{createDevelopmentSourceCache:()=>blocked},
          "./mcclellan-source.mjs":{buildMcClellanData:x=>x,fetchMcClellanSource:blocked},
          "./operations-targets":targets,"./private-operation-edition":{getPublishedModel:async()=>primary},"./legacy-operation-slot":legacy};
        const result=id==="ofr-fsi"?await compile("./get-ofr-fsi-data.ts",deps).getOfrFsiData()
          :await compile("./get-mcclellan-data.ts",deps).getMcClellanData();
        if(id==="ofr-fsi") {assert.equal(result.sourceHash,seed.sourceHash);assert.equal(result.refreshStatus,"retained");}
        else assert.deepEqual(result,warm?{...old,retained:true}:null);
        assert.equal(acquisitions,0);assert.equal(writes,0);assert.equal(lookups,1);
      }
    }
  }
});

test("OFR retained warnings and observation age render independently in both dashboard and homepage languages",async()=>{
  const React = require("react");
  const {renderToStaticMarkup} = require("react-dom/server");
  const {default: Card} = await import("../../components/dashboard/FinancialEnvironmentCard.tsx");
  const {HomeDashboardPreview: Home} = await import("../../components/home/HomeDashboardPreview.tsx");
  const {ofrFsiCopy} = await import("./ofr-fsi-copy.ts");
  for (const locale of ["es","en"]) {
    const copy = ofrFsiCopy[locale];
    for (const [asOf,age] of [["2026-12-01","current"],["2026-12-02","pending"],["2026-12-03","delayed"]]) {
      const observationStatus = targets.ofrObservationStatus(archive(previous).date,asOf+"T17:20:00Z");
      assert.equal(observationStatus,age);
      const snapshot = {...previous, refreshStatus:"retained", observationStatus};
      const card = renderToStaticMarkup(React.createElement(Card,{locale,snapshot}));
      const home = renderToStaticMarkup(React.createElement(Home,{locale,financialEnvironment:snapshot}));
      assert.ok(card.includes(copy.retained));
      const retained = locale==="es" ? "Corte conservado" : "Retained snapshot";
      assert.ok(home.includes(retained));
      if (age === "current") {
        assert.ok(!card.includes(copy.pending) && !card.includes(copy.delayed));
      } else {
        const label = age==="pending" ? (locale==="es"?"A la espera del próximo dato de la OFR":"Awaiting the next OFR release") :
          (locale==="es"?"Datos retrasados":"Delayed data");
        assert.ok(card.includes(copy[age]));
        assert.ok(home.includes(retained+" · "+label));
      }
    }
  }
});
