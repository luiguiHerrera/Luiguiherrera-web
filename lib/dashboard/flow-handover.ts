import {createHash} from 'node:crypto';
import type {CapitalFlowAssetPreview} from './capital-flows-preview-types';
import fingerprints from './flow-handover-20261221.json';
import {ETH_FLOW_FUNDS} from './eth-etf-flows-preview.mjs';
import latest from './flow-handover-20261222.json';
import publishedSpy from './sp500-handover-20261222.json';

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

// Preserve the exact published decimal representation through the JS minifier.
const spyClose = JSON.parse(publishedSpy.modelJson) as CapitalFlowAssetPreview;
const spyEdition = {sourceHash:spyClose.sourceHash!, editionHash:handoverFingerprint(spyClose)};

// Use the dated issuer-derived edition only after a legacy archive matched a pinned
// fingerprint and the receipt reader established that the first journal is absent.
export function retainedHandoverModel(model:CapitalFlowAssetPreview) {
  return model.id === 'sp500' && model.cutoffDate && spyClose.cutoffDate && model.cutoffDate < spyClose.cutoffDate
    ? spyClose : model;
}

export function matchesHandoverEdition(model: CapitalFlowAssetPreview) {
  return matches(model, fingerprints[model.id]) || matches(model, additions[model.id]) ||
    (model.id === 'sp500' && matches(model, spyEdition));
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
    lastRefreshError:legacy && matches(model,latest.eth.disputedArchive) ? undefined : 'Unverified ETH fund coverage'};
}

export function isDisputedEthArchive(model:CapitalFlowAssetPreview) {
  return model.id === 'eth' && matches(model,latest.eth.disputedArchive);
}
