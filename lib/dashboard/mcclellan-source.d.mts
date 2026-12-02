import type { McClellanPreviewData } from "./mcclellan-preview-types";
export class McClellanSourceError extends Error { validatedSource?: McClellanSource; }
export type McClellanSource = { snapshot: unknown; commit: string; blob: string; retrievedAt?: string };
export function buildMcClellanData(source: McClellanSource, asOf?: string): McClellanPreviewData;
export function fetchMcClellanSource(options?: { fetcher?: typeof fetch; asOf?: string }): Promise<McClellanSource>;
