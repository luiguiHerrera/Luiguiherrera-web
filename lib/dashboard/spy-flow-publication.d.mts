import type { CapitalFlowAssetPreview } from './capital-flows-preview-types';
export function readPreviousSpyCut(cache: {get(key: string): Promise<unknown>}, seed: CapitalFlowAssetPreview, asOf: string): Promise<CapitalFlowAssetPreview>;
