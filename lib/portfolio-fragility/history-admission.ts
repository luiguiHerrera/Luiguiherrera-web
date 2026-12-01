import { isIsoDate, type HistoryObservation } from "./engine.ts";
import { HistoryImportError, parseHistoryCsv, MAX_HISTORY_BYTES } from "./demo-data.ts";
import { HISTORY_BUNDLE_FORMAT } from "./history-bundle.ts";
import type { InstrumentIdentity } from "./broker-types.ts";

type HistoryIdentity = { isin?: string; conid?: string; exchange?: string; provider_id?: string; acquired_at?: string };
export type SeriesIdentities = Record<string, HistoryIdentity>;
export type HistoryInputEvidence = {
  sha256: string; bytes: number; input: "FILE" | "PASTED_UTF8"; importedUtc: string;
  assets: string[]; source?: string; document?: string; providerId?: string; levelField?: string;
  dateField?: string; declaredAcquisitionDate?: string; synthetic?: boolean; scope?: "USER_CONFIRMED_INSTRUMENT";
};
export type PublicSeriesSource = { edition: string; publisher: string; license: string; profile: string; acquiredUtc: string };
export type LocalReceipt = { importedUtc: string; sha256: string | null; identities: SeriesIdentities; inputs?: HistoryInputEvidence[]; publicSource?:PublicSeriesSource };

export function publicVintageEligible(source:PublicSeriesSource, analysisDate:string) {
  const availableSince=source.acquiredUtc.slice(0,10);
  return isIsoDate(availableSince) && isIsoDate(source.edition) && isIsoDate(analysisDate) && availableSince<=analysisDate && source.edition<=analysisDate;
}

export function publicListingMatch(asset:string, position:InstrumentIdentity | undefined, series:string, listed:HistoryIdentity | undefined, currency:string) {
  if (!listed?.isin || !listed.exchange || !currency) return false;
  const venue=(s:string)=>({ARCA:"ARCX","NYSE ARCA":"ARCX",NASDAQ:"XNAS"}[s.toUpperCase()] ?? s.toUpperCase());
  if (!position) return asset===series || asset===listed.isin;
  if (position.currency && position.currency.toUpperCase()!==currency) return false;
  if (position.multiplier && Number(position.multiplier)!==1) return false;
  if (position.assetClass && !/^(?:stock|stocks|stk|equity|equities|fund|etf|etfs)$/i.test(position.assetClass)) return false;
  if (position.exchange && venue(position.exchange)!==venue(listed.exchange)) return false;
  if (position.isin && position.isin!==listed.isin) return false;
  if (position.ticker && position.ticker!==series) return false;
  if (position.conid && listed.conid && position.conid!==listed.conid) return false;
  return !!((position.conid && position.conid===listed.conid) || (position.isin && position.isin===listed.isin) || position.ticker===series);
}

const identityHeaders = ["isin", "conid", "exchange", "provider_id", "acquired_at"] as const;
function bad(field: string, row?: number): never {
  throw new HistoryImportError("Invalid history metadata", {code: "metadata", field, row});
}

// Existing files use the frozen observation schema. Optional identity fields stay outside the engine.
export function readHistoricalFile(input: string, json: boolean) {
  if (new TextEncoder().encode(input).length > MAX_HISTORY_BYTES) throw new HistoryImportError("History size limit", {code:"limit"});
  let csv = input;
  if (json) {
    let bundle;
    try { bundle = JSON.parse(input); } catch { bad("format"); }
    if (bundle?.format !== HISTORY_BUNDLE_FORMAT || typeof bundle.csv !== "string") bad("format");
    csv = bundle.csv;
  }
  const lines = csv.replace(/^\uFEFF/, "").trimEnd().split(/\r?\n/);
  const fields = lines[0].split(",").map(f=>f.trim().toLowerCase());
  const identities: SeriesIdentities = Object.create(null);
  if (!identityHeaders.some(f=>fields.includes(f))) return {rows: parseHistoryCsv(csv), identities};
  if (new Set(fields).size !== fields.length) bad("header", 1);
  const keep = fields.map((f,i)=>identityHeaders.some(k=>k===f) ? -1 : i).filter(i=>i>=0);
  const basic = [keep.map(i=>fields[i]).join(",")];
  const assetIndex = fields.indexOf("asset");
  if (assetIndex<0) bad("asset",1);
  for (let i=1;i<lines.length;i++) {
    if (!lines[i].trim()) continue;
    const values=lines[i].split(",").map(cell=>cell.trim());
    if (values.length!==fields.length) bad("row",i+1);
    const identity: HistoryIdentity={};
    for (const key of identityHeaders) {
      const field=values[fields.indexOf(key)];
      if (!field) continue;
      if (field.length>100 || (key==="isin" && !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(field)) ||
        (key==="conid" && !/^\d+$/.test(field)) ||
        (key==="acquired_at" && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(field) || !isIsoDate(field.slice(0,10)) || !Number.isFinite(Date.parse(field))))) bad(key,i+1);
      identity[key]=field;
    }
    const asset=values[assetIndex].toUpperCase();
    if (asset in identities && JSON.stringify(identity)!==JSON.stringify(identities[asset])) bad("identity",i+1);
    identities[asset]=identity;
    basic.push(keep.map(index=>values[index]).join(","));
  }
  return {rows:parseHistoryCsv(basic.join("\n")),identities};
}

