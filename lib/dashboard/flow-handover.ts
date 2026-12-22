import {createHash} from 'node:crypto';
import type {CapitalFlowAssetPreview} from './capital-flows-preview-types';
import fingerprints from './flow-handover-20261221.json';
import {ETH_FLOW_FUNDS} from './eth-etf-flows-preview.mjs';
import latest from './flow-handover-20261222.json';
import publishedSpy from './sp500-handover-20261222.json';
import backupDelta from './flow-backup-delta-20261222.json';
import snapshots from './capital-flows-published.json';
import japan from './ewj-etf-flows-published.json';

// Fingerprint only the observed financial edition. Freshness and receipt state are evaluated at read time.
export function handoverFingerprint(model: CapitalFlowAssetPreview) {
  const payload = [model.id, model.cutoffDate, model.sourceHash, model.retrievedAt, model.vehicles,
    model.metricBasis, model.points, model.comparisons, model.magnitudeReferences, model.coverage,
    model.interpretations, model.referenceUniverses, model.comparisonUniverse, model.methodology, model.observations];
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

type Edition = {sourceHash:string; editionHash:string};
const additions:Partial<Record<CapitalFlowAssetPreview['id'], Edition>> = latest.editions;

function matches(model:CapitalFlowAssetPreview, edition:Edition | undefined) {
  return !!edition && !model.lastRefreshError && model.sourceHash === edition.sourceHash &&
    handoverFingerprint(model) === edition.editionHash;
}

function presentationFingerprint(model:CapitalFlowAssetPreview) {
  const display = [model.title,model.eyebrow,model.description,model.kind,model.sources,model.notes];
  return createHash('sha256').update(JSON.stringify(display)).digest('hex');
}

// Preserve the exact published decimal representation through the JS minifier.
const spyClose = JSON.parse(publishedSpy.modelJson) as CapitalFlowAssetPreview;
const spyEdition = {sourceHash:spyClose.sourceHash!, editionHash:handoverFingerprint(spyClose),
  observedAt:spyClose.retrievedAt!, presentationHash:presentationFingerprint(spyClose)};

// Keep producer seeds intact. Reuse their common history only if the entire
// reconstructed public edition and its attribution match the independent pins.
function datedBackup(id:keyof typeof backupDelta):CapitalFlowAssetPreview | null {
  const delta=backupDelta[id], pin=latest.editions[id];
  const seed=(id==='ewj' ? japan : snapshots.find(item=>item.id===id)) as CapitalFlowAssetPreview | undefined;
  if (!seed || seed.cutoffDate!==delta.baseCutoff || seed.sourceHash!==delta.baseSourceHash) return null;
  // As for SPY, a JSON string preserves the exact decimals through Turbopack.
  // Integer flows and all dates in the common history still come from the seed.
  const {decimalFlows,tail,fields}=JSON.parse(delta.exactJson) as {
    decimalFlows:Record<string,number>;
    tail:{date:string;flow:number}[];
    fields:Partial<Pick<CapitalFlowAssetPreview,'cutoffDate'|'comparisons'|'interpretations'|'magnitudeReferences'|'vehicles'|'comparisonUniverse'>>;
  };
  const prefix=seed.points.slice(tail.length).map(point=>({...point,flow:decimalFlows[point.date]??point.flow}));
  const added=tail.map(({date,flow})=>({date,flow,complete:true,funds:[]}));
  const candidate={...seed,...fields,points:[...prefix,...added],
    sourceHash:pin.sourceHash,retrievedAt:pin.observedAt};
  return matches(candidate,pin) && presentationFingerprint(candidate)===pin.presentationHash ? candidate : null;
}

// For offline snapshots and failed reads only. These reviewed public cuts are
// independent of the legacy-archive admission path and never stand in for a receipt.
export function reviewedFlowBackup(model: CapitalFlowAssetPreview): CapitalFlowAssetPreview {
  const close = model.id === 'sp500' ? spyClose : model.id === 'eth' ? latest.eth.lastClose as CapitalFlowAssetPreview : datedBackup(model.id);
  if (!close?.cutoffDate || (model.cutoffDate && model.cutoffDate >= close.cutoffDate)) return model;
  return {...close, refreshMode:'snapshot', lastRefreshError:model.lastRefreshError,
    ...(close.id === 'eth' ? {coverage:{...close.coverage!,latestPartial:latest.eth.latestPartial}} : {})};
}

// A second read of identical issuer bytes is not a new financial edition.
function repeatedEdition(model:CapitalFlowAssetPreview) {
  if (model.id === 'eth' || !model.retrievedAt) return null;
  const pin = model.id === 'sp500' ? spyEdition : latest.editions[model.id];
  const time = Date.parse(model.retrievedAt);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== model.retrievedAt ||
      time > Date.now() || time < Date.parse(pin.observedAt)) return null;
  if (presentationFingerprint(model) !== pin.presentationHash) return null;
  const historical = {...model, retrievedAt:pin.observedAt};
  return matches(historical,pin) ? historical : null;
}

