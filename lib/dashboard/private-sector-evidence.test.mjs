import test from 'node:test';
import assert from 'node:assert/strict';
import {createPrivateSectorStore} from './private-sector-publication.ts';

test('a sector lease obtains and writes a strong validator for the identity representation',async()=>{
  const calls=[];
  const sdk={
    get:async(path,opts)=>{calls.push(path);return {statusCode:200,stream:Response.json({known:true}).body,
      blob:{size:20,etag:opts.headers['Accept-Encoding']==='identity'?'"one"':'W/"one"'}};},
    put:async(path,body,opts)=>{calls.push(opts.ifMatch);assert.equal(opts.allowOverwrite,true);return {etag:'"two"'};},
  };
  const store=createPrivateSectorStore('production',sdk);
  const old=await store.read();assert.equal(old.etag,'"one"');
  assert.equal(await store.write(old.value,old.etag),'"two"');
  assert.deepEqual(calls,['dashboard-sectors/production/last-valid-v1.json','"one"']);
  for(const weak of ['W/"one"','*','',null])await assert.rejects(store.write(old.value,weak),e=>store.isUnavailable(e));
  assert.equal(calls.length,2);
});
test('a weak ETag received despite identity request blocks any write',async()=>{
  const sdk={get:async()=>({statusCode:200,stream:Response.json({}).body,blob:{size:3,etag:'W/"old"'}}),put:assert.fail};
  const store=createPrivateSectorStore('preview',sdk);
  await assert.rejects(store.read(),e=>store.isUnavailable(e));
});
