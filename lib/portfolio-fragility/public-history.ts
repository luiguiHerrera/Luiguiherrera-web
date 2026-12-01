import { isIsoDate, type HistoryObservation } from "./engine.ts";
import { HISTORY_CATALOG } from "./history-catalog.ts";
import type { LocalReceipt } from "./history-admission.ts";
import type { HistoryDataset } from "./session.ts";

export const PUBLIC_PACK_URL = "/pfl/etfiq-tri-2026-11-30.json";
export const PUBLIC_PACK_SHA256 = "7c03093730297ec4198fba7f707dd3a5b1fc87778ac58e96a821a7bddc81f171";
export const PUBLIC_PACK_PROFILE = "pfl-etfiq-us-tri/0.1.0-candidate";
export const PUBLIC_PACK_EDITION = "2026-11-30";
export const PUBLIC_PACK_AVAILABLE:readonly string[]=["SPY","TLT","GLD","EWJ","FXI"];
export const PUBLIC_PACK_REVIEW:readonly string[]=["QQQ"];
export const PUBLIC_PACK_AVAILABLE_FROM="2026-12-01";
const LICENSE = "https://etfiq.com/license/";
const MAX_BYTES = 200_000;
type PackSeries = {
  ticker: string; isin: string; mic: string; currency: string; attribution: string;
  upstreamSha256: string; limitations: string[]; tri: number[];
  windowReview?: {protocol:string; sha256:string; returns:number};
};
type Pack = {
  profile: string; edition: string; publisher: string; license: string; acquiredUtc: string;
  first: string; last: string; calendar: string; closedDates: string[]; dates: string[]; series: PackSeries[];
};
function requireField(condition: unknown): asserts condition {
  if (!condition) throw new Error("PUBLIC_PACK_INVALID");
}

// Only bytes from this release's fixed snapshot can acquire public-provider provenance.
export async function decodePublicHistory(bytes: ArrayBuffer, importedUtc: string): Promise<HistoryDataset> {
  requireField(bytes.byteLength > 0 && bytes.byteLength <= MAX_BYTES);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const sha256 = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
  requireField(sha256 === PUBLIC_PACK_SHA256);
  const pack: Pack = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  requireField(pack.profile === PUBLIC_PACK_PROFILE && pack.edition === PUBLIC_PACK_EDITION &&
    pack.publisher === "ETFIQ" && pack.license === LICENSE && pack.calendar === "WEEKDAYS");
  requireField(pack.dates.length === 731 && pack.dates[0] === pack.first && pack.dates.at(-1) === pack.last &&
    pack.last === pack.edition && pack.dates.every((d,i) => isIsoDate(d) && (!i || d > pack.dates[i-1])));
  const receipt: LocalReceipt = { importedUtc, sha256, identities: {},
    publicSource: { edition:pack.edition, publisher:pack.publisher, license:pack.license, profile:pack.profile, acquiredUtc:pack.acquiredUtc } };
  const rows: HistoryObservation[] = [];
  for (const series of pack.series) {
    const listing = HISTORY_CATALOG.find(item => item.ticker === series.ticker);
    requireField(listing && listing.isin === series.isin && listing.mic === series.mic && listing.currency === series.currency);
    requireField(series.tri.length === pack.dates.length && series.tri.every(n => Number.isFinite(n) && n > 0));
    const reviewed = series.ticker === "SPY" && series.windowReview?.protocol === "SPY_ETFIQ_TRI_ISSUER_EX_DATE_REVIEW/1" &&
      series.windowReview.returns === pack.dates.length - 1 && series.limitations.join() === "DISTRIBUTION_CHECK_UNRESOLVED";
    if (series.limitations.length && !reviewed) continue;
    const source = `ETFIQ · ${pack.edition} · ${series.attribution}`;
    const provenance = `${pack.profile} · ETFIQ TRI · ${series.upstreamSha256} · ${pack.license}${reviewed ? " · SPY issuer review "+series.windowReview!.sha256 : ""}`;
    receipt.identities[series.ticker] = {isin: series.isin, exchange: series.mic, provider_id:series.attribution, acquired_at:pack.acquiredUtc};
    pack.dates.forEach((date,i) => rows.push({assetId:series.ticker, date, value:series.tri[i], currency:series.currency,
      returnBasis:"TOTAL_RETURN", source, provenance, frequency:"DAILY", calendar:"WEEKDAYS", closedDates:pack.closedDates}));
  }
  requireField(rows.length > 0);
  return { kind:"local", rows, name:`ETFIQ · ${pack.edition}`, receipt };
}

export async function loadPublicHistory(): Promise<HistoryDataset> {
  // Vercel's protected preview requires its own access cookie, including for static assets.
  const credentials=process.env.NEXT_PUBLIC_VERCEL_ENV==="preview" ? "same-origin" : "omit";
  const response = await fetch(PUBLIC_PACK_URL, { credentials, mode:"same-origin", referrerPolicy:"no-referrer", redirect:"error" });
  if (!response.ok || Number(response.headers.get("content-length")) > MAX_BYTES) throw new Error("PUBLIC_PACK_UNAVAILABLE");
  return decodePublicHistory(await response.arrayBuffer(), new Date().toISOString());
}
