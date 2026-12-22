import { createHash } from "node:crypto";
import { firstVxMonth, isVxDate, vxContractSlot, VX_DEPTH } from "../vx-monthlies.ts";
import { coldVxPublication, keepVerifiedVx, readVerifiedVx, vxContractsDigest } from "../vx-publication.ts";
import type { OperationalOutcome } from "../../operations/receipts.ts";
import { latestRiskSession } from "../risk-history-source.ts";
import { privateVxStore } from "../private-vx-publication.ts";
import type { VixTermStructureClassification, VixTermStructureData, VixTermStructurePoint } from "@/lib/dashboard/types";

export type CboeSettlementRow = {
  product: string;
  symbol: string;
  expirationDate: string;
  price: number | null;
};

const CBOE_SETTLEMENT_SOURCE_URL = "https://www.cboe.com/markets/us/futures/market-statistics/settlement/futures/daily/";
const MONTHLY_VX_SYMBOL_PATTERN = /^VX\/[FGHJKMNQUVXZ][0-9]$/;

const REQUEST_TIMEOUT_MS = 8000;

function logVixTermStructure(details: Record<string, unknown>) {
  console.info("[dashboard:vix-term-structure]", details);
}

function emptyPoints(): VixTermStructurePoint[] {
  return [];
}

function buildFallbackData(sourceStatus: VixTermStructureData["sourceStatus"], reason: string): VixTermStructureData {
  logVixTermStructure({
    source: "cboe_settlement",
    reason,
    monthlyContractsFound: 0,
    selectedSymbols: [],
    sourceStatus,
  });

  return {
    source: "Cboe VIX Futures settlement prices",
    sourceUrl: CBOE_SETTLEMENT_SOURCE_URL,
    sourceStatus,
    lastUpdated: null,
    points: emptyPoints(),
    m1m2Spread: null,
    m1m2SlopePct: null,
    m1m3Spread: null,
    m1m3SlopePct: null,
    classification: "Pendiente",
    interpretation: "Estructura VIX pendiente de fuente automatizada estable.",
    whatItDoesNotMean:
      "La estructura temporal del VIX no predice por sí sola la dirección del mercado y no representa una señal de compra o venta.",
    reliabilityNote:
      "Fuente preparada sobre settlements diarios oficiales de Cboe CFE. Si la tabla no está disponible o cambia de formato, el módulo queda pendiente sin inventar datos.",
  };
}

function parseCsvRows(csv: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let inQuotes = false;

  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index];
    const next = csv[index + 1];

    if (char === '"' && next === '"') {
      value += '"';
      index += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === "," && !inQuotes) {
      row.push(value.trim());
      value = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(value.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      value = "";
      continue;
    }

    value += char;
  }

  row.push(value.trim());
  if (row.some(Boolean)) rows.push(row);

  return rows;
}

function parseSettlementPrice(value: string) {
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value.trim())) return null;
  const parsed = Number(value.replace(/,/g, ""));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function normalizeHeader(value: string) {
  return value.toLowerCase().replace(/\s+/g, "");
}

export function parseCboeSettlements(csv: string): CboeSettlementRow[] {
  const rows = parseCsvRows(csv.replace(/^\uFEFF/, ""));
  const header = rows[0] ?? [];
  const indexes = new Map(header.map((value, index) => [normalizeHeader(value), index]));
  const productIndex = indexes.get("product");
  const symbolIndex = indexes.get("symbol");
  const expirationIndex = indexes.get("expirationdate");
  const priceIndex = indexes.get("price");

  if (
    productIndex === undefined ||
    symbolIndex === undefined ||
    expirationIndex === undefined ||
    priceIndex === undefined
  ) {
    return [];
  }

  return rows
    .slice(1)
    .map((row) => {
      const price = parseSettlementPrice(row[priceIndex] ?? "");

      return {
        product: row[productIndex] ?? "",
        symbol: row[symbolIndex] ?? "",
        expirationDate: row[expirationIndex] ?? "",
        price,
      };
    });
}

