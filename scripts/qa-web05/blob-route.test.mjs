import test from 'node:test';
import assert from 'node:assert/strict';

test('the production cron entry can persist its own journal and edition; regular reads cannot write', async t => {
  const calls = [];
  const files = new Map();
  const options = { access: 'private' };
  const path = 'dashboard-publication/production/mcclellan-v1.json';
  const realSdk = await import('@vercel/blob');
  t.mock.module('@vercel/blob', { namedExports: {
    ...realSdk,
    get: async key => {
      calls.push(['get', key]);
      const file = files.get(key);
      if (!file) return null;
      return { statusCode: 200, stream: new Response(file.body).body, blob: {size: Buffer.byteLength(file.body), etag:file.etag} };
    },
    put: async (key, body, opts) => {
      assert.equal(opts.ifMatch, files.get(key)?.etag);
      const etag = '"' + calls.length + '"';
      calls.push(['put', key]); files.set(key,{body,etag}); return {etag};
    },
  } });
  // Only the acquisition is replaced. The HTTP handler, authorization, journal and storage boundary are real.
  t.mock.module('../../lib/dashboard/scheduled-dashboard-models.ts', { namedExports: {
    publishedBreadthBlob: async () => null,
    runScheduledBreadth: async target => {
      const storage = await import('../../lib/operations/production-blob.ts');
      await storage.put(path, '{}', options);
      return {status:'PUBLISHED', effectiveDate:target, dataHash:'1'.repeat(64),
        stages:{sourceChecked:true, acquired:true, validated:true, persisted:true, published:true,
          readBack: Boolean(await storage.get(path, options))}};
    },
  } });
  t.mock.module('../../lib/dashboard/model-cache-invalidation.ts', { namedExports: {invalidatePublishedModel: (_id, result) => result} });
  for (const [k,v] of Object.entries({VERCEL_ENV:'production', CRON_SECRET:'test-writer', OPERATIONS_READ_SECRET:'test-reader', VERCEL_GIT_COMMIT_SHA:'1'.repeat(40)})) {
    const saved = process.env[k]; process.env[k]=v;
    t.after(() => { if(saved===undefined) delete process.env[k]; else process.env[k]=saved; });
  }
  const route=await import('../../app/api/cron/mcclellan/route.ts');
  const storage=await import('../../lib/operations/production-blob.ts');
  const locally = credential => new Request('http://127.0.0.1/api/cron/mcclellan', {headers:{authorization:'Bearer '+credential}});
  assert.equal((await route.GET(locally('test-reader'))).status,401);
  assert.deepEqual(calls,[]);
  const result=await route.GET(locally('test-writer'));
  const receipt=await result.json();
  assert.equal(result.status,200,JSON.stringify(receipt));
  assert.equal(receipt.receiptPersisted,true);
  assert.equal(receipt.status,'PUBLISHED');
  assert.ok(calls.some(([op,key])=>op==='put' && key===path));
  assert.equal(calls.filter(([op,key])=>op==='put' && key==='dashboard-operations/production/v1/mcclellan.json').length,2);
  assert.ok(await storage.get(path,options));
  await assert.rejects(storage.put(path,'{}',options),/allowed scope/);
});
