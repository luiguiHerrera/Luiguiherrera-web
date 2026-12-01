import { HistoryImportError, MAX_HISTORY_BYTES, MAX_HISTORY_ROWS } from "./demo-data.ts";
import { neumaierSum, type Analysis, type HistoryObservation } from "./engine.ts";
import { identityConflict, publicListingMatch, type HistoryInputEvidence, type LocalReceipt, type PublicSeriesSource, type SeriesIdentities } from "./history-admission.ts";
import type { InstrumentIdentity } from "./broker-types.ts";
import { MAX_POSITIONS } from "./holdings-input.ts";
import type { HistoryDataset } from "./session.ts";

export type HistoryRegistryEntry = {
  id: string;
  asset: string;
  rows: HistoryObservation[];
  active: boolean;
  sha256: string;
  bytes: number;
  source: string;
  inputName: string;
  identity: SeriesIdentities[string];
  inputs: HistoryInputEvidence[];
  publicSource?: PublicSeriesSource;
  license: string;
  acquiredDate: string | null;
  importedUtc: string;
  limitations: readonly string[];
  synthetic: boolean;
};

/** Candidate eligibility only. An advanced file may name an opaque series that needs manual matching. */
export function registryPositionMatch(asset: string, position: InstrumentIdentity | undefined, entry: HistoryRegistryEntry) {
  if (entry.publicSource) {
    return publicListingMatch(asset, position, entry.asset, entry.identity, entry.identity.quote_currency || entry.rows[0].currency);
  }
  if (entry.inputs.some(input => input.scope === "USER_CONFIRMED_INSTRUMENT") && entry.asset !== asset) return false;
  return !identityConflict(position, entry.identity);
}

// Retained alternatives count towards the same observation and file budgets as active series.
const MAX_SOURCE_ENTRIES = MAX_POSITIONS * 4;
const hashPattern = /^[0-9a-f]{64}$/;
function invalid(field: string): never {
  throw new HistoryImportError("Historical source registry: " + field, {code:"metadata", field});
}
function tooLarge(): never {
  throw new HistoryImportError("Historical source registry exceeds session limits", {code:"limit"});
}

function rowIsSynthetic(row: HistoryObservation) {
  return /synthetic|sint[eé]tic/i.test(row.source + " " + row.provenance);
}

export function mixedHistoryNature(rows: readonly HistoryObservation[]) {
  // A nominal cash hypothesis can accompany either population.
  const relevant = rows.filter(row => !(row.assetId === "CASH." + row.currency && row.value === 1 && row.source === "EXPLICIT_NOMINAL_CASH_ASSUMPTION"));
  return relevant.some(rowIsSynthetic) && relevant.some(row => !rowIsSynthetic(row));
}

function splitDataset(dataset: HistoryDataset): HistoryRegistryEntry[] {
  const receipt = dataset.receipt;
  if (!receipt || dataset.kind !== "local" || !dataset.rows.length) invalid("source_receipt");
  const groups = new Map<string, HistoryObservation[]>();
  for (const row of dataset.rows) {
    const group = groups.get(row.assetId);
    if (group) group.push(row);
    else groups.set(row.assetId, [row]);
  }
  return [...groups].map(([asset, rows]) => {
    const first = rows[0];
    const identity = receipt.identities[asset] ?? {};
    const inputs = receipt.inputs?.filter(input => input.assets.includes(asset)) ?? [];
    const file = inputs[0];
    const publicSource = receipt.publicSource ?? file?.nativePublic;
    const sha256 = file?.sha256 ?? receipt.sha256;
    if (!sha256 || !hashPattern.test(sha256)) invalid("source_sha256");
    if (!receipt.publicSource && !file) invalid("source_input");
    const bytes = file?.bytes ?? dataset.byteLength;
    if (!bytes || !Number.isSafeInteger(bytes) || bytes < 1) invalid("source_bytes");
    const acquiredDate = [identity.acquired_at?.slice(0,10), ...inputs.flatMap(input=>[input.declaredAcquisitionDate,input.fx?.acquired]),
      publicSource?.acquiredUtc.slice(0,10)].filter((d): d is string => !!d).sort().at(-1) ?? null;
    return {
      asset, rows, id: "", active: true, source: first.source, inputName:dataset.name, sha256, bytes, identity, inputs,
      publicSource,
      license: publicSource?.license ?? (file?.scope === "USER_CONFIRMED_INSTRUMENT" ? "USER_DECLARED_PRIVATE_USE" : "USER_SUPPLIED_LOCAL_FILE"),
      acquiredDate, importedUtc: file?.importedUtc ?? receipt.importedUtc,
      limitations: dataset.limitationsByAsset?.[asset] ?? [],
      synthetic: !!file?.synthetic || rowIsSynthetic(first),
    };
  });
}

