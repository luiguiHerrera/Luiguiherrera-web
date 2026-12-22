import { isIsoDate, type HistoryObservation } from "./engine.ts";
import { HISTORY_CATALOG } from "./history-catalog.ts";
import type { LocalReceipt } from "./history-admission.ts";
import type { HistoryDataset } from "./session.ts";

import release from "./etfiq-release.json" with { type: "json" };

export const PUBLIC_PACK_URL = `/pfl/etfiq-tri-${release.edition}.json`;
export const PUBLIC_PACK_SHA256 = release.sha256;
export const PUBLIC_PACK_PROFILE = release.profile;
export const PUBLIC_PACK_EDITION = release.edition;
export const PUBLIC_PACK_AVAILABLE: readonly string[] = release.admitted;
export const PUBLIC_PACK_REVIEW: readonly string[] = release.underReview;
export const PUBLIC_PACK_AVAILABLE_FROM = release.acquiredUtc.slice(0, 10);
export const PUBLIC_PACK_FIRST = release.first;
export const PUBLIC_PACK_SESSIONS = release.sessions;
export const PUBLIC_PACK_SPY_CHECKED_RETURNS = release.spyWindowReturnsChecked;
export const PUBLIC_PACK_QQQ_ISSUER_CLOSES = release.qqqIssuerCloses;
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
  requireField(bytes.byteLength === release.bytes && bytes.byteLength <= MAX_BYTES);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const sha256 = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
  requireField(sha256 === PUBLIC_PACK_SHA256);
  const pack: Pack = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  requireField(pack.profile === PUBLIC_PACK_PROFILE && pack.edition === PUBLIC_PACK_EDITION &&
    pack.publisher === "ETFIQ" && pack.license === LICENSE && pack.calendar === "WEEKDAYS");
  requireField(pack.acquiredUtc === release.acquiredUtc && pack.dates.length === release.sessions && pack.first === release.first && pack.dates[0] === pack.first && pack.dates.at(-1) === pack.last &&
    pack.last === pack.edition && pack.dates.every((d,i) => isIsoDate(d) && (!i || d > pack.dates[i-1])));
  const receipt: LocalReceipt = { importedUtc, sha256, identities: {},
    publicSource: { edition:pack.edition, publisher:pack.publisher, license:pack.license, profile:pack.profile, acquiredUtc:pack.acquiredUtc, bytes:bytes.byteLength } };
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
  requireField(rows.length > 0 && pack.series.length === new Set(pack.series.map(s => s.ticker)).size);
  requireField(Object.keys(receipt.identities).sort().join() === [...release.admitted].sort().join() &&
    pack.series.filter(s => !receipt.identities[s.ticker]).map(s => s.ticker).sort().join() === [...release.underReview].sort().join());
  return { kind:"local", rows, byteLength:bytes.byteLength, limitationsByAsset:Object.fromEntries(pack.series.map(s => [s.ticker, s.limitations])), name:`ETFIQ · ${pack.edition}`, receipt };
}

export async function loadPublicHistory(): Promise<HistoryDataset> {
  // Vercel's protected preview requires its own access cookie, including for static assets.
  const credentials=process.env.NEXT_PUBLIC_VERCEL_ENV==="preview" ? "same-origin" : "omit";
  const response = await fetch(PUBLIC_PACK_URL, { credentials, mode:"same-origin", referrerPolicy:"no-referrer", redirect:"error" });
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > MAX_BYTES) {
    await response.body?.cancel();
    throw new Error("PUBLIC_PACK_UNAVAILABLE");
  }
  // Enforce the decoded byte limit even for compressed or chunked transfers without a length.
  const reader = response.body.getReader();
  const bytes = new Uint8Array(MAX_BYTES);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.length > bytes.length - length) {
        await reader.cancel();
        throw new Error("PUBLIC_PACK_UNAVAILABLE");
      }
      bytes.set(value, length);
      length += value.length;
    }
  } finally {
    reader.releaseLock();
  }
  return decodePublicHistory(bytes.buffer.slice(0, length), new Date().toISOString());
}