export function selectMonthlyVixContracts(
  rows: CboeSettlementRow[],
  settlementDate: string,
  limit = VX_DEPTH,
) {
  const firstMonth = firstVxMonth(settlementDate);
  if (firstMonth === null || !Number.isInteger(limit) || limit <= 0) return [];
  const slots = new Map<number, CboeSettlementRow>();
  const ambiguous = new Set<number>();
  for (const raw of rows) {
    const row = { ...raw, product: raw.product.trim().toUpperCase(), symbol: raw.symbol.trim().toUpperCase(),
      expirationDate: raw.expirationDate.trim(), price: raw.price !== null && Number.isFinite(raw.price) && raw.price > 0 ? raw.price : null };
    if (row.product !== "VX" || !MONTHLY_VX_SYMBOL_PATTERN.test(row.symbol) || row.expirationDate <= settlementDate) continue;
    const slot = vxContractSlot(row.symbol, row.expirationDate, firstMonth);
    if (slot === null || slot >= limit) continue;
    const old = slots.get(slot);
    if (old && (old.expirationDate !== row.expirationDate ||
        (old.price !== null && row.price !== null && old.price !== row.price))) ambiguous.add(slot);
    if (!old || old.price === null) slots.set(slot, row);
  }
  return [...slots].sort(([a],[b]) => a - b).map(([slot, row]) =>
    ambiguous.has(slot) ? {...row, price: null} : row);
}

function htmlText(html: string) {
  return html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

/** Read the date and prices from the same official dated publication. The CSV
 * endpoint silently substitutes its latest file for unknown requested dates. */
export function parseCboeDailyPublications(html: string, asOf: string) {
  const headings = [...html.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi)];
  const publications: {settlementDate: string; rows: CboeSettlementRow[]}[] = [];
  for (let index = 0; index < headings.length; index++) {
    const heading = headings[index];
    const date = htmlText(heading[1]).match(/^Settlement Prices for (\d{4}-\d{2}-\d{2})$/)?.[1];
    if (!date || !isVxDate(date) || date > asOf.slice(0, 10)) continue;
    const section = html.slice(heading.index! + heading[0].length, headings[index + 1]?.index ?? html.length);
    // Require Cboe's own dated download link beside the publication heading.
    const links = [...section.matchAll(/<a\b[^>]*href=["']([^"']+)["']/gi)];
    const datedLink = links.some(match => {
      try {
        const url = new URL(match[1].replace(/&amp;/g, "&"), CBOE_SETTLEMENT_SOURCE_URL);
        return url.origin === "https://www-api.cboe.com"
          && /^\/us\/futures\/market_statistics\/settlement\/csv\/?$/.test(url.pathname)
          && url.searchParams.get("dt") === date;
      } catch { return false; }
    });
    if (!datedLink) continue;
    const product = [...section.matchAll(/<h4\b[^>]*>([\s\S]*?)<\/h4>/gi)]
      .find(match => /^VX\s*-\s*Cboe Volatility Index \(VX\) Futures$/.test(htmlText(match[1])));
    if (!product) continue;
    const table = section.slice(product.index! + product[0].length).match(/<table\b[^>]*>([\s\S]*?)<\/table>/i)?.[1];
    if (!table) continue;
    const rows: CboeSettlementRow[] = [];
    for (const match of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...match[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cell => htmlText(cell[1]));
      const identity = cells[0]?.match(/^(VX(?:\d{2})?\/[FGHJKMNQUVXZ]\d)\s*-\s*(\d{4}-\d{2}-\d{2})$/);
      if (!identity || cells.length !== 2) continue;
      rows.push({product:"VX", symbol:identity[1], expirationDate:identity[2], price:parseSettlementPrice(cells[1])});
    }
    if (rows.length) publications.push({settlementDate:date, rows});
  }
  return publications.sort((a,b) => b.settlementDate.localeCompare(a.settlementDate));
}

