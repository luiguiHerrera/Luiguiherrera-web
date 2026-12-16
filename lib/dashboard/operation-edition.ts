import { createHash } from "node:crypto";
import type { OperationalOutcome, OperationError, OperationStages } from "../operations/receipts";
import type { McClellanPreviewData } from "./mcclellan-preview-types";
import type { OfrFsiSnapshot } from "./ofr-fsi";
import type { HistoricalRiskMetrics } from "./risk-metric-types";

export interface ModelPublications {
  "ofr-fsi": OfrFsiSnapshot;
  mcclellan: McClellanPreviewData;
  "historical-risk": HistoricalRiskMetrics;
}
export interface Edition<T> {
  date: string;
  hash: string;
  acquiredAt: string;
  revision?: string;
  value: T;
}
export interface EditionStore<T> {
  read(): Promise<{ edition: Edition<T>; etag: string } | null>;
  write(edition: Edition<T>, previousEtag?: string): Promise<void>;
}
export const hashData = (value: string) => createHash("sha256").update(value).digest("hex");
export class DataAttemptError extends Error {
  readonly category: OperationError;
  readonly acquired: boolean;
  constructor(category: OperationError, acquired = false) {
    super(category); this.category = category; this.acquired = acquired;
  }
}
export function sourceErrorCategory(error: unknown): OperationError {
  if (error instanceof DataAttemptError) return error.category;
  const detail = error instanceof Error ? error.message : "";
  if (/HTTP 429/i.test(detail)) return "RATE_LIMIT";
  if (/quota|API limit/i.test(detail)) return "QUOTA";
  if (/HTTP (401|403)/i.test(detail)) return "AUTHORIZATION";
  if (/timeout|timed out/i.test(detail) || error instanceof DOMException && error.name === "TimeoutError") return "TIMEOUT";
  if (/HTTP 5\d\d|fetch failed|ECONN|ENOTFOUND/i.test(detail)) return "TRANSPORT";
  if (/Adjusted history HTTP|missing session|insufficient/i.test(detail)) return "PARTIAL_SOURCE";
  if (/unexpected source universe|identity/i.test(detail)) return "IDENTITY";
  if (error instanceof Error && error.cause && error.cause !== error) return sourceErrorCategory(error.cause);
  if (error instanceof TypeError) return "TRANSPORT";
  return "INVALID_DATA";
}

/** One upstream acquisition; one conditional write. The outcome of an ambiguous
 * network failure is verified from storage. No candidate can overwrite a winning writer. */
export async function publishEdition<T>(store: EditionStore<T>, options: {
  initial: () => Promise<Edition<T> | null>;
  fetch: (previous: Edition<T> | null) => Promise<Edition<T>>;
  target: string;
  allowPending?: (date: string) => boolean;
  continuous?: (previous: T, candidate: T) => boolean;
}): Promise<OperationalOutcome> {
  let stored, prior: Edition<T> | null;
  try {
    stored = await store.read();
    prior = stored?.edition ?? await options.initial();
  } catch (error) {
    return { status: "VERIFICATION_FAILED", error: error instanceof DataAttemptError ? error.category : "STORAGE", stages: {sourceChecked:false, readBack:false} };
  }
  const stages: Partial<OperationStages> = {sourceChecked:true, acquired:false, validated:false, persisted:false, published:false, readBack:null};
  const facts = (v: Edition<T> | null) => ({previousDate:prior?.date ?? null, effectiveDate:v?.date ?? null,
    dataHash:v?.hash ?? null, sourceRevision:v?.revision ?? null, stages:{...stages}});
  const rejected = (error: OperationError): OperationalOutcome => ({...facts(prior), status:prior ? "RETAINED" : "UNAVAILABLE", error});
  let candidate: Edition<T>;
  try {
    candidate = await options.fetch(prior);
    stages.acquired = true;
  } catch (error) {
    if (error instanceof DataAttemptError) stages.acquired = error.acquired;
    const category = sourceErrorCategory(error);
    return rejected(category);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate.date) || !Number.isFinite(Date.parse(candidate.date)) ||
      new Date(candidate.date).toISOString().slice(0,10) !== candidate.date ||
      !Number.isFinite(Date.parse(candidate.acquiredAt)) || candidate.date > candidate.acquiredAt.slice(0,10) ||
      !/^[a-f0-9]{64}$/.test(candidate.hash)) return rejected("INTEGRITY");
  if (prior && candidate.date < prior.date) return rejected("STALE");
  if (prior && options.continuous && !options.continuous(prior.value, candidate.value)) return rejected("PARTIAL_SOURCE");
  stages.validated = true;
  const delayed = candidate.date < options.target;
  const inWindow = delayed && options.allowPending?.(candidate.date) === true;
  if (delayed && !inWindow) return rejected("STALE");
  if (stored && stored.edition.hash === candidate.hash && stored.edition.date === candidate.date && stored.edition.revision === candidate.revision) {
    // Another process may have advanced the authority during acquisition.
    let latest;
    try { latest = await store.read(); } catch { latest = null; }
    stages.readBack = !!latest && latest.etag === stored.etag;
    if (!latest || latest.etag !== stored.etag) return {...facts(latest?.edition ?? prior),status:"VERIFICATION_FAILED",error:latest ? "CONFLICT" : "STORAGE"};
    return {...facts(latest.edition), status:inWindow ? "PENDING_SOURCE" : "UNCHANGED", error:inWindow ? "NOT_DUE" : null};
  }
  // A within-window source may legitimately be the latest usable cut. Persist
  // a newer valid observation; an unchanged legacy baseline is first archived.
  let acknowledged = false;
  try { await store.write(candidate, stored?.etag); acknowledged = true; stages.persisted = true; }
  catch { /* Re-read after timeout/conflict: the write may already have landed. */ }
  let read;
  try { read = await store.read(); } catch { read = null; }
  stages.readBack = Boolean(read);
  if (!read) return {...facts(prior), status:"VERIFICATION_FAILED", error:"STORAGE"};
  if (read.edition.hash !== candidate.hash || read.edition.date !== candidate.date || read.edition.revision !== candidate.revision) {
    stages.readBack = false;
    return {...facts(read.edition),status:read.edition.hash === prior?.hash ? "RETAINED" : "VERIFICATION_FAILED",error:acknowledged ? "READER" : (read.edition.hash === prior?.hash ? "STORAGE" : "CONFLICT")};
  }
  stages.persisted = true;
  if (!acknowledged) return {...facts(read.edition), status:"VERIFICATION_FAILED", error:"CONFLICT"};
  if (prior?.hash === candidate.hash && prior.date === candidate.date) {
    return {...facts(read.edition), status:inWindow ? "PENDING_SOURCE" : "UNCHANGED", error:inWindow ? "NOT_DUE" : null};
  }
  stages.published = true;
  return {...facts(read.edition),status:"PUBLISHED"};
}
