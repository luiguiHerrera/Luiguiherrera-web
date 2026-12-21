import {createHash} from 'node:crypto';
import type {CapitalFlowAssetPreview} from './capital-flows-preview-types';
import fingerprints from './flow-handover-20261221.json';

// Fingerprint only the observed financial edition. Freshness and receipt state are evaluated at read time.
export function handoverFingerprint(model: CapitalFlowAssetPreview) {
  const payload = [model.id, model.cutoffDate, model.sourceHash, model.retrievedAt, model.vehicles,
    model.metricBasis, model.points, model.comparisons, model.magnitudeReferences, model.coverage,
    model.interpretations, model.referenceUniverses, model.comparisonUniverse, model.methodology, model.observations];
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export function matchesHandoverEdition(model: CapitalFlowAssetPreview) {
  return !model.lastRefreshError && model.sourceHash === fingerprints[model.id].sourceHash &&
    handoverFingerprint(model) === fingerprints[model.id].editionHash;
}
