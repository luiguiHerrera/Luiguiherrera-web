import { readLimitedBytes } from "../read-limited-bytes.ts";
import { latestRiskSession, riskSessionDates } from "../risk-history-source.ts";
import { createHash } from "node:crypto";
import {createPrivateSectorPublication} from "../private-sector-publication.ts";
import publishedRisk from "../sector-risk-published.json";
import { withoutRetiredSectorIndex } from "../risk-models.ts";
import {
  buildSectorResult,
  buildUnavailableSectorResult,
  MIN_SECTOR_HISTORY,
  isSectorDate,
  parseAlphaVantagePrices,
  sectorObservationDate,
  SectorDataUnavailableError,
  SectorObservationDateError,
  SECTOR_ETFS,
  type AlphaVantageDailyResponse,
  type SectorEtfsResult,
  type SectorHistory,
} from "./sector-data-core.ts";

const REVALIDATE_SECONDS = 60 * 60 * 24;
const ALPHA_VANTAGE_ENDPOINT = "TIME_SERIES_DAILY";
const ALPHA_VANTAGE_OUTPUTSIZE = "compact";
const ALPHA_VANTAGE_REQUEST_DELAY_MS = 1200;
const ALPHA_VANTAGE_TIMEOUT_MS = 8000;

type SectorFetch = (input: string | URL | Request, init?: RequestInit & { next?: { revalidate: number } }) => Promise<Response>;

type SectorLoadOptions = {
  apiKey?: string;
  fetcher?: SectorFetch;
  sleep?: (milliseconds: number) => Promise<void>;
  now?: number;
};

export { SectorDataUnavailableError };

function isSourceTransportError(error: unknown) {
  if (!(error instanceof Error) || "digest" in error) return false;
  if (error.name === "AbortError" || error.name === "TimeoutError") return true;
  const cause = error.cause as { code?: string } | undefined;
  return error instanceof TypeError && error.message === "fetch failed" &&
    ["ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT",
      "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_SOCKET"].includes(cause?.code ?? "");
}

function providerMessage(payload: AlphaVantageDailyResponse) {
  return payload["Error Message"] ?? payload.Information ?? payload.Note;
}

function logSourceIssue(symbol: string, reason: string, details: Record<string, unknown> = {}) {
  console.warn("[dashboard:sector-etfs]", { symbol, reason, ...details });
}

async function fetchSectorHistory(
  symbol: (typeof SECTOR_ETFS)[number]["symbol"],
  apiKey: string,
  fetcher: SectorFetch,
  cutoff: string,
  record?: (symbol:string,bytes:Uint8Array)=>void,
): Promise<SectorHistory> {
  const meta = SECTOR_ETFS.find((etf) => etf.symbol === symbol);
  if (!meta) throw new Error(`unknown sector symbol: ${symbol}`);

  const url = new URL("https://www.alphavantage.co/query");
  url.searchParams.set("function", ALPHA_VANTAGE_ENDPOINT);
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("outputsize", ALPHA_VANTAGE_OUTPUTSIZE);
  url.searchParams.set("apikey", apiKey);

  let response: Response;
  try {
    response = await fetcher(url, {
      // HTTP 200 may contain a quota error. Only the validated sector snapshot
      // below is cacheable; never retain the raw provider response for a day.
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(ALPHA_VANTAGE_TIMEOUT_MS),
    });
  } catch (error) {
    if (!isSourceTransportError(error)) throw error;
    throw new SectorDataUnavailableError(`Alpha Vantage ${symbol} ${error instanceof Error && ['AbortError','TimeoutError'].includes(error.name)?'timeout':'transport unavailable'}`);
  }
  if (!response.ok) {
    logSourceIssue(symbol, "http_error", { status: response.status });
    throw new SectorDataUnavailableError(`Alpha Vantage ${symbol} HTTP ${response.status}`);
  }

  let payload: AlphaVantageDailyResponse;
  try {
    if (Number(response.headers.get('content-length')) > 600_000) {
      await response.body?.cancel();
      throw new SectorDataUnavailableError('Sector response exceeds compact size');
    }
    const bytes = await readLimitedBytes(response, 600_000);
    if (bytes === null) throw new SectorDataUnavailableError('Sector response exceeds compact size');
    const original=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    if(bytes.length>0 && apiKey.length>=12 && original.includes(apiKey)) throw new SectorDataUnavailableError('Sector response echoed credential');
    payload = JSON.parse(original);
    record?.(symbol,bytes);
  } catch (error) {
    const invalidEncoding=error instanceof TypeError && (error as {code?:string}).code==='ERR_ENCODING_INVALID_ENCODED_DATA';
    if (!(error instanceof SyntaxError && !("digest" in error)) && !invalidEncoding && !isSourceTransportError(error)) throw error;
    throw new SectorDataUnavailableError(`Alpha Vantage ${symbol} invalid response`);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
      [payload["Error Message"], payload.Information, payload.Note].some(value => value !== undefined && typeof value !== "string")) {
    throw new SectorDataUnavailableError(`Alpha Vantage ${symbol} invalid payload`);
  }
  const series = payload["Time Series (Daily)"];
  if (series !== undefined && (!series || typeof series !== "object" || Array.isArray(series) ||
      Object.keys(series).some(date => !isSectorDate(date)))) {
    throw new SectorDataUnavailableError(`Alpha Vantage ${symbol} invalid daily series`);
  }
  const prices = parseAlphaVantagePrices(payload).filter(point => point.date <= cutoff);
  if (series && prices.length !== Object.keys(series).filter(date => date <= cutoff).length) {
    throw new SectorDataUnavailableError(`Alpha Vantage ${symbol} invalid closed-session quote`);
  }
  const message = providerMessage(payload);
  if (message || prices.length < MIN_SECTOR_HISTORY) {
    const code = message && /rate.limit|call.frequency|calls.per|quota/i.test(message) ? 'quota'
      : message && /premium|subscription|access denied|invalid api key/i.test(message) ? 'entitlement' : 'provider response';
    logSourceIssue(symbol, message ? code : 'insufficient_history', { parsedRows: prices.length });
    throw new SectorDataUnavailableError(message ? `Alpha Vantage ${symbol} ${code}` : `Alpha Vantage ${symbol} returned ${prices.length} sessions`);
  }

  if (payload["Meta Data"]?.["2. Symbol"] !== symbol) {
    throw new SectorDataUnavailableError(`Alpha Vantage ${symbol} identity mismatch`);
  }
  if (prices[0].date < "2020-01-01") throw new SectorDataUnavailableError(`Alpha Vantage ${symbol} outside the supported calendar`);
  if(prices.at(-1)?.date!==cutoff)throw new SectorDataUnavailableError(`Alpha Vantage ${symbol} stale close`);
  const expected = riskSessionDates(prices[0].date, cutoff);
  if (expected.length !== prices.length || expected.some((date, index) => date !== prices[index].date)) {
    throw new SectorDataUnavailableError(`Alpha Vantage ${symbol} incomplete daily sessions through ${cutoff}`);
  }
  return {
    symbol,
    name: meta.name,
    group: meta.group,
    latestDate: prices.at(-1)?.date ?? "",
    prices,
    closeConvention: "close",
  };
}

