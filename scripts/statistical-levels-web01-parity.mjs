// Run separately from each implementation checkout, against the same immutable dataset.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [snapshotRoot, output] = process.argv.slice(2);
assert.ok(snapshotRoot && output, 'Expected a snapshot checkout and a report path');
const moduleAt = file => import(pathToFileURL(path.resolve(file)).href);
await moduleAt('scripts/trends-test-register.mjs');
const { getStatisticalLevelsPageData } = await moduleAt('lib/statistical-levels/get-statistical-levels-data.ts');
const { explorerHistory } = await moduleAt('lib/statistical-levels/period-history.ts');
const { historicalInterpretation } = await moduleAt('lib/statistical-levels/interpretation.ts');
const base = path.join(snapshotRoot, 'lib/statistical-levels/generated');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const contentHash = value => digest(JSON.stringify(value));
const provenance = JSON.parse(await readFile(base + '-provenance.json', 'utf8'));
const hashes = new Map(provenance.snapshots.map(row => [row.FILE, row.SNAPSHOT_SHA256]));
assert.equal(hashes.size, 81);
async function file(name) {
  const bytes = await readFile(path.join(base, name));
  assert.equal(digest(bytes), hashes.get(name), name);
  return JSON.parse(bytes);
}
const manifest = await file('manifest.json');
assert.equal(manifest.catalog.length, 40);
assert.deepEqual(manifest.frequencies, ['daily', 'weekly', 'monthly']);
assert.deepEqual(manifest.windows, ['1Y', '3Y', '5Y', '10Y', 'Full']);
const measurements = {};
let combinations = 0;
for (const { ticker } of manifest.catalog) {
  const asset = await file('assets/' + ticker + '.json');
  const seasonal = await file('seasonality/' + ticker + '.json');
  const load = { getManifest: async () => manifest, getAsset: async id => { assert.equal(id, ticker); return asset; },
    getSeasonality: async id => { assert.equal(id, ticker); return seasonal; } };
  const selections = {};
  let first = true;
  for (const frequency of manifest.frequencies) {
    for (const window of manifest.windows) {
      const page = await getStatisticalLevelsPageData({ asset: ticker, frequency, window }, load);
      assert.deepEqual(page.selection, { asset: ticker, frequency, window });
      if (first) {
        measurements[ticker] = { asset: contentHash(page.asset), seasonality: contentHash(page.seasonality),
          correlation: contentHash(page.manifest.correlation), selections };
        first = false;
      }
      const f = page.asset.frequencies[frequency];
      const metric = f.windows[window];
      const result = { metric, levels: page.asset.keyStatisticalLevels[frequency],
        correlation: page.manifest.correlation[frequency][window],
        explorer: contentHash(explorerHistory(f)),
        interpretation: ['es','en'].map(locale => historicalInterpretation(ticker, metric, frequency, locale)) };
      selections[frequency + '/' + window] = contentHash(result);
      combinations++;
    }
  }
}
assert.equal(combinations, 600);
await writeFile(output, JSON.stringify({ baseline: provenance.BASELINE_ID, observedFiles: hashes.size, combinations,
  outputSha256: contentHash(measurements), measurements }, null, 2) + '\n');
console.log(JSON.stringify({ baseline: provenance.BASELINE_ID, combinations, sha256: contentHash(measurements) }));
