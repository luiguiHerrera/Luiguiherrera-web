import { MAX_HISTORY_BYTES, MAX_HISTORY_ROWS, parseHistoryCsv, HistoryImportError } from "./demo-data.ts";
import { isIsoDate } from "./engine.ts";
import { MAX_POSITIONS } from "./holdings-input.ts";
import { identityConflict, incompatibleNativeSource, publicListingMatch, type HistoryIdentity, type HistoryInputEvidence, type SeriesIdentities } from "./history-admission.ts";
import { readBrokerCsv, type InstrumentIdentity } from "./intake.ts";
import type { HistoryDataset } from "./session.ts";
import { PUBLIC_PACK_SHA256 } from "./public-history.ts";
import { translateHistory, sha256Input, SeriesInputError, type SeriesProblem, type FxDeclaration } from "./history-fx.ts";
export { SeriesInputError, type SeriesProblem } from "./history-fx.ts";
export type NativeSelection = {dataset:HistoryDataset; series:string};

export type SeriesEntry = {
  asset: string; quoteCurrency?:string; reportingCurrency?:string; fx?:FxDeclaration; publicNative?:NativeSelection; cashTermsConfirmed?:boolean; fxFile?:File; providerId: string; source: string; reference: string; currency: string;
  calendar: "" | "WEEKDAYS" | "EVERY_DAY"; closures: string; confirmed: boolean; synthetic: boolean;
  isin: string; exchange: string; conid: string; acquired: string; assetClass?:string;
  dateOrder: "ISO" | "DMY" | "MDY"; decimal: "dot" | "comma";
};
function fail(code: SeriesProblem, row?: number): never { throw new SeriesInputError(code, row); }
const fieldKey = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g, "");
// Only explicit index LEVEL fields are accepted. A price, daily return or account index needs a different authority.
const dateFields = new Set(["date","fecha","valuationdate","fechadevaloracion","asofdate"]);
const levelFields = new Set(["totalreturnindex","totalreturnlevel","totalreturnindexlevel","indicederetornototal",
  "niveldelindicederetornototal","nivelderetornototal","indicederentabilidadtotal","totreturnindexgrossdvds","ri"]);
function sourceDate(s: string, order: SeriesEntry["dateOrder"]) {
  if (order === "ISO") return isIsoDate(s) ? s : null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (!m) return null;
  const day = order === "DMY" ? m[1] : m[2], month = order === "DMY" ? m[2] : m[1];
  const iso = m[3] + "-" + month.padStart(2,"0") + "-" + day.padStart(2,"0");
  return isIsoDate(iso) ? iso : null;
}

