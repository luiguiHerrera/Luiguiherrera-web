import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createEngine, projectRoot, sha256 } from './statistical-levels-offline.mjs';
import { diagnoseLocalDelivery, diagnoseSpotBytes } from './statistical-levels-spot-delivery-diagnostic.mjs';

const cutoff = '2026-12-02T06:02:46.315Z';
const expected = '2026-12-01';
const day = d => Date.parse(`${d}T00:00:00Z`) / 1000;
const ts = [day('2026-11-30'), day(expected), day('2026-12-02') + 6 * 3600];
const parse = createEngine(fs.readFileSync(path.join(projectRoot,'scripts/build-statistical-levels.mjs'),'utf8'), cutoff).engine.parseYahooChart;
function fixture(symbol, timestamp, closes, adjusts, rows) {
  const ticker = symbol.replace('-', '');
  const meta = {symbol, exchangeTimezoneName:'UTC', dataGranularity:'1d'};
  const indicators = {quote:[{close:closes}], adjclose:[{adjclose:adjusts}]};
  const bytes = Buffer.from(JSON.stringify({chart:{result:[{meta, timestamp, indicators}]}}));
  const binding = {ASSET:ticker, SOURCE_FILE:`raw/${ticker}.json`, BYTES:bytes.length, SHA256:sha256(bytes), RAW_TIMESTAMP_COUNT:timestamp.length, ROW_COUNT:rows};
  return {bytes,binding,symbol,cutoff,parse};
}

for (const [label, native, adjusted, parsedRows, counts] of [
  ['two missing fields', null, null, 2, [0,0,0,0,false,false]],
  ['both present but zero', 0, 0, 2, [1,0,1,0,false,false]],
  ['native close fallback', 49033, null, 3, [1,1,0,0,true,true]],
  ['unparseable adjustment with valid native close', 49033, '---', 3, [1,1,1,0,true,true]],
  ['positive adjustment with no native close', null, 49034, 3, [0,0,1,1,false,true]],
  ['both complete', 49033, 49034, 3, [1,1,1,1,false,true]],
  ['zero adjusted close prevents fallback', 49033, 0, 2, [1,1,1,0,false,false]],
  ['below parser rounding precision', 0.0000001, null, 2, [1,0,0,0,false,false]],
]) {
  test(`spot UTC session diagnostics identify ${label} without disclosing prices`, () => {
    const args = fixture('BTC-USD',ts,[42,native,44],[42,adjusted,44],parsedRows);
    const evidence = diagnoseSpotBytes(args);
    assert.deepEqual(evidence,{ticker:'BTCUSD',session:expected,rawSha256:args.binding.SHA256,timestampCount:1,
      closePresentCount:counts[0],closeValidCount:counts[1],adjustedClosePresentCount:counts[2],adjustedCloseValidCount:counts[3],
      admittedViaCloseFallback:counts[4],admitted:counts[5]});
  });
}
test('current-day mark cannot fill a missing timestamp; binding and provider identity failures fail closed', () => {
  const args = fixture('ETH-USD',[ts[0],ts[2]],[41,44],[41,44],2);
  assert.deepEqual(diagnoseSpotBytes(args),{ticker:'ETHUSD',session:expected,rawSha256:args.binding.SHA256,timestampCount:0,
    closePresentCount:0,closeValidCount:0,adjustedClosePresentCount:0,adjustedCloseValidCount:0,admittedViaCloseFallback:false,admitted:false});
  assert.throws(() => diagnoseSpotBytes({...args,bytes:Buffer.concat([args.bytes,Buffer.from(' ')])}), /EVIDENCE_INVALID/);
  assert.throws(() => diagnoseSpotBytes({...args,binding:{...args.binding,SHA256:'0'.repeat(64)}}), /EVIDENCE_INVALID/);
  assert.throws(() => diagnoseSpotBytes({...args,symbol:'BTC-USD'}), /EVIDENCE_INVALID/);
});
test('completed duplicate timestamps are invalid, unparseable duplicates can be distinguished from absent timestamps', () => {
  const duplicate = fixture('ETH-USD',[ts[1],ts[1]],[60,61],[60,61],2);
  assert.throws(() => diagnoseSpotBytes(duplicate), /EVIDENCE_INVALID/);
  const incomplete = fixture('ETH-USD',[ts[1],ts[1]],[null,61],[null,null],1);
  const evidence = diagnoseSpotBytes(incomplete);
  assert.equal(evidence.timestampCount,2);
  assert.equal(evidence.closeValidCount,1);
  assert.ok(evidence.admittedViaCloseFallback);
});

test('PREPARED and GENERATED_NOOP read only their validated archive; PUBLISHED_NOOP needs no archive', t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(),'sl-spot-diagnostic-test-'));
  t.after(() => fs.rmSync(base,{recursive:true,force:true}));
  const directory = path.join(base,'runner'), root = path.join(base,'project');
  function write(file, data) {
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,Buffer.isBuffer(data) ? data : JSON.stringify(data));
  }
  const outcome = (status,mode) => write(path.join(directory,'daily-artifact/daily-outcome.json'),{status,gate:{mode,day:cutoff.slice(0,10)}});
  outcome('NOOP','PUBLISHED_NOOP');
  assert.deepEqual(diagnoseLocalDelivery(directory,root),{mode:'PUBLISHED_NOOP',inspected:false});
  for (const [mode, status, archive, sidecar] of [
    ['FETCH_NEW','PREPARED','archived-input',path.join(directory,'candidate-provenance.json')],
    ['REUSE_SEALED','PREPARED','archived-input',path.join(directory,'candidate-provenance.json')],
    ['GENERATED_NOOP','NOOP','noop-archive',path.join(root,'lib/statistical-levels/generated-provenance.json')],
  ]) {
    outcome(status,mode);
    const examples = ['BTC-USD','ETH-USD'].map(symbol => fixture(symbol,ts,[53,54,55],[53,null,55],3));
    for (const {binding,bytes} of examples) write(path.join(directory,archive,binding.SOURCE_FILE),bytes);
    const manifest = {BASELINE_ID:'example',SNAPSHOT_CUTOFF:cutoff,PROVIDER:'Yahoo',records:examples.map(e=>e.binding)};
    const file = path.join(directory,archive,'raw-manifest.json');
    write(file,manifest);
    const config = {BASELINE_ID:manifest.BASELINE_ID,SNAPSHOT_CUTOFF:cutoff,RAW_MANIFEST_SHA256:sha256(fs.readFileSync(file))};
    write(sidecar,{CONFIG:config});
    const evidence = diagnoseLocalDelivery(directory,root);
    assert.deepEqual(evidence.sessions.map(s=>[s.ticker,s.admitted]),[['BTCUSD',true],['ETHUSD',true]]);
    fs.appendFileSync(file,' ');
    assert.throws(()=>diagnoseLocalDelivery(directory,root),/EVIDENCE_INVALID/);
  }
});