function contractLabel(expirationDate: string) {
  const date = new Date(`${expirationDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return expirationDate;
  return new Intl.DateTimeFormat("es-CO", { month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}

function formatSettlementDate(date: string) {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat("es-CO", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(parsed);
}

function classifySlope(slope: number | null): VixTermStructureClassification {
  if (slope === null) return "Pendiente";
  if (slope > 5) return "Fuerte contango";
  if (slope > 2) return "Contango moderado";
  if (slope >= -2) return "Plano";
  if (slope >= -5) return "Backwardation moderada";
  return "Backwardation fuerte";
}

function interpretationFor(classification: VixTermStructureClassification) {
  const normalized = classification.toLowerCase();
  if (normalized.includes("contango")) {
    return "Los contratos más largos cotizan por encima del vencimiento cercano. Es una estructura habitual en entornos de volatilidad más ordenada.";
  }
  if (normalized.includes("backwardation")) {
    return "Los contratos cercanos cotizan por encima de vencimientos posteriores. Suele aparecer en episodios de tensión o demanda elevada de cobertura inmediata.";
  }
  if (classification === "Plano") {
    return "La curva cercana está relativamente equilibrada. No domina una lectura clara de estructura temporal.";
  }
  return "Estructura VIX pendiente de fuente automatizada estable.";
}

export function buildDataFromContracts(contracts: CboeSettlementRow[], settlementDate: string, retrievedAt?: string): VixTermStructureData {
  const firstMonth = firstVxMonth(settlementDate);
  const points: VixTermStructurePoint[] = [];
  for (const row of selectMonthlyVixContracts(contracts, settlementDate)) {
    const slot = vxContractSlot(row.symbol, row.expirationDate, firstMonth)!;
    while (points.length <= slot) {
      points.push({ label: `VX${points.length + 1}` as VixTermStructurePoint["label"],
        symbol: null, contract: null, expirationDate: null, value: null });
    }
    points[slot] = { ...points[slot], symbol: row.symbol, contract: contractLabel(row.expirationDate),
      expirationDate: row.expirationDate, value: row.price };
  }
  // On the official roll date the dated table can contain nine listings of
  // which one expires today. Its actual row is evidence for an eight-point cold start.
  const expiring = contracts.find(row => row.product.trim().toUpperCase() === "VX" &&
    row.expirationDate === settlementDate && vxContractSlot(row.symbol, row.expirationDate, firstMonth === null ? null : firstMonth - 1) === 0);
  const vx1 = points[0]?.value ?? null;
  const vx2 = points[1]?.value ?? null;
  const vx3 = points[2]?.value ?? null;
  const m1m2Spread = vx1 !== null && vx2 !== null ? vx2 - vx1 : null;
  const m1m2SlopePct = vx1 !== null && vx2 !== null && vx1 > 0 ? (vx2 / vx1 - 1) * 100 : null;
  const m1m3Spread = vx1 !== null && vx3 !== null ? vx3 - vx1 : null;
  const m1m3SlopePct = vx1 !== null && vx3 !== null && vx1 > 0 ? (vx3 / vx1 - 1) * 100 : null;
  const classification = classifySlope(m1m2SlopePct);

  return {
    source: "Cboe VIX Futures settlement prices",
    sourceUrl: CBOE_SETTLEMENT_SOURCE_URL,
    sourceStatus: "automated",
    lastUpdated: `Último settlement disponible: ${formatSettlementDate(settlementDate)}`,
    settlementDate,
    retrievedAt: retrievedAt ?? null,
    ...(expiring ? { expiringMonthly: { symbol: expiring.symbol, expirationDate: expiring.expirationDate } } : {}),
    points,
    m1m2Spread,
    m1m2SlopePct,
    m1m3Spread,
    m1m3SlopePct,
    classification,
    interpretation: interpretationFor(classification),
    whatItDoesNotMean:
      "La estructura temporal del VIX no predice por sí sola la dirección del mercado y no representa una señal de compra o venta.",
    reliabilityNote:
      "Settlements diarios oficiales de Cboe CFE. La curva muestra hasta los nueve primeros contratos mensuales VX no vencidos y excluye contratos semanales.",
  };
}

// The economic date is already bound to the Cboe HTML heading and download
// link. A second representation can confirm eight listings on ordinary days.
// A dated URL or a filename alone is insufficient: every contract and quote
// must match, and a ninth unexpired serial in either representation is a veto.
async function confirmShortRoster(curve: VixTermStructureData, scheduled: boolean) {
  const date = curve.settlementDate!;
  if (curve.points.length !== VX_DEPTH - 1 || curve.points.some(p => p.value === null) ||
      coldVxPublication(curve).sourceStatus === "automated") return curve;
  try {
    const url = "https://www-api.cboe.com/us/futures/market_statistics/settlement/csv?dt=" + date;
    const response = await fetch(url,{headers:{Accept:"text/csv"}, ...sourceCache(scheduled), signal:AbortSignal.timeout(REQUEST_TIMEOUT_MS)});
    const attachment = response.headers.get("content-disposition") ?? "";
    const filename = attachment.match(/(?:^|;)\s*filename=(?:"([^"]+)"|([^;\s]+))/i);
    if (!response.ok || (filename?.[1] ?? filename?.[2]) !== `FuturesSettlements_${date}.csv`) return curve;
    const bytes = new Uint8Array(await response.arrayBuffer());
    const rows = parseCboeSettlements(new TextDecoder().decode(bytes));
    const first = firstVxMonth(date);
    // Inspect even unpriced monthly rows. A malformed in-horizon identity
    // must not disappear during selection and make a short file look complete.
    const expectedSymbols = new Set(curve.points.map(p=>p.symbol));
    for (const row of rows) {
      if (row.product !== "VX" || !MONTHLY_VX_SYMBOL_PATTERN.test(row.symbol)) continue;
      if (!isVxDate(row.expirationDate)) return curve;
      if (row.expirationDate <= date) continue;
      const slot = vxContractSlot(row.symbol,row.expirationDate,first);
      if (slot !== null && !expectedSymbols.has(row.symbol)) return curve;
      if (row.expirationDate <= curve.points.at(-1)!.expirationDate! && slot === null) return curve;
    }
    const corroborated = buildDataFromContracts(rows,date);
    const contractsSha256 = vxContractsDigest(curve);
    if (vxContractsDigest(corroborated) !== contractsSha256) return curve;
    return {...curve,rosterConfirmation:{settlementDate:date,contractsSha256,csvSha256:createHash("sha256").update(bytes).digest("hex")}};
  } catch {
    return curve;
  }
}

function sourceCache(scheduled: boolean): RequestInit {
  return scheduled ? {cache:"no-store"} : {next:{revalidate:21600}};
}

async function fetchCboeCurve(scheduled = false): Promise<VixTermStructureData> {
  try {
    const response = await fetch(CBOE_SETTLEMENT_SOURCE_URL, {
      headers: {Accept:"text/html", "User-Agent":"LuiguiHerreraDashboard/1.0 (market context dashboard)"},
      ...sourceCache(scheduled), signal:AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const html = await response.text();
    const retrievedAt = new Date().toISOString();
    if (!response.ok) throw new Error(`Cboe publication HTTP ${response.status}`);
    for (const publication of parseCboeDailyPublications(html, retrievedAt)) {
      const selected = selectMonthlyVixContracts(publication.rows, publication.settlementDate);
      if (!selected.some(row => row.price !== null)) continue;
      logVixTermStructure({source:"cboe_settlement",settlementDate:publication.settlementDate,
        retrievedAt,selectedSymbols:selected.map(row=>row.symbol),sourceStatus:"automated"});
      return await confirmShortRoster(buildDataFromContracts(publication.rows, publication.settlementDate, retrievedAt),scheduled);
    }
    return buildFallbackData("pending", "dated_cboe_publication_unavailable");
  } catch (error) {
    logVixTermStructure({source:"cboe_settlement",reason:"request_or_parse_failed",
      message:error instanceof Error?error.message:"Unknown error",sourceStatus:"unavailable"});
    return buildFallbackData("unavailable", "request_or_parse_failed");
  }
}


// Previously displayed on both dashboards, with this exact public observation hash.
// Only the read path uses this close. It is never a producer input or a receipt.
export function retainedPublicVx(): VixTermStructureData | undefined {
  const contracts = [
    ["VX/F7","2027-01-20","19.2039"], ["VX/G7","2027-02-17","20.0461"],
    ["VX/H7","2027-03-17","20.5238"], ["VX/J7","2027-04-21","21.133"],
    ["VX/K7","2027-05-18","21.3491"], ["VX/M7","2027-06-16","21.5469"],
    ["VX/N7","2027-07-21","21.9151"], ["VX/Q7","2027-08-18","22.05"],
    ["VX/U7","2027-09-15","22.275"],
  ].map(([symbol,expirationDate,price])=>({product:"VX",symbol,expirationDate,price:Number(price)}));
  const curve = coldVxPublication(buildDataFromContracts(contracts,"2026-12-21","2026-12-21T21:08:27.483Z"));
  const publicationHash = "d470e453f38100f1d7517fc0f32e22793f99db336e47daede2861beb8de5c4e4";
  if (curve.sourceStatus !== "automated" || createHash("sha256").update(JSON.stringify(curve)).digest("hex") !== publicationHash) return;
  return {...curve,publicationHash,refreshStatus:"retained"};
}

const lastVerified = new Map<string,VixTermStructureData>();

export async function getVixTermStructureData(): Promise<VixTermStructureData> {
  const environment = process.env.VERCEL_ENV;
  if (environment !== "production" && environment !== "preview") return coldVxPublication(await fetchCboeCurve());
  const store = privateVxStore(environment);
  let current;
  try {
    if (environment === "production") {
      const {readPublishedVx} = await import("../read-published-vx");
      current = await readPublishedVx();
    } else {
      current = await readVerifiedVx(store);
    }
  }
  catch (error) { if (!store.unavailable(error)) throw error; }
  const known = lastVerified.get(environment) ?? retainedPublicVx();
  if (known && !lastVerified.has(environment)) lastVerified.set(environment,known);
  const curve = current?.curve;
  if (current && curve && (!known || curve.settlementDate! > known.settlementDate! ||
      curve.settlementDate === known.settlementDate && curve.retrievedAt! >= known.retrievedAt!)) {
    const view = {...curve,publicationHash:current.sha256};
    lastVerified.set(environment,view);
    let verified = false;
    if (environment === "production") {
      const {publishedOperationState} = await import("../public-operation-status");
      verified = await publishedOperationState("cboe-vx",curve.settlementDate!,current.sha256) === "verified";
    }
    return verified && curve.settlementDate! >= latestRiskSession() ? view : {...view,refreshStatus:"retained"};
  }
  return known ? {...known,refreshStatus:"retained"}
    : buildFallbackData("pending","no_verified_scheduled_cboe_publication");
}

export async function runScheduledVx(target: string, store = privateVxStore("production"),
  load = () => fetchCboeCurve(true)): Promise<OperationalOutcome> {
  const stages = {sourceChecked:false,acquired:false,validated:false,persisted:false,published:false,readBack:false};
  let previousDate: string | null = null;
  let sourceUnavailable = false;
  try {
    const previous = await readVerifiedVx(store);
    previousDate = previous?.curve.settlementDate ?? null;
    const curve = await keepVerifiedVx(async () => {
      stages.sourceChecked = true;
      const fresh = await load();
      sourceUnavailable = fresh.sourceStatus === "unavailable";
      stages.acquired = fresh.sourceStatus === "automated";
      return fresh;
    }, {...store, async write(record, etag) {
      await store.write(record,etag);
      stages.persisted = true;
    }});
    const record = await readVerifiedVx(store);
    if (!record) return {status:"VERIFICATION_FAILED",previousDate,stages,error:"READER"};
    const facts = {previousDate, effectiveDate:record.curve.settlementDate, dataHash:record.sha256,
      sourceRevision:vxContractsDigest(record.curve),stages};
    stages.readBack = true;
    if (!stages.acquired) return {...facts,status:"RETAINED",error:sourceUnavailable ? "TRANSPORT" : "INVALID_DATA"};
    if (curve.refreshStatus === "retained" || JSON.stringify(curve) !== JSON.stringify(record.curve)) {
      return {...facts,status:"RETAINED",error:"INVALID_DATA"};
    }
    stages.validated = true;
    if (!stages.persisted && record.sha256 !== previous?.sha256) return {...facts,status:"VERIFICATION_FAILED",error:"CONFLICT"};
    stages.published = stages.persisted;
    if (record.curve.settlementDate! < target) return {...facts,status:"RETAINED",error:"STALE"};
    return {...facts,status:stages.published ? "PUBLISHED" : "UNCHANGED"};
  } catch {
    return {status:"VERIFICATION_FAILED",previousDate,stages,error:"STORAGE"};
  }
}
