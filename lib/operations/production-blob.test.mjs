import assert from 'node:assert/strict';
import test from 'node:test';
import { productionBlobAccess, withProducerWrites } from './production-blob.ts';

const options = { access: 'private' };
const flow = 'dashboard-flows/production/eth-history-v1.json';
const risk = 'dashboard-publication/production/historical-risk-v1.json';
const originals = 'dashboard-sectors/production/acquisitions/' + 'a'.repeat(64) + '.json';

test('private storage separates public reads, authenticated producers and nonproduction at the SDK boundary', async t => {
  const calls = [];
  const access = productionBlobAccess({
    get: async path => { calls.push(['get', path]); return null; },
    put: async path => { calls.push(['put', path]); return {}; },
  });
  const put = path => access.put(path, '{}', options);
  for (const key of ['VERCEL_ENV', 'NEXT_PHASE']) {
    const saved = process.env[key];
    t.after(() => { if (saved === undefined) delete process.env[key]; else process.env[key] = saved; });
  }
  for (const [environment, phase] of [['preview', ''], ['development', ''], ['', ''], ['production', 'phase-production-build']]) {
    process.env.VERCEL_ENV = environment;
    process.env.NEXT_PHASE = phase;
    assert.equal(await access.get(flow, options), null);
    await assert.rejects(withProducerWrites('capital-flows', () => put(flow)), /allowed scope/);
  }
  assert.deepEqual(calls, []);

  process.env.VERCEL_ENV = 'production';
  delete process.env.NEXT_PHASE;
  await access.get(flow, options);
  await assert.rejects(put(flow), /allowed scope/);
  await assert.rejects(access.get(originals, options), /allowed scope/);
  await assert.rejects(access.get('dashboard-flows/preview/eth-history-v1.json', options), /allowed scope/);
  let finish;
  let late;
  await Promise.all([
    withProducerWrites('capital-flows', async () => {
      await Promise.resolve();
      await put(flow);
      await assert.rejects(put(risk), /allowed scope/);
      late = new Promise(resolve => { finish = resolve; }).then(() => put(flow));
    }),
    withProducerWrites('historical-risk', async () => {
      await Promise.resolve();
      await assert.rejects(put(flow), /allowed scope/);
      await put(risk);
    }),
  ]);
  finish();
  await assert.rejects(late, /allowed scope/);
  await withProducerWrites('sector-models', () => access.get(originals, options));
  assert.deepEqual(calls.filter(([op]) => op === 'put').map(([,path]) => path).sort(), [flow, risk].sort());
  assert.deepEqual(calls.filter(([op]) => op === 'get').map(([,path]) => path), [flow, originals]);
});
