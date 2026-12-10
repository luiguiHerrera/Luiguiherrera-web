import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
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

// These are immutable data publications. The current checkout can legitimately
// inherit a previously published lagging lot while preparing its next update.
function archivedPublication(revision, expectedProvenanceSha256) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const read = file => execFileSync('git', ['show', `${revision}:lib/statistical-levels/${file}`], {
    cwd: root, maxBuffer: 8 * 1024 * 1024,
  });
  const sidecarBytes = read('generated-provenance.json');
  assert.equal(createHash('sha256').update(sidecarBytes).digest('hex'), expectedProvenanceSha256);
  const sidecar = JSON.parse(sidecarBytes);
  const bytes = read('generated/manifest.json');
  const manifest = JSON.parse(bytes);
  const entry = sidecar.snapshots.find(row => row.FILE === 'manifest.json');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.SNAPSHOT_SHA256);
  assert.equal(manifest.baseline.cutoff, sidecar.CONFIG.SNAPSHOT_CUTOFF);
  return {cutoff: manifest.baseline.cutoff, summaries: manifest.summaries, inputs: entry.INPUTS};
}

test('the November 28 archive meets all 40 session floors', () => {
  const {cutoff, summaries, inputs} = archivedPublication('d5aab59a96b45805fa2a8f9239886ea2992c6fd7',
    'df004eba57b1425a38d7ee382fd212dae6b83415c23a6f5157636717e97da2b8');
  assert.equal(verifyCompletedSessions(cutoff, summaries, inputs).verifiedInstruments, 40);
});

test('the December 2 published lot is rejected for both lagging spot closes despite 38 current ETF closes', () => {
  const {cutoff, summaries, inputs} = archivedPublication('a45c80056d9a138f320216cf9bdac7ebed6b7ae6',
    '4e4df464eca84813b5ccb04326bae68ac954e1c8cc40dfa3785af62f58556fab');
  assert.equal(cutoff, '2026-12-02T06:02:46.315Z');
  const etfs = summaries.filter(row => !spot.has(row.ticker));
  assert.equal(etfs.length, 38);
  assert.ok(etfs.every(row => row.historicalThroughDate === '2026-12-01'));
  for (const ticker of spot) {
    const row = summaries.find(asset => asset.ticker === ticker);
    assert.equal(row.lastDate, '2026-12-02');
    assert.equal(row.historicalThroughDate, '2026-11-30');
  }
  const missing = [...spot].map(ticker => ({ticker, observed:'2026-11-30', minimum:'2026-12-01', latestClosed:'2026-12-01'}));
  assert.throws(() => verifyCompletedSessions(cutoff, summaries, inputs), {
    message: 'OPERATIONAL_COMPLETED_SESSIONS_REJECTED ' + JSON.stringify(missing),
  });
});

test('both delivery slots share admission, session checks and serial publication', () => {
  const workflow = fs.readFileSync(new URL('../.github/workflows/update-statistical-levels.yml', import.meta.url), 'utf8');
  assert.deepEqual([...workflow.matchAll(/^    - cron: "(.+?)"$/gm)].map(match => match[1]), ['30 8 * * 2-6','17 12 * * 2-6']);
  assert.match(workflow, /group: statistical-levels-raw-authority-publication\n  cancel-in-progress: false/);
  const commands = [...workflow.matchAll(/^        run: node (scripts\/statistical-levels[^\n]+)$/gm)].map(match => match[1]);
  assert.deepEqual(commands, [
    'scripts/statistical-levels-hosted.mjs prepare',
    'scripts/statistical-levels-spot-delivery-diagnostic.mjs',
    'scripts/statistical-levels-candidate-sessions.mjs',
    'scripts/statistical-levels-hosted.mjs publish',
    'scripts/statistical-levels-ci/producer-receipt.mjs',
  ]);
  const preparedOnly = "if: steps.prepare.outputs.mode == 'PREPARED'\n        run: node ";
  for (const command of commands.slice(2)) assert.ok(workflow.includes(preparedOnly + command));
  assert.ok(workflow.includes("if: steps.prepare.outputs.mode == 'PREPARED' || steps.prepare.outputs.mode == 'NOOP'\n        run: node " + commands[1]));
});

test('recovery requires the December 9 close in both byte-bound spot histories even after December 10 closes', async t => {
  const {verifySpotRecovery} = await import('./statistical-levels-candidate-sessions.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'spot-reconciliation-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const directory = path.join(root, 'prepared');
  const prior = path.join(root, 'lib/statistical-levels/generated');
  const output = path.join(directory, 'candidate');
  function write(file, value) {
    fs.mkdirSync(path.dirname(file), {recursive:true});
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value));
    fs.writeFileSync(file,bytes);
    return createHash('sha256').update(bytes).digest('hex');
  }
  write(path.join(root,'scripts/build-statistical-levels.mjs'),fs.readFileSync(new URL('./build-statistical-levels.mjs',import.meta.url)));
  const cutoff = '2026-12-11T13:00:00.000Z';
  const days = ['2026-12-08','2026-12-09','2026-12-10'];
  function publication(base, latest, missing = '') {
    const raw = statisticalAssetUniverse.map(({ticker}) => {
      const row = {ASSET:ticker,SNAPSHOT_CUTOFF:cutoff,LAST_COMPLETED_OBSERVATION:{daily:latest}};
      if (base === output && ['BTCUSD','ETHUSD'].includes(ticker)) {
        const dates = days.filter(date => ticker !== missing || date !== '2026-12-09');
        const closes = dates.map((_,i) => 100 + i);
        const symbol = ticker === 'BTCUSD' ? 'BTC-USD' : 'ETH-USD';
        const chart = {chart:{result:[{meta:{symbol,exchangeTimezoneName:'UTC',dataGranularity:'1d'},
          timestamp: dates.map(date => Date.parse(date+'T00:00:00Z') / 1000),
          indicators:{quote:[{close:closes}],adjclose:[{adjclose:closes}]}}]}};
        row.RAW_SHA256 = write(path.join(directory,'archived-input/raw',ticker+'.json'),chart);
        row.COMPLETED_DAILY_ROW_COUNT = dates.length;
      }
      return row;
    });
    const sha = write(path.join(base,'manifest.json'), {cutoff:latest});
    write(base+'-provenance.json',{snapshots:[{FILE:'manifest.json',INPUTS:raw,SNAPSHOT_SHA256:sha}]});
  }
  publication(prior, days[0]);
  for (const ticker of ['BTCUSD','ETHUSD']) {
    publication(output, days[2], ticker);
    assert.throws(() => verifySpotRecovery(directory,root),new RegExp('OPERATIONAL_SPOT_SESSION_MISSING '+ticker+' 2026-12-09'));
  }
  publication(output, days[2]);
  assert.deepEqual(verifySpotRecovery(directory,root).map(row => row.recovered), [2,2]);
  fs.appendFileSync(path.join(directory,'archived-input/raw/ETHUSD.json'),' ');
  assert.throws(() => verifySpotRecovery(directory,root),/RAW_BINDING_INVALID ETHUSD/);
});