export function evidenceAtCutoff(rows: readonly HistoryObservation[], cutoff: string) {
  let latestAvailable: string | null = null;
  let excluded = 0;
  const eligible: HistoryObservation[] = [];
  const closures=new Map<readonly string[],readonly string[]>();
  const valid=isIsoDate(cutoff);
  for (const row of rows) {
    if (latestAvailable===null || row.date>latestAvailable) latestAvailable=row.date;
    if (!valid || row.date>cutoff) {excluded++;continue;}
    if (!row.closedDates?.length) {eligible.push(row);continue;}
    let pastClosures=closures.get(row.closedDates);
    if (!pastClosures) {
      pastClosures=row.closedDates.filter(date=>date<=cutoff);
      closures.set(row.closedDates,pastClosures);
    }
    eligible.push({...row,closedDates:pastClosures});
  }
  return { eligible, excluded, latestAvailable };
}

export function identityConflict(position: InstrumentIdentity | undefined, series: HistoryIdentity | undefined) {
  if (!position || !series) return false;
  return !!((position.isin && series.isin && position.isin!==series.isin) ||
    (position.conid && series.conid && position.conid!==series.conid) ||
    (position.exchange && series.exchange && position.exchange.toUpperCase()!==series.exchange.toUpperCase()));
}

export function matchingRows(rows: readonly HistoryObservation[], links: ReadonlyMap<string,string>) {
  const brokerIds=new Map<string,string>();
  for (const [asset,series] of links) {
    if (!series || brokerIds.has(series)) return [];
    brokerIds.set(series,asset);
  }
  return rows.flatMap(row=>{
    const asset=brokerIds.get(row.assetId);
    return asset ? [asset===row.assetId ? row : {...row,assetId:asset}] : [];
  });
}

export function unambiguousLinks(
  holdings: readonly (readonly [string, InstrumentIdentity | undefined])[],
  rows: readonly HistoryObservation[], seriesIdentities: SeriesIdentities,
) {
  const sources=new Map(rows.map(row=>[row.assetId,row.currency]));
  const links=new Map<string,string>();
  for (const [asset,id] of holdings) {
    if (!id) continue;
    const matches=Object.entries(seriesIdentities).filter(([key,s])=>
      sources.get(key)===id.currency && !identityConflict(id,s) &&
      ((s.conid && s.conid===id.conid) || (s.isin && s.isin===id.isin && s.exchange && s.exchange===id.exchange)));
    if (matches.length===1) links.set(asset,matches[0][0]);
  }
  const occurrences=new Map<string,number>();
  for (const series of links.values()) occurrences.set(series,(occurrences.get(series)??0)+1);
  return new Map([...links].filter(([,series])=>occurrences.get(series)===1));
}

// A local assertion cannot promote a known provider-native profile into the frozen return-basis contract.
export function incompatibleNativeSource(row:HistoryObservation, identity?:InstrumentIdentity) {
  const declaration=row.source+" "+row.provenance;
  const nativeYahoo=/pfl-yahoo-adjusted-source\/|YAHOO_ADJUSTED_RETURN_LEVEL|(?:yahoo|yfinance).{0,35}adj(?:usted)?[ _.-]?close/i.test(declaration);
  const knownSpot=/^(crypto|cryptocurrency|cryptocurrencies|digital assets?)$/i.test(identity?.assetClass ?? "");
  const coinbaseSpot=/pfl-coinbase-source\/|coinbase/i.test(declaration) &&
    /(^|[^a-z0-9])(BTC|ETH|XBT)([-/:.]?(USD|USDC|EUR))?($|[^a-z0-9])/i.test([row.assetId,identity?.providerId,declaration].join(" "));
  return nativeYahoo ? "NATIVE_ADJUSTED_LEVEL" : knownSpot || coinbaseSpot ? "UNQUALIFIED_SPOT_GRID" : null;
}