export function importSeriesColumns(input: string, entry: SeriesEntry, position?: InstrumentIdentity) {
  if (!entry.confirmed || [entry.source,entry.reference,entry.providerId].some(s => !s.trim() || s.length > 200 || /[\r\n]/.test(s))) fail("evidence");
  if (entry.acquired && (!isIsoDate(entry.acquired) || entry.acquired > new Date().toISOString().slice(0,10))) fail("date");
  const currency = entry.currency.trim().toUpperCase();
  const declaredQuote=(position?.currency || entry.asset.match(/^CASH\.([A-Z]{3})$/)?.[1] || entry.quoteCurrency || "").trim().toUpperCase();
  const quote=declaredQuote || (entry.reportingCurrency ? "" : currency);
  if (!quote) fail("currency");
  if (entry.quoteCurrency && quote!==entry.quoteCurrency.trim().toUpperCase()) fail("identity");
  const report=entry.reportingCurrency?.trim().toUpperCase() || currency;
  const identity:HistoryIdentity = {quote_currency:declaredQuote || undefined,asset_class:entry.assetClass?.trim(),provider_id:entry.providerId.trim(),isin:entry.isin.trim().toUpperCase(),exchange:entry.exchange.trim().toUpperCase(),conid:entry.conid.trim()};
  if ((identity.isin && !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(identity.isin)) || (identity.conid && !/^\d{1,30}$/.test(identity.conid)) ||
      (identity.exchange?.length ?? 0) > 100 || identityConflict(position,identity)) fail("identity");
  if (!entry.fx && (quote!==currency || report!==currency)) fail("currency");
  if (entry.fx && (quote===report || !entry.acquired)) fail("fx");
  if (entry.asset.startsWith("CASH.") && quote!==report && !entry.cashTermsConfirmed) fail("evidence");
  if (!/^[A-Z]{3}$/.test(currency)) fail("currency");
  const closures = entry.closures.trim() ? entry.closures.trim().split(/[\s,|]+/) : [];
  if (closures.length && entry.calendar !== "WEEKDAYS") fail("calendar");
  if (closures.join("|").length > 4096 || closures.some((d,i)=>!isIsoDate(d) || (i>0 && d<=closures[i-1]))) fail("calendar");
  if (new TextEncoder().encode(input).length > MAX_HISTORY_BYTES) fail("limit");
  let table: string[][];
  try { table = readBrokerCsv(input); } catch (e) { fail(e instanceof Error && e.message === "size" ? "limit" : "columns"); }
  const header = table[0];
  if (header.length !== 2) fail("columns",1);
  const dateCol = header.findIndex(s=>dateFields.has(fieldKey(s)));
  if (dateCol === -1) fail("columns",1);
  const levelCol = 1-dateCol;
  if (/[%‰]/.test(header[levelCol]) || !levelFields.has(fieldKey(header[levelCol]))) fail("basis",1);
  const ordered: {date:string; decimal:string}[] = [];
  const seen = new Set<string>();
  for (let i=1;i<table.length;i++) {
    if (table[i].length !== 2) fail("columns",i+1);
    const date=sourceDate(table[i][dateCol],entry.dateOrder);
    if (!date) fail("date",i+1);
    if (seen.has(date)) fail("duplicate",i+1);
    seen.add(date);
    const raw=table[i][levelCol];
    const grammar=entry.decimal==="comma" ? /^\d+(,\d+)?([eE][+-]?\d+)?$/ : /^\d+(\.\d+)?([eE][+-]?\d+)?$/;
    const decimal=raw.replace(",",".");
    if (!grammar.test(raw) || !Number.isFinite(Number(decimal)) || Number(decimal)<=0) fail("value",i+1);
    ordered.push({date,decimal});
  }
  // Sorting changes only the presentation order. Every original date and level must survive.
  ordered.sort((a,b)=>a.date.localeCompare(b.date));
  if (entry.acquired && ordered.at(-1)!.date>entry.acquired) fail("date");
  const csv = ["date,asset,value,currency,return_basis",...ordered.map(r=>[r.date,entry.asset,r.decimal,currency,"TOTAL_RETURN"].join(","))].join("\n");
  let parsed;
  try { parsed=parseHistoryCsv(csv); }
  catch(e) { if (e instanceof HistoryImportError && e.issue.code==="currency") fail("currency"); fail("limit"); }
  const source=(entry.synthetic ? "SYNTHETIC · " : "")+entry.source.trim();
  const provenance=entry.reference.trim();
  const rows=parsed.map(row=>({...row,source,provenance,calendar:entry.calendar||undefined,
    frequency:entry.calendar?"DAILY" as const:undefined,closedDates:closures}));
  const nativeIssue=incompatibleNativeSource(rows[0],position,identity);
  if (nativeIssue) fail(nativeIssue==="AMBIGUOUS_SPOT_OR_LISTED_PRODUCT"?"identity":"basis");
  if (!entry.fx) return {rows,identity,dateField:header[dateCol],levelField:header[levelCol]};
  const converted=translateHistory(rows,quote,report,entry.fx,entry.decimal);
  return {rows:converted.rows,identity:{...identity,fx:converted.evidence},dateField:header[dateCol],levelField:header[levelCol]};
}

async function readGuidedInput(bytes:ArrayBuffer,entry:SeriesEntry,position:InstrumentIdentity|undefined) {
  const selection=entry.publicNative;
  if (selection) {
    const {dataset,series}=selection;
    const receipt=dataset.receipt;
    const nativePublic=receipt?.publicSource;
    if (!nativePublic || receipt.sha256!==PUBLIC_PACK_SHA256 || bytes.byteLength || !entry.confirmed ||
        !entry.fx || entry.fx.mode!=="rates" || !entry.reportingCurrency) fail("evidence");
    const nativeRows=dataset.rows.filter(row=>row.assetId===series);
    const listing=receipt.identities[series];
    if (!nativeRows.length || !publicListingMatch(entry.asset,position,series,listing,nativeRows[0].currency)) fail("identity");
    const quote=nativeRows[0].currency;
    const converted=translateHistory(nativeRows,quote,entry.reportingCurrency,entry.fx,entry.decimal,true);
    const identity:HistoryIdentity={...listing,quote_currency:quote,fx:converted.evidence};
    return {rows:converted.rows,identity,sha256:receipt.sha256,baseBytes:nativePublic.bytes ?? dataset.byteLength ?? 0,
      source:nativePublic.publisher,document:nativePublic.license,dateField:"dates",levelField:"tri",
      declaredAcquisitionDate:nativePublic.acquiredUtc.slice(0,10),nativePublic,
      limitations:dataset.limitationsByAsset?.[series]};
  }
  let input;
  try { input=new TextDecoder("utf-8",{fatal:true}).decode(bytes); } catch { fail("read"); }
  return {...importSeriesColumns(input,entry,position),sha256:await sha256Input(bytes),baseBytes:bytes.byteLength,
    declaredAcquisitionDate:entry.acquired || undefined,source:entry.source.trim(),document:entry.reference.trim(),
    nativePublic:undefined,limitations:undefined};
}

