import { MAX_HISTORY_BYTES, MAX_HISTORY_ROWS, parseHistoryCsv, HistoryImportError } from "./demo-data.ts";
import { isIsoDate } from "./engine.ts";
import { MAX_POSITIONS } from "./holdings-input.ts";
import { identityConflict, incompatibleNativeSource, type HistoryInputEvidence, type SeriesIdentities } from "./history-admission.ts";
import { readBrokerCsv, type InstrumentIdentity } from "./intake.ts";
import type { HistoryDataset } from "./session.ts";

export type SeriesEntry = {
  asset: string; providerId: string; source: string; reference: string; currency: string;
  calendar: "" | "WEEKDAYS" | "EVERY_DAY"; closures: string; confirmed: boolean; synthetic: boolean;
  isin: string; exchange: string; conid: string; acquired: string; assetClass?:string;
  dateOrder: "ISO" | "DMY" | "MDY"; decimal: "dot" | "comma";
};
export type SeriesProblem = "columns" | "basis" | "date" | "value" | "duplicate" | "evidence" | "identity" | "currency" | "calendar" | "limit" | "read";
export class SeriesInputError extends Error {
  code: SeriesProblem;
  row?: number;
  constructor(code: SeriesProblem, row?: number) { super(code); this.code = code; this.row = row; }
}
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
  const identity = {asset_class:entry.assetClass?.trim(),provider_id:entry.providerId.trim(),isin:entry.isin.trim().toUpperCase(),exchange:entry.exchange.trim().toUpperCase(),conid:entry.conid.trim()};
  if ((identity.isin && !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(identity.isin)) || (identity.conid && !/^\d{1,30}$/.test(identity.conid)) ||
      identity.exchange.length > 100 || identityConflict(position,identity)) fail("identity");
  if (position?.currency && position.currency !== currency) fail("currency");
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
  return {rows,identity,dateField:header[dateCol],levelField:header[levelCol]};
}

// Each digest refers to the original input. Never label reconstructed or concatenated text as a file hash.
export async function collectLocalSeries(
  previous: HistoryDataset | null, bytes: ArrayBuffer, kind: HistoryInputEvidence["input"], entry: SeriesEntry,
  position: InstrumentIdentity | undefined, importedUtc: string, name: string,
): Promise<HistoryDataset> {
  const priorRows=previous?.rows ?? [];
  if (priorRows.some(r=>r.assetId===entry.asset)) fail("duplicate");
  const priorInputs=previous?.receipt?.inputs ?? [];
  if (previous && !priorInputs.length) fail("evidence");
  if (priorInputs.reduce((n,r)=>n+r.bytes,bytes.byteLength)>MAX_HISTORY_BYTES) fail("limit");
  let input;
  try { input=new TextDecoder("utf-8",{fatal:true}).decode(bytes); } catch { fail("read"); }
  const {rows,identity,dateField,levelField}=importSeriesColumns(input,entry,position);
  if (priorRows.length+rows.length>MAX_HISTORY_ROWS || new Set([...priorRows.map(r=>r.assetId),entry.asset]).size>MAX_POSITIONS) fail("limit");
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  const sha256=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
  if (priorInputs.some(e=>e.sha256===sha256 || (e.source===entry.source.trim() && e.providerId===identity.provider_id))) fail("duplicate");
  const evidence: HistoryInputEvidence={sha256,bytes:bytes.byteLength,input:kind,importedUtc,assets:[entry.asset],source:entry.source.trim(),
    document:entry.reference.trim(),providerId:identity.provider_id,dateField,levelField,declaredAcquisitionDate:entry.acquired || undefined,
    synthetic:entry.synthetic,scope:"USER_CONFIRMED_INSTRUMENT"};
  const identities: SeriesIdentities=Object.assign(Object.create(null),previous?.receipt?.identities);
  identities[entry.asset]=identity;
  return {rows:[...priorRows,...rows],kind:"local",name,receipt:{importedUtc,identities,sha256:priorInputs.length?null:sha256,inputs:[...priorInputs,evidence]}};
}
