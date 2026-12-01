import { isIsoDate, type HistoryObservation } from "./engine.ts";
import { readBrokerCsv } from "./intake.ts";

export type SeriesProblem = "columns" | "basis" | "date" | "value" | "duplicate" | "evidence" | "identity" | "currency" | "calendar" | "limit" | "read" | "fx" | "fx_time" | "fx_grid";
export class SeriesInputError extends Error {
  code: SeriesProblem;
  row?: number;
  constructor(code: SeriesProblem, row?: number) { super(code); this.code = code; this.row = row; }
}
export type FxDeclaration = {
  mode: "rates" | "provider"; source: string; methodology: string; acquired: string; confirmed: boolean;
  decimal?: "dot" | "comma"; rates?: ArrayBuffer; input?: "FILE" | "PASTED_UTF8"; synthetic?: boolean;
};
export type FxEvidence = {
  profile: "pfl-local-currency-translation/1"; method: "MATCHED_INSTANT" | "PROVIDER_TRANSLATED";
  from: string; to: string; source: string; methodology: string; acquired: string;
  authorization: "USER_CONFIRMED_LOCAL_USE"; direction: "MULTIPLY" | "DIVIDE" | "PROVIDER_DECLARED";
  decimal?: "dot" | "comma"; rateField?: string; sha256?: string; bytes?: number; input?: "FILE" | "PASTED_UTF8"; synthetic?: boolean;
  valuationClock?: "DECLARED_BY_USER" | "ETFIQ_US_EQUITY_CLOSE_2024_2026";
};
const fail = (code:SeriesProblem, row?:number):never => { throw new SeriesInputError(code,row); };
export const validEvidenceText = (s:string) => !!s.trim() && s.length<=200 && !/[\r\n]/.test(s);
const currencies = new Set<string>(Intl.supportedValuesOf("currency"));

/** Both wire timestamps are UTC seconds. The observation date is the source session label. */
function utcInstant(text:string) {
  return /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\dZ$/.test(text) && isIsoDate(text.slice(0,10));
}
const earlyCloses = new Set(["2024-07-03","2024-11-29","2024-12-24","2025-07-03","2025-11-28","2025-12-24","2026-11-27","2026-12-24"]);
// NYSE Group's 2024–26 cash equity calendar. Only called for already admitted US pack sessions.
const easternClock = new Intl.DateTimeFormat("en-GB",{timeZone:"America/New_York",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
export function matchesPublicClosingInstant(date:string, utc:string) {
  if (!utcInstant(utc) || utc.slice(0,10)!==date || date<"2024-01-01" || date>"2026-12-31") return false;
  return easternClock.format(new Date(utc)) === (earlyCloses.has(date) ? "13:00:00" : "16:00:00");
}
export async function sha256Input(bytes:ArrayBuffer) {
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  return Array.from(digest,byte=>byte.toString(16).padStart(2,"0")).join("");
}
export function translateHistory(
  rows:readonly HistoryObservation[], quote:string, report:string, declaration:FxDeclaration,
  decimal:"dot"|"comma", publicClose=false,
):{rows:HistoryObservation[]; evidence:FxEvidence} {
  const {source,methodology,acquired,mode,confirmed}=declaration;
  if (!currencies.has(quote) || !currencies.has(report) || quote===report || !confirmed || !validEvidenceText(source) ||
      !validEvidenceText(methodology) || !isIsoDate(acquired) || acquired>new Date().toISOString().slice(0,10) ||
      !rows.length || rows.some(r=>r.date>acquired)) fail("fx");
  // Explicit field conventions that contradict the local authorization cannot acquire the translation label.
  const methodText=methodology.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  if (/\b(?:currency[- ]hedged (?:index|return|share class)|(?:usd|eur|gbp|chf|jpy)[- ]hedged (?:index|return|share class)|(?:clase|indice|retorno) (?:cubiert[oa]|con cobertura)|(?:single|constant|current|latest) (?:spot |fx |exchange )?rate (?:for|across) (?:all|the full)|(?:tipo|cambio) (?:actual|constante) (?:para|en) tod)/.test(methodText)) fail("fx");
  const evidence:FxEvidence={profile:"pfl-local-currency-translation/1",method:mode==="rates"?"MATCHED_INSTANT":"PROVIDER_TRANSLATED",
    from:quote,to:report,source:source.trim(),methodology:methodology.trim(),acquired,authorization:"USER_CONFIRMED_LOCAL_USE",
    direction:"PROVIDER_DECLARED",synthetic:declaration.synthetic || /synthetic|sint[eé]tic/i.test(source+" "+methodology) || undefined};
  if (mode==="provider") {
    if (publicClose || declaration.rates || rows.some(row=>row.currency!==report)) fail("fx");
    return {rows:[...rows],evidence};
  }
  if (mode!=="rates" || !declaration.rates || rows.some(row=>row.currency!==quote)) fail("fx");
  let table:string[][];
  try { table=readBrokerCsv(new TextDecoder("utf-8",{fatal:true}).decode(declaration.rates)); }
  catch(e) { throw new SeriesInputError(e instanceof Error && e.message==="size"?"limit":"fx"); }
  const header=table[0];
  const direct=report+"_per_"+quote, inverse=quote+"_per_"+report;
  if (header.length!==4 || header[0]!=="Date" || header[1]!=="Valuation UTC" || header[2]!=="FX UTC" ||
      (header[3]!==direct && header[3]!==inverse)) fail("fx",1);
  const multiply=header[3]===direct;
  const quotes=new Map<string,number>();
  const fxDecimal=declaration.decimal ?? decimal;
  const grammar=fxDecimal==="comma"?/^\d+(,\d+)?([eE][+-]?\d+)?$/:/^\d+(\.\d+)?([eE][+-]?\d+)?$/;
  for (let i=1;i<table.length;i++) {
    const [date,valuation,fixing,text]=table[i];
    if (table[i].length!==4 || !isIsoDate(date) || quotes.has(date)) fail("fx_grid",i+1);
    // Closed profile: same dated session and exact instant; no previous/next fixing or interpolation.
    if (!utcInstant(valuation) || valuation!==fixing || valuation.slice(0,10)!==date ||
        (publicClose && !matchesPublicClosingInstant(date,valuation))) fail("fx_time",i+1);
    const rate=Number(text.replace(",","."));
    if (!grammar.test(text) || !Number.isFinite(rate) || rate<=0) fail("fx",i+1);
    quotes.set(date,rate);
  }
  if (rows.length!==quotes.size) fail("fx_grid");
  const values=rows.map(row=>{
    const rate=quotes.get(row.date);
    if (rate===undefined) throw new SeriesInputError("fx_grid");
    const value=multiply ? row.value*rate : row.value/rate;
    if (!Number.isFinite(value) || value<=0) fail("value");
    return {...row,currency:report,value};
  });
  return {rows:values,evidence:{...evidence,direction:multiply?"MULTIPLY":"DIVIDE",rateField:header[3],
    decimal:fxDecimal,input:declaration.input,bytes:declaration.rates!.byteLength,valuationClock:publicClose?"ETFIQ_US_EQUITY_CLOSE_2024_2026":"DECLARED_BY_USER"}};
}
