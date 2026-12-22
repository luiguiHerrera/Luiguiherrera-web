import type { CapitalFlowAssetPreview } from './capital-flows-preview-types';
export const CAPITAL_FLOW_IDS: ('sp500' | 'gold' | 'btc')[];
export const CAPITAL_FLOW_SOURCES: Record<string, { ticker?: string; url: string; download?: string }>;
export class CapitalFlowSourceError extends Error {}
export function latestClosedFlowSession(asOf?: string): string;
export function overnightFlowAvailability(cutoff: string | null, asOf?: string): {latestClosedSession: string; closedSessionsBehind: number | null; refreshStatus: 'current' | 'pending' | 'delayed' | 'unavailable'};
export function capitalFlowAvailability(id: CapitalFlowAssetPreview['id'], cutoff: string | null, asOf?: string): ReturnType<typeof overnightFlowAvailability>;
export function btcFlowRefreshStatus(cutoff: string | null, asOf?: string): 'unavailable' | 'current' | 'pending' | 'delayed';
export function parsePublishedBtcDataset(data: unknown, asOf: string): { points: import('./sp500-etf-flows.mjs').AggregatePoint[]; cutoffDate: string | null; vehicles: string[] };
export function buildCapitalFlowModel(id: string, bytes: Buffer, asOf?: string): Promise<CapitalFlowAssetPreview>;
export function fetchCapitalFlowSource(id: string, options?: { fetcher?: typeof fetch; asOf?: string; minimumCutoffDate?: string }): Promise<CapitalFlowAssetPreview>;