// Each digest refers to the original input. Never label reconstructed or concatenated text as a file hash.
export async function collectLocalSeries(
  previous: HistoryDataset | null, bytes: ArrayBuffer, kind: HistoryInputEvidence["input"], entry: SeriesEntry,
  position: InstrumentIdentity | undefined, importedUtc: string, name: string,
): Promise<HistoryDataset> {
  const assetKey=entry.publicNative?.series ?? entry.asset;
  const priorRows=previous?.rows ?? [];
  if (priorRows.some(r=>r.assetId===assetKey)) fail("duplicate");
  const priorInputs=previous?.receipt?.inputs ?? [];
  if (previous && !priorInputs.length) fail("evidence");
  if (entry.fxFile) {
    if (!entry.fx || entry.fx.rates || entry.fxFile.size+bytes.byteLength>MAX_HISTORY_BYTES) fail("limit");
    entry={...entry,fx:{...entry.fx,rates:await entry.fxFile.arrayBuffer()}};
  }
  const fxBytes=entry.fx?.rates?.byteLength ?? 0;
  if (priorInputs.reduce((n,r)=>n+r.bytes+(r.fx?.bytes??0),bytes.byteLength+fxBytes)>MAX_HISTORY_BYTES) fail("limit");
  const parsed=await readGuidedInput(bytes,entry,position);
  const {sha256,baseBytes,source,document,dateField,levelField,declaredAcquisitionDate,nativePublic,limitations}=parsed;
  let {rows,identity}=parsed;
  if (priorRows.length+rows.length>MAX_HISTORY_ROWS || new Set([...priorRows.map(r=>r.assetId),assetKey]).size>MAX_POSITIONS) fail("limit");
  if (priorInputs.some(e=>e.sha256===sha256 || (e.source===source && e.providerId===identity.provider_id))) fail("duplicate");
  if (identity.fx) {
    if (entry.fx?.rates) identity={...identity,fx:{...identity.fx,sha256:await sha256Input(entry.fx.rates)}};
    const fx=identity.fx!;
    const label=(fx.synthetic ? "SYNTHETIC · " : "")+fx.source;
    rows=rows.map(row=>({...row,source:row.source+" · FX "+label,provenance:row.provenance+" · "+fx.profile+" · "+fx.from+" → "+fx.to+" · "+fx.method}));
  }
  const evidence: HistoryInputEvidence={sha256,bytes:baseBytes,input:nativePublic?"PUBLIC_PACK":kind,importedUtc,assets:[assetKey],source,
    document,providerId:identity.provider_id,dateField,levelField,declaredAcquisitionDate,nativePublic,dateOrder:nativePublic?"ISO":entry.dateOrder,decimal:entry.decimal,cashTermsConfirmed:entry.cashTermsConfirmed || undefined,
    quoteCurrency:identity.quote_currency,inputCurrency:entry.publicNative ? identity.quote_currency : entry.currency.trim().toUpperCase(),
    reportingCurrency:rows[0].currency,fx:identity.fx,synthetic:entry.synthetic || !!identity.fx?.synthetic,scope:"USER_CONFIRMED_INSTRUMENT"};
  const identities: SeriesIdentities=Object.assign(Object.create(null),previous?.receipt?.identities);
  identities[assetKey]=identity;
  return {rows:[...priorRows,...rows],kind:"local",name,limitationsByAsset:limitations ? {[assetKey]:limitations} : undefined,receipt:{importedUtc,identities,sha256:priorInputs.length || identity.fx?.method==="MATCHED_INSTANT"?null:sha256,inputs:[...priorInputs,evidence]}};
}
