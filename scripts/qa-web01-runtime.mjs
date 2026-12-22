// Run the candidate against the immutable product test, after its streamed controls are visible.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import path from 'node:path';

const original = new URL('./qa-statistical-levels-runtime.mjs', import.meta.url);
const source = await readFile(original, 'utf8');
const sha256 = value => createHash('sha256').update(value).digest('hex');
const originalSha256 = '06d62c85936ffa7e55a025b70a6957b618bac52fe852c61e26da4713795d828c';
assert.equal(sha256(source), originalSha256, 'The qualified browser program changed; review its new authority first.');
const ready = 'async function ready(page,s){';
const wait = "await page.locator('#sl-frequency select:visible').waitFor({state:'visible',timeout:30000});";
assert.equal(source.split(ready).length, 2);
assert.ok(!source.includes(wait));
const program = source.replace(ready, ready + wait);
assert.equal(program.replace(wait, ''), source);
const report = process.argv[3];
assert.ok(report, 'Pass the local origin and the output report path.');
await writeFile(path.join(path.dirname(report), 'runtime-readiness.json'), JSON.stringify({
  scope: 'Candidate product regression', originalSha256, adaptedSha256:sha256(program), wait,
}, null, 2) + '\n');
const hook = registerHooks({load(url, context, nextLoad) {
  return url === original.href ? {format:'module', source:program, shortCircuit:true} : nextLoad(url, context);
}});
try { await import(original.href); } finally { hook.deregister(); }