export type SectorBatch = {
  snapshot: SectorEtfsResult;
  sources: {symbol:string;sha256:string;raw:string;first:string;last:string;observations:number}[];
  start:string;
  end:string;
  observations:number;
};
export async function acquireSectorBatch(options: SectorLoadOptions & {apiKey:string;delayMs?:number;beforeRequest?:()=>void;transportRetry?:boolean}):Promise<SectorBatch>{
  const now=options.now??Date.now();
  const cutoff=latestRiskSession(new Date(now).toISOString());
  const histories:SectorHistory[]=[];
  const sources:SectorBatch['sources']=[];
  const sleep=options.sleep??(ms=>new Promise(resolve=>setTimeout(resolve,ms)));
  let canRetry=options.transportRetry===true;
  for(const etf of SECTOR_ETFS) {
    let raw:Uint8Array|undefined;
    const fetchOne=()=>{
      options.beforeRequest?.();
      return fetchSectorHistory(etf.symbol,options.apiKey,options.fetcher??fetch,cutoff,(_,bytes)=>{raw=bytes;});
    };
    let history:SectorHistory;
    try{history=await fetchOne();}
    catch(error){
      if(!canRetry || !(error instanceof SectorDataUnavailableError) || !/transport unavailable|timeout|HTTP 502|HTTP 504/.test(error.message))throw error;
      canRetry=false;
      await sleep(options.delayMs??ALPHA_VANTAGE_REQUEST_DELAY_MS);
      history=await fetchOne();
    }
    if(!raw)throw new SectorDataUnavailableError('Sector source bytes unavailable');
    histories.push(history);
    sources.push({symbol:etf.symbol,sha256:createHash('sha256').update(raw).digest('hex'),
      raw:Buffer.from(raw).toString('base64'),first:history.prices[0].date,last:history.latestDate,observations:history.prices.length});
    if(histories.length<SECTOR_ETFS.length)await sleep(options.delayMs??ALPHA_VANTAGE_REQUEST_DELAY_MS);
  }
  const snapshot=buildSectorResult(histories,now);
  const start=sources.map(s=>s.first).sort().at(-1)!;
  return {snapshot,sources,start,end:cutoff,observations:riskSessionDates(start,cutoff).length};
}