// Use the dated issuer-derived edition only after a legacy archive matched a pinned
// fingerprint and the receipt reader established that the first journal is absent.
export function retainedHandoverModel(model:CapitalFlowAssetPreview) {
  return model.id === 'sp500' && model.cutoffDate && spyClose.cutoffDate && model.cutoffDate < spyClose.cutoffDate
    ? spyClose : repeatedEdition(model) ?? model;
}

export function matchesHandoverEdition(model: CapitalFlowAssetPreview) {
  if (model.id !== 'eth') {
    const pinned = model.id === 'sp500' ? spyEdition : latest.editions[model.id];
    if (model.sourceHash === pinned.sourceHash) return repeatedEdition(model) !== null;
  }
  return matches(model, fingerprints[model.id]) || matches(model, additions[model.id]);
}

function hasConfirmedEthClose(model:CapitalFlowAssetPreview) {
  const coverage = model.coverage;
  if (coverage?.verification !== 'fund-day-table' || coverage.reported !== ETH_FLOW_FUNDS.length ||
      coverage.expected !== coverage.reported || coverage.funds.length !== coverage.expected) return false;
  const funds = new Map(coverage.funds.map(f => [f.ticker,f.flow]));
  if (!ETH_FLOW_FUNDS.every(t => Number.isFinite(funds.get(t)))) return false;
  const total = coverage.funds.reduce((sum,f) => sum + (f.flow as number), 0);
  const last = model.points.at(-1);
  return !!last?.complete && last.date === model.cutoffDate && last.flow !== null &&
    Math.abs(total-last.flow) <= (coverage.expected+1)*50_000+1;
}

export function readEthHandover(model:CapitalFlowAssetPreview, legacy:boolean) {
  const close = latest.eth.lastClose as CapitalFlowAssetPreview;
  const partial = latest.eth.latestPartial;
  if (model.id !== 'eth') return null;
  if (model.cutoffDate === close.cutoffDate && matches(model, fingerprints.eth)) {
    return {...model, coverage:{...model.coverage!, latestPartial:partial}};
  }
  if (!model.cutoffDate || model.cutoffDate < partial.date) return null;
  if (!legacy && hasConfirmedEthClose(model)) return null;
  // A receipt for an unchecked newer row cannot certify the older retained close.
  return {...close, refreshMode:'snapshot' as const, coverage:{...close.coverage!,latestPartial:partial},
    lastRefreshError:legacy && isDisputedEthArchive(model) ? undefined : 'Unverified ETH fund coverage'};
}

export function isDisputedEthArchive(model:CapitalFlowAssetPreview) {
  if (model.id !== 'eth' || model.lastRefreshError) return false;
  if (matches(model,latest.eth.disputedArchive)) return true;
  const retained = latest.eth.lastClose;
  const disputedDate = latest.eth.latestPartial.date;
  const readAt = Date.parse(model.retrievedAt ?? '');
  if (!Number.isFinite(readAt) || readAt > Date.now() || readAt < Date.parse(latest.eth.lastClose.retrievedAt)) return false;
  const tail = model.points.at(-1);
  if (model.cutoffDate !== disputedDate || tail?.date !== disputedDate || !tail.complete ||
      model.kind !== retained.kind || model.metricBasis !== retained.metricBasis ||
      JSON.stringify(model.sources) !== JSON.stringify(retained.sources) ||
      JSON.stringify(model.vehicles) !== JSON.stringify(retained.vehicles) ||
      JSON.stringify(model.points.slice(0,-1)) !== JSON.stringify(retained.points.slice(1))) return false;
  const coverage = model.coverage;
  if (coverage?.expected !== ETH_FLOW_FUNDS.length || coverage.funds.length !== coverage.expected) return false;
  const received = new Map(coverage.funds.map(f => [f.ticker,f.flow]));
  // Recognise only the two observed partial rows produced by the legacy encoder.
  // Never publish the ambiguous row or its comparisons. The caller returns the
  // separately verified close and still requires the journal to be genuinely absent.
  return latest.eth.sourcePartialFunds.some(profile => {
    const reports = Object.entries(profile);
    const sum = reports.reduce((total,[,value]) => total + (value ?? 0), 0);
    return tail.flow === sum && reports.every(([ticker,value]) => {
      if (!received.has(ticker)) return false;
      const actual = received.get(ticker);
      return value === null ? actual === null || actual === 0 : actual === value;
    });
  });
}