// Decoded inputs supply the original byte digest. A projected dataset never fabricates a digest
// from concatenated observations. All row and input objects are shared with their source entry.
function project(entries: readonly HistoryRegistryEntry[], name: string, generation: number): HistoryDataset {
  const active = entries.filter(entry => entry.active);
  const documents = new Map<string, HistoryInputEvidence>();
  const identities: SeriesIdentities = Object.create(null);
  for (const entry of active) {
    identities[entry.asset] = entry.identity;
    for (const input of entry.inputs) {
      // One physical advanced CSV may carry several instruments.
      const key = JSON.stringify([input.sha256, input.input, input.importedUtc, input.fx]);
      const prior = documents.get(key);
      if (prior) prior.assets.push(entry.asset);
      else documents.set(key, {...input, assets:[entry.asset]});
    }
  }
  const hashes = new Set(active.flatMap(entry => [entry.sha256, ...entry.inputs.flatMap(input => input.fx?.sha256 ? [input.fx.sha256] : [])]));
  const sharedPublic = active[0]?.publicSource;
  const receipt: LocalReceipt = {
    importedUtc: entries.reduce((latest,item) => item.importedUtc > latest ? item.importedUtc : latest, ""),
    sha256: hashes.size === 1 ? active[0].sha256 : null,
    inputs: [...documents.values()], identities,
    publicSource: sharedPublic && active.every(entry => !entry.identity.fx && entry.publicSource?.profile === sharedPublic.profile &&
      entry.publicSource.edition === sharedPublic.edition && entry.sha256 === active[0].sha256) ? sharedPublic : undefined,
  };
  return {name, kind:"local", registry:entries, sourceGeneration:generation, rows:active.flatMap(entry=>entry.rows), receipt};
}

export function historySourceOptions(dataset: HistoryDataset | null | undefined): readonly HistoryRegistryEntry[] {
  if (!dataset) return [];
  return dataset.registry ?? splitDataset(dataset).map((entry,i)=>({...entry,id:"series-"+(i+1)}));
}

function checkBudgets(entries: readonly HistoryRegistryEntry[]) {
  const files = new Map<string, number>();
  let rowCount = 0;
  for (const entry of entries) {
    files.set(entry.sha256, entry.bytes);
    for (const input of entry.inputs) {
      files.set(input.sha256, input.bytes);
      if (input.fx?.sha256 && input.fx.bytes !== undefined) files.set(input.fx.sha256, input.fx.bytes);
    }
    rowCount += entry.rows.length;
  }
  if (entries.length > MAX_SOURCE_ENTRIES || new Set(entries.map(entry=>entry.asset)).size > MAX_POSITIONS ||
      rowCount > MAX_HISTORY_ROWS || neumaierSum(files.values()) > MAX_HISTORY_BYTES) tooLarge();
}

function sameInterpretation(a: HistoryRegistryEntry, b: HistoryRegistryEntry) {
  // The same native bytes can legitimately be interpreted with a different dated FX file.
  const facts = (entry: HistoryRegistryEntry) => JSON.stringify([entry.rows[0].currency, entry.rows[0].calendar,
    entry.rows[0].frequency, entry.rows[0].closedDates, entry.rows[0].source, entry.rows[0].provenance,
    entry.identity, entry.inputs.map(({importedUtc: _when, ...rest})=>{ void _when; return rest; })]);
  return a.asset === b.asset && a.sha256 === b.sha256 && a.rows.length === b.rows.length &&
    facts(a) === facts(b) && a.rows.every((row,i) => row.date === b.rows[i].date && row.value === b.rows[i].value);
}

export function mergeHistorySources(existing: HistoryDataset | null, incoming: HistoryDataset): HistoryDataset {
  const entries = [...historySourceOptions(existing)];
  const additions = splitDataset(incoming);
  let generation = existing?.sourceGeneration ?? entries.length;
  for (const candidate of additions) {
    if (entries.some(prev=>sameInterpretation(prev,candidate))) continue;
    // A two-column guided file contains no instrument identifier. Reassigning its exact bytes to
    // another asset (or reusing its provider series ID for that asset) needs a corrected document.
    if (candidate.inputs.some(input=>input.scope === "USER_CONFIRMED_INSTRUMENT" && !input.nativePublic) &&
        entries.some(prev=>prev.asset !== candidate.asset && (prev.sha256 === candidate.sha256 ||
          (prev.source === candidate.source && !!prev.identity.provider_id && prev.identity.provider_id === candidate.identity.provider_id)))) {
      invalid("duplicate_instrument");
    }
    const active = !entries.some(prev=>prev.asset === candidate.asset);
    entries.push({...candidate, id:"series-"+(++generation), active});
  }
  checkBudgets(entries);
  return project(entries, incoming.name, generation);
}