// Explicitly injected source for conformity and offline diagnostics. Public readers have no provider transport.
export async function loadSectorEtfsData(options:SectorLoadOptions={}):Promise<SectorEtfsResult>{
  if(!options.apiKey || !options.fetcher)return buildUnavailableSectorResult('credencial o transporte de diagnóstico ausentes');
  try{return (await acquireSectorBatch({...options,apiKey:options.apiKey})).snapshot;}
  catch(error){
    if(!(error instanceof SectorDataUnavailableError))throw error;
    return buildUnavailableSectorResult(error.message);
  }
}

export function createDailySectorCache(loader: () => Promise<SectorEtfsResult>, now: () => number = Date.now) {
  let cached: { expiresAt: number; promise: Promise<SectorEtfsResult> } | null = null;
  return () => {
    const current = now();
    if (cached && current < cached.expiresAt) return cached.promise;
    const promise = loader();
    cached = { expiresAt: current + REVALIDATE_SECONDS * 1000, promise };
    // A transient rejection is not a daily snapshot. Preserve single-flight
    // reads, but allow recovery rather than retaining a full day of failure.
    void promise.catch(() => { if (cached?.promise === promise) cached = null; });
    return cached.promise;
  };
}

export function assertUsableSectorRotation(rotation: SectorEtfsResult["rotation"], now = Date.now(), allowStale = false) {
  const sectors = Array.isArray(rotation?.sectors) ? rotation.sectors : [];
  const expected = new Set<string>(SECTOR_ETFS.map(({ symbol }) => symbol));
  const actual = new Set(sectors.map(sector => sector?.etfTicker));
  const dates = new Set(sectors.map(sector => sector?.lastUpdated));
  const date = sectors[0]?.lastUpdated ?? "";
  const end = Date.parse(`${date}T23:59:59Z`);
  if (rotation?.dataStatus !== "automated" || sectors.length !== expected.size ||
      actual.size !== expected.size || [...actual].some(symbol => !expected.has(symbol)) ||
      dates.size !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(end) ||
      new Date(end).toISOString().slice(0, 10) !== date ||
      date > latestRiskSession(new Date(now).toISOString()) || !allowStale && date !== latestRiskSession(new Date(now).toISOString())) {
    throw new SectorDataUnavailableError("Sector snapshot lacks complete, dated, fresh coverage; cache not updated");
  }
}

export function requireCompleteSectorSnapshot(result: SectorEtfsResult, now = Date.now(), allowStale = false) {
  assertUsableSectorRotation(result?.rotation, now, allowStale);
  if (result?.module?.dataStatus !== "automated" || result?.quantRisk?.dataStatus !== "automated") {
    throw new SectorDataUnavailableError("Sector snapshot is unavailable; cache not updated");
  }
  const rows = result.rotation!.sectors;
  if (rows.some(sector => !Array.isArray(sector.dailyReturns) || sector.dailyReturns.length < MIN_SECTOR_HISTORY - 1 ||
      sector.dailyReturns.some(value => !Number.isFinite(value)))) {
    throw new SectorDataUnavailableError("Sector return history is incomplete; cache not updated");
  }
  const q=result.quantRisk;
  if(![q.ewmaVolAnnualized,q.garchVolForecast,q.averageCorrelation21d,q.averageCorrelation63d,
    q.defensiveGrowthCorrelation21d,q.sectorDispersion1w,q.sectorDispersion1m].every(value=>typeof value==='number'&&Number.isFinite(value))
    ||q.ewmaVolAnnualized!<0||q.garchVolForecast!<0||q.modelStatus!=="estimated"){
    throw new SectorDataUnavailableError("Sector model output is incomplete; cache not updated");
  }
  const cut = rows[0].lastUpdated;
  if ([result.module, result.rotation!, q].some(part => sectorObservationDate(part.lastUpdated) !== cut)) {
    throw new SectorObservationDateError("Sector model, module and rotation dates must match all eleven closes");
  }
  return result;
}

export const sectorModelSeed={...buildUnavailableSectorResult("Historical sector rankings unavailable"),quantRisk:publishedRisk.quantRisk} as SectorEtfsResult;
const getPublication=createPrivateSectorPublication({seed:sectorModelSeed,validate:requireCompleteSectorSnapshot,
  isSourceError:error=>error instanceof SectorDataUnavailableError});

export async function getStrictSectorEtfsData() {
  const snapshot=await getPublication();
  if(snapshot.quantRisk.dataStatus==='unavailable')throw new SectorDataUnavailableError('No validated sector backup');
  return {...snapshot,quantRisk:withoutRetiredSectorIndex(snapshot.quantRisk)};
}

export async function getSectorEtfsData(options?: SectorLoadOptions) {
  try {
    return options
      ? requireCompleteSectorSnapshot(await loadSectorEtfsData(options), options.now ?? Date.now())
      : await getStrictSectorEtfsData();
  } catch (error) {
    if (!(error instanceof SectorDataUnavailableError)) throw error;
    return buildUnavailableSectorResult(error.message);
  }
}

export type { SectorEtfsResult } from "./sector-data-core.ts";
