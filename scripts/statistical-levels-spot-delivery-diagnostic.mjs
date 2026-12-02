// Read-only evidence from the exact archive already validated by hosted prepare.
// Output contains only public instrument IDs, dates, digests, counts and flags.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { completedDailyRows } from '../lib/statistical-levels/baseline-policy.mjs';
import { evaluateFreshness } from '../lib/statistical-levels/operational-freshness.ts';
import { createEngine, projectRoot, sha256 } from './statistical-levels-offline.mjs';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const spots = ['BTCUSD', 'ETHUSD'];
function requireBinding(ok) {
  if (!ok) throw new Error('SPOT_DELIVERY_EVIDENCE_INVALID');
}

// Probe a single original field through the same parser as the sealed input. This
// preserves its string handling, precision, and positive-level rule. Probes only
// identify the accepted input field and never supply market observations.
function fieldQualifies(parse, timestamp, value) {
  return parse(JSON.stringify({chart:{result:[{timestamp:[timestamp], indicators:{quote:[{close:[value]}]}}]}})).rows.length === 1;
}

export function diagnoseSpotBytes({bytes, binding, symbol, cutoff, parse}) {
  const ticker = binding.ASSET;
  requireBinding(spots.includes(ticker) && bytes.length === binding.BYTES && sha256(bytes) === binding.SHA256);
  const {chart} = JSON.parse(bytes);
  const result = chart?.result?.[0];
  requireBinding(!chart.error && result?.meta?.symbol === symbol && result.meta.exchangeTimezoneName === 'UTC' &&
    result.meta.dataGranularity === '1d' && Array.isArray(result.timestamp) && result.timestamp.length === binding.RAW_TIMESTAMP_COUNT);
  const session = evaluateFreshness({ticker, observedSession:null, nowUtc:cutoff}).latestClosedSession;
  requireBinding(typeof session === 'string');
  const parsed = parse(bytes.toString()).rows;
  requireBinding(parsed.length === binding.ROW_COUNT);
  const complete = completedDailyRows(parsed, result.meta, cutoff).filter(row => row.date === session);
  requireBinding(complete.length <= 1);
  const evidence = {ticker, session, rawSha256:binding.SHA256, timestampCount:0, closePresentCount:0, closeValidCount:0,
    adjustedClosePresentCount:0, adjustedCloseValidCount:0, admittedViaCloseFallback:false, admitted:complete.length === 1};
  for (const [index, ts] of result.timestamp.entries()) {
    if (new Date(ts * 1000).toISOString().slice(0, 10) !== session) continue;
    evidence.timestampCount++;
    const close = result.indicators?.quote?.[0]?.close?.[index];
    const adjusted = result.indicators?.adjclose?.[0]?.adjclose?.[index];
    if (close != null) evidence.closePresentCount++;
    if (adjusted != null) evidence.adjustedClosePresentCount++;
    if (fieldQualifies(parse, ts, close)) evidence.closeValidCount++;
    if (fieldQualifies(parse, ts, adjusted)) evidence.adjustedCloseValidCount++;
  }
  evidence.admittedViaCloseFallback = evidence.admitted && evidence.adjustedCloseValidCount === 0 && evidence.closeValidCount > 0;
  return evidence;
}

export function diagnoseLocalDelivery(directory, root = projectRoot) {
  const outcome = read(path.join(directory, 'daily-artifact/daily-outcome.json'));
  const mode = outcome.gate?.mode;
  if (outcome.status === 'NOOP' && mode === 'PUBLISHED_NOOP') return {mode, inspected:false};
  const prepared = outcome.status === 'PREPARED' && ['FETCH_NEW', 'REUSE_SEALED'].includes(mode);
  requireBinding(prepared || (outcome.status === 'NOOP' && mode === 'GENERATED_NOOP'));
  const archived = path.join(directory, prepared ? 'archived-input' : 'noop-archive');
  const sidecar = read(prepared ? path.join(directory, 'candidate-provenance.json') : path.join(root, 'lib/statistical-levels/generated-provenance.json'));
  const config = sidecar.CONFIG;
  const rawManifest = fs.readFileSync(path.join(archived, 'raw-manifest.json'));
  requireBinding(sha256(rawManifest) === config.RAW_MANIFEST_SHA256);
  const manifest = JSON.parse(rawManifest);
  requireBinding(manifest.BASELINE_ID === config.BASELINE_ID && manifest.SNAPSHOT_CUTOFF === config.SNAPSHOT_CUTOFF &&
    manifest.SNAPSHOT_CUTOFF.slice(0, 10) === outcome.gate.day && manifest.PROVIDER === 'Yahoo');
  const {engine} = createEngine(fs.readFileSync(path.join(projectRoot,'scripts/build-statistical-levels.mjs'), 'utf8'), config.SNAPSHOT_CUTOFF);
  const sessions = spots.map(ticker => {
    const matches = manifest.records.filter(row => row.ASSET === ticker);
    const filename = `raw/${ticker}.json`;
    requireBinding(matches.length === 1 && matches[0].SOURCE_FILE === filename);
    const symbol = engine.universe.find(asset => asset.ticker === ticker).yahooSymbol;
    return diagnoseSpotBytes({bytes:fs.readFileSync(path.join(archived, filename)), binding:matches[0], symbol,
      cutoff:config.SNAPSHOT_CUTOFF, parse:engine.parseYahooChart});
  });
  return {mode, inspected:true, sessions};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(diagnoseLocalDelivery(path.join(process.env.RUNNER_TEMP, 'statistical-levels-authority'))));
  } catch {
    // Never log a provider response, parser error, filesystem path or environment.
    console.error('SPOT_DELIVERY_EVIDENCE_INVALID');
    process.exitCode = 1;
  }
}