export function selectHistorySource(dataset: HistoryDataset, asset: string, id: string | null): HistoryDataset {
  const entries = historySourceOptions(dataset);
  if (!entries.some(entry=>entry.asset === asset && (id === null || entry.id === id))) invalid("unknown_source");
  return project(entries.map(entry=>entry.asset === asset ? {...entry,active:entry.id === id} : entry),dataset.name,dataset.sourceGeneration ?? entries.length);
}

export function removeHistorySource(dataset: HistoryDataset, asset: string, id: string): HistoryDataset | null {
  const entries = historySourceOptions(dataset);
  const remaining = entries.filter(entry=>entry.id !== id || entry.asset !== asset);
  if (remaining.length === entries.length) invalid("unknown_source");
  // A former alternative stays inactive until the user chooses it explicitly.
  return remaining.length ? project(remaining,dataset.name,dataset.sourceGeneration ?? entries.length) : null;
}

type CoverageHolding = { asset: string; weight: number };
export function registryCoverage(holdings: readonly CoverageHolding[], mappedEligibleRows: readonly HistoryObservation[],
  historyResult?: Analysis["history"] | null) {
  const positive = holdings.filter(h=>h.weight > 0);
  const counts = new Map<string, number>();
  const datesByAsset = new Map(positive.map(h=>[h.asset,new Set<string>()]));
  for (const row of mappedEligibleRows) {
    const dates = datesByAsset.get(row.assetId);
    if (!dates || dates.has(row.date)) continue;
    dates.add(row.date);
    counts.set(row.date, (counts.get(row.date) ?? 0) + 1);
  }
  const commonDates = [...counts].filter(([,n])=>n === positive.length).map(([d])=>d).sort();
  const positions = positive.map(h=>{
    const dates = [...datesByAsset.get(h.asset)!].sort();
    return {...h, count:dates.length, first:dates[0] ?? null, last:dates.at(-1) ?? null};
  });
  const historical = historyResult?.status === "OK" ? historyResult : null;
  return {positions, coveredWeight:neumaierSum(positions.filter(h=>h.count).map(h=>h.weight)),
    pendingWeight:neumaierSum(positions.filter(h=>!h.count).map(h=>h.weight)),
    common:commonDates.length ? {first:commonDates[0],last:commonDates.at(-1)!,count:commonDates.length} : null,
    alignedValuations:historical?.dates.length ?? 0,
    estimationReturns:historical?.covariance.status === "OK" ? historical.covariance.observation_count : 0};
}

// An optional, separately confirmed time horizon may trim boundary dates. It must not
// align by intersection or hide a missing observation inside the retained interval.
export function sharedHistoryHorizon(rows: readonly HistoryObservation[], positiveAssetIds: readonly string[]) {
  const sources = new Map(positiveAssetIds.map(asset => [asset,[] as HistoryObservation[]]));
  if (!sources.size || sources.size !== positiveAssetIds.length) return null;
  for (const row of rows) sources.get(row.assetId)?.push(row);
  let start = "", end = "9999-12-31";
  for (const observations of sources.values()) {
    if (observations.length < 2) return null;
    const first = observations[0].date, last = observations.at(-1)!.date;
    if (first > start) start = first;
    if (last < end) end = last;
  }
  if (start >= end) return null;
  let boundaryRows = 0, mismatchedInside = false;
  const excludedByAsset: Record<string,number> = Object.create(null);
  const clipped: HistoryObservation[] = [];
  const closures = new Map<readonly string[],string[]>();
  let reference: readonly HistoryObservation[] | undefined;
  for (const [asset,observations] of sources) {
    const within = observations.filter(row=>row.date >= start && row.date <= end);
    excludedByAsset[asset] = observations.length - within.length;
    boundaryRows += excludedByAsset[asset];
    if (within.length < 2 || (reference && (within.length !== reference.length ||
      within.some((row,i)=>row.date !== reference![i].date)))) mismatchedInside = true;
    reference ??= within;
    for (const row of within) {
      if (!row.closedDates?.length) { clipped.push(row); continue; }
      let declarations = closures.get(row.closedDates);
      if (!declarations) {
        declarations = row.closedDates.filter(date=>date >= start && date <= end);
        closures.set(row.closedDates,declarations);
      }
      clipped.push({...row, closedDates:declarations});
    }
  }
  return boundaryRows ? {start,end,boundaryRows,excludedByAsset,rows:clipped,mismatchedInside} : null;
}
