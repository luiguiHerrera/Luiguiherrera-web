import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {statisticalAssetUniverse} from '../lib/statistical-levels/asset-universe.ts';
import {verifyCompletedSessions, verifyPreparedSessions} from './statistical-levels-candidate-sessions.mjs';

const spot = new Set(['BTCUSD','ETHUSD']);
function fixture(cutoff, exchangeDay, spotDay, override = {}) {
  const summaries = statisticalAssetUniverse.map(({ticker}) => ({
    ticker, historicalThroughDate:override[ticker] ?? (spot.has(ticker) ? spotDay : exchangeDay),
    lastDate:cutoff.slice(0, 10),
  }));
  const inputs = summaries.map(({ticker,historicalThroughDate}) => ({ASSET:ticker,SNAPSHOT_CUTOFF:cutoff,LAST_COMPLETED_OBSERVATION:{daily:historicalThroughDate}}));
  return [cutoff,summaries,inputs];
}

const slot = '2026-12-01T08:30:00Z';
test('all 40 completed observations can use their last expected close', () => {
  assert.deepEqual(verifyCompletedSessions(...fixture(slot,'2026-11-30','2026-11-30')),{cutoff:slot,verifiedInstruments:40});
});
test('one lagging provider response blocks the whole batch even with a current mark', () => {
  assert.throws(() => verifyCompletedSessions(...fixture(slot,'2026-11-30','2026-11-30',{SPY:'2026-11-27'})), /"ticker":"SPY","observed":"2026-11-27","minimum":"2026-11-30"/);
});
test('a late acquisition may include the newly closed session without requiring it for other venues', () => {
  const close='2026-11-27T18:00:00Z';
  verifyCompletedSessions(...fixture(close,'2026-11-25','2026-11-26',{SPY:'2026-11-27'}));
  assert.throws(() => verifyCompletedSessions(...fixture('2026-11-27T17:59:59Z','2026-11-25','2026-11-26',{SPY:'2026-11-27'})), /"latestClosed":"2026-11-25"/);
});
test('US holidays, including an extraordinary market closure, do not advance equities; BTC/ETH use UTC midnight', () => {
  verifyCompletedSessions(...fixture('2025-01-10T12:17:00Z','2025-01-08','2025-01-09'));
  assert.throws(() => verifyCompletedSessions(...fixture('2025-01-10T12:17:00Z','2025-01-08','2025-01-09',{SPY:'2025-01-09'})), /"ticker":"SPY"/);
  assert.throws(() => verifyCompletedSessions(...fixture(slot,'2026-11-30','2026-11-30',{BTCUSD:'2026-12-01'})), /"ticker":"BTCUSD"/);
});
test('a weekend replay uses its actual sealed acquisition cutoff independently of the current UTC day', () => {
  verifyCompletedSessions(...fixture('2026-09-06T16:32:25Z','2026-09-04','2026-09-05'));
  assert.throws(() => verifyCompletedSessions(...fixture('2026-09-06T16:32:25Z','2026-09-04','2026-09-05',{ETHUSD:'2026-09-04'})), /"ticker":"ETHUSD"/);
});
test('unknown, repeated and missing instruments or conflicting date bindings block the candidate', () => {
  for (const ticker of ['UNKNOWN', 'QQQ']) {
    const f=fixture(slot,'2026-11-30','2026-11-30');
    f[1].find(row => row.ticker === 'SPY').ticker = ticker;
    assert.throws(() => verifyCompletedSessions(...f), /UNIVERSE_INCOMPLETE/);
  }
  const f=fixture(slot,'2026-11-30','2026-11-30');
  assert.throws(() => verifyCompletedSessions(slot,f[1],f[2].slice(1)), /UNIVERSE_INCOMPLETE/);
  f[2][0].LAST_COMPLETED_OBSERVATION.daily='2026-11-27';
  assert.throws(() => verifyCompletedSessions(...f), /COMPLETED_BINDING_INVALID/);
});
test('the bound prepared manifest and its original validator result are required', t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sl-prepared-sessions-test-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const output=path.join(dir,'candidate'), source=path.join(dir,'candidate.json');
  fs.mkdirSync(output);
  const [cutoff,summaries,inputs]=fixture(slot,'2026-11-30','2026-11-30');
  const config={SNAPSHOT_CUTOFF:cutoff,BASELINE_ID:'local-test'};
  const descriptor={output,config,validation:{SNAPSHOT_COUNT:81,PROVENANCE_SIDECAR_VALID:true}};
  const manifest=JSON.stringify({baseline:{cutoff,id:config.BASELINE_ID},summaries});
  fs.writeFileSync(source,JSON.stringify(descriptor));
  const filename=path.join(output,'manifest.json');
  fs.writeFileSync(filename,manifest);
  const manifestBinding={FILE:'manifest.json',INPUTS:inputs,SNAPSHOT_SHA256:createHash('sha256').update(manifest).digest('hex')};
  const snapshots=[manifestBinding,...statisticalAssetUniverse.flatMap(({ticker})=>[{FILE:'assets/'+ticker+'.json'},{FILE:'seasonality/'+ticker+'.json'}])];
  fs.writeFileSync(output+'-provenance.json',JSON.stringify({CONFIG:config,snapshots}));
  assert.equal(verifyPreparedSessions(dir).verifiedInstruments,40);
  fs.appendFileSync(filename,' ');
  assert.throws(() => verifyPreparedSessions(dir), /MANIFEST_BINDING_INVALID/);
  fs.writeFileSync(source,JSON.stringify({...descriptor,validation:{SNAPSHOT_COUNT:80}}));
  assert.throws(() => verifyPreparedSessions(dir), /PREPARE_REQUIRED/);
});

test('the verified default-branch publication meets all 40 session floors', () => {
  const root = new URL('../lib/statistical-levels/', import.meta.url);
  const bytes = fs.readFileSync(new URL('generated/manifest.json', root));
  const manifest = JSON.parse(bytes);
  const sidecar = JSON.parse(fs.readFileSync(new URL('generated-provenance.json', root), 'utf8'));
  const entry = sidecar.snapshots.find(row => row.FILE === 'manifest.json');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.SNAPSHOT_SHA256);
  assert.equal(manifest.baseline.cutoff, sidecar.CONFIG.SNAPSHOT_CUTOFF);
  const result = verifyCompletedSessions(manifest.baseline.cutoff, manifest.summaries, entry.INPUTS);
  assert.equal(result.verifiedInstruments, 40);
});

test('both delivery slots share admission, session checks and serial publication', () => {
  const workflow = fs.readFileSync(new URL('../.github/workflows/update-statistical-levels.yml', import.meta.url), 'utf8');
  assert.deepEqual([...workflow.matchAll(/^    - cron: "(.+?)"$/gm)].map(match => match[1]), ['30 8 * * 2-6','17 12 * * 2-6']);
  assert.match(workflow, /group: statistical-levels-raw-authority-publication\n  cancel-in-progress: false/);
  const commands = [...workflow.matchAll(/^        run: node (scripts\/statistical-levels[^\n]+)$/gm)].map(match => match[1]);
  assert.deepEqual(commands, [
    'scripts/statistical-levels-hosted.mjs prepare',
    'scripts/statistical-levels-candidate-sessions.mjs',
    'scripts/statistical-levels-hosted.mjs publish',
    'scripts/statistical-levels-ci/producer-receipt.mjs',
  ]);
  assert.match(workflow, /if: steps\.prepare\.outputs\.mode == 'PREPARED'\n        run: node scripts\/statistical-levels-candidate-sessions\.mjs/);
});
