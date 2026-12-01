// Operational publication check for hosted PREPARED candidates only. Running
// the offline engine, replaying sealed inputs or validating historical provenance
// does not invoke this module. No network, writes, wall clock or credentials.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { statisticalAssetUniverse } from '../lib/statistical-levels/asset-universe.ts';
import { evaluateFreshness } from '../lib/statistical-levels/operational-freshness.ts';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const universe = statisticalAssetUniverse.map(asset => asset.ticker);

function byTicker(rows, key) {
  if (!Array.isArray(rows) || rows.length !== universe.length) throw new Error('OPERATIONAL_UNIVERSE_INCOMPLETE');
  const map = new Map(rows.map(row => [row?.[key], row]));
  if (map.size !== universe.length || universe.some(ticker => !map.has(ticker))) throw new Error('OPERATIONAL_UNIVERSE_INCOMPLETE');
  return map;
}

export function verifyCompletedSessions(cutoff, summaries, inputs) {
  if (typeof cutoff !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(cutoff) || !Number.isFinite(Date.parse(cutoff))) {
    throw new Error('OPERATIONAL_CUTOFF_INVALID');
  }
  const canonical = new Date(cutoff).toISOString();
  if (cutoff !== canonical && cutoff !== canonical.replace('.000Z', 'Z')) throw new Error('OPERATIONAL_CUTOFF_INVALID');
  const bySummary = byTicker(summaries, 'ticker'), byInput = byTicker(inputs, 'ASSET');
  // The slot's last required observation precedes the acquisition day. A late
  // fetch may legitimately contain a newer completed US close on that same day.
  const dayStart = cutoff.slice(0, 10) + 'T00:00:00Z';
  const mismatches = [];
  for (const ticker of universe) {
    const observed = bySummary.get(ticker).historicalThroughDate;
    const binding = byInput.get(ticker);
    if (binding.SNAPSHOT_CUTOFF !== cutoff || observed !== binding.LAST_COMPLETED_OBSERVATION?.daily) throw new Error('OPERATIONAL_COMPLETED_BINDING_INVALID: ' + ticker);
    const floor = evaluateFreshness({ticker, observedSession:null, nowUtc:dayStart}).latestClosedSession;
    const atCutoff = evaluateFreshness({ticker, observedSession:observed, nowUtc:cutoff});
    if (typeof observed !== 'string' || !floor || !atCutoff.latestClosedSession ||
        atCutoff.status === 'unavailable' || atCutoff.status === 'unassessed' || observed < floor) {
      mismatches.push({ticker, observed: typeof observed === 'string' ? observed : null, minimum:floor, latestClosed:atCutoff.latestClosedSession});
    }
  }
  if (mismatches.length) throw new Error('OPERATIONAL_COMPLETED_SESSIONS_REJECTED ' + JSON.stringify(mismatches));
  return {cutoff, verifiedInstruments:universe.length};
}

export function verifyPreparedSessions(directory) {
  const descriptor = read(path.join(directory, 'candidate.json'));
  const output = path.join(directory, 'candidate');
  if (path.resolve(descriptor.output) !== path.resolve(output) || descriptor.validation?.SNAPSHOT_COUNT !== 81 ||
      descriptor.validation?.PROVENANCE_SIDECAR_VALID !== true) throw new Error('OPERATIONAL_PREPARE_REQUIRED');
  const sidecar = read(output + '-provenance.json');
  const entries = sidecar.snapshots;
  const manifestBindings = Array.isArray(entries) ? entries.filter(entry => entry.FILE === 'manifest.json') : [];
  if (entries?.length !== 81 || manifestBindings.length !== 1) throw new Error('OPERATIONAL_PROVENANCE_COVERAGE_INVALID');
  const cutoff = descriptor.config.SNAPSHOT_CUTOFF;
  const bytes = fs.readFileSync(path.join(output, 'manifest.json'));
  if (sidecar.CONFIG?.SNAPSHOT_CUTOFF !== cutoff || digest(bytes) !== manifestBindings[0].SNAPSHOT_SHA256) throw new Error('OPERATIONAL_MANIFEST_BINDING_INVALID');
  const manifest = JSON.parse(bytes);
  if (manifest.baseline?.cutoff !== cutoff || manifest.baseline?.id !== descriptor.config.BASELINE_ID) throw new Error('OPERATIONAL_CUTOFF_BINDING_INVALID');
  return verifyCompletedSessions(cutoff, manifest.summaries, manifestBindings[0].INPUTS);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(verifyPreparedSessions(path.join(process.env.RUNNER_TEMP, 'statistical-levels-authority'))));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
