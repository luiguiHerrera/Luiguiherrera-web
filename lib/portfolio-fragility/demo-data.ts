import { isIsoDate, type HistoryObservation, type Holding } from "./engine.ts";
import { ASSET_ID, MAX_ASSET_ID, MAX_POSITIONS } from "./holdings-input.ts";

export const MAX_HISTORY_BYTES = 4 * 1024 * 1024;
export const MAX_HISTORY_ROWS = 40_000;
const currencyNames = new Intl.DisplayNames(["en"], { type: "currency", fallback: "none" });
export type HistoryIssueCode = "header" | "row" | "decimal" | "date" | "asset" | "currency" | "basis" | "inception" | "order" | "metadata" | "frequency" | "limit" | "read";
export type HistoryIssue = { code: HistoryIssueCode; row?: number; field?: string };
export class HistoryImportError extends Error {
  readonly issue: HistoryIssue;
  constructor(message: string, issue: HistoryIssue) { super(message); this.issue = issue; }
}

export const DEMO_HOLDINGS: Holding[] = [
  { assetId: "GLD", rawWeight: 10, bucket: "GOLD" },
  { assetId: "QQQ", rawWeight: 35, bucket: "MEGA_GROWTH" },
  { assetId: "SPY", rawWeight: 35, bucket: "BROAD_EQ" },
  { assetId: "TLT", rawWeight: 20, bucket: "GOV_LONG" },
];

const INCEPTION: Record<string, string> = {
  GLD: "2004-11-18", QQQ: "1999-03-10", SPY: "1993-01-22", TLT: "2002-07-22",
};

function weekdays(start: string, end: string) {
  const dates: string[] = [];
  for (let time = Date.parse(start + "T00:00:00Z"); time <= Date.parse(end + "T00:00:00Z"); time += 86_400_000) {
    const date = new Date(time);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) dates.push(date.toISOString().slice(0, 10));
  }
  return dates;
}

function deterministicReturn(asset: string, index: number, date: string) {
  const common = 0.00022 + 0.006 * Math.sin(index * 0.37) + 0.003 * Math.cos(index * 0.11);
  const style = 0.0025 * Math.sin(index * 0.73 + asset.charCodeAt(0));
  let regime = 0;
  if (date >= "2007-10-09" && date <= "2009-03-09") regime = asset === "TLT" || asset === "GLD" ? 0.0004 : -0.0012;
  if (date >= "2020-02-19" && date <= "2020-03-23") regime = asset === "TLT" ? 0.0002 : -0.004;
  if (date >= "2022-01-03" && date <= "2022-12-30") regime = asset === "GLD" ? 0.0001 : asset === "TLT" ? -0.0007 : -0.0003;
  const exposure = asset === "QQQ" ? 1.18 : asset === "SPY" ? 1 : asset === "TLT" ? -0.28 : -0.08;
  return Math.max(-0.08, Math.min(0.08, exposure * common + style + regime));
}

export function buildDemoHistory(): HistoryObservation[] {
  const ranges = [
    ["2007-10-09", "2009-03-09"],
    ["2020-02-19", "2020-03-23"],
    ["2022-01-03", "2022-12-30"],
    ["2025-01-02", "2026-02-20"],
  ] as const;
  const dates = ranges.flatMap(([start, end]) => weekdays(start, end));
  return DEMO_HOLDINGS.flatMap((holding) => {
    let value = 100;
    return dates.map((date, index) => {
      value *= 1 + deterministicReturn(holding.assetId, index, date);
      return {
        assetId: holding.assetId, date, value, currency: "USD", returnBasis: "TOTAL_RETURN" as const,
        source: "Portfolio Fragility Lab bundled demonstration dataset",
        provenance: "pfl-web-demo/0.1.0 deterministic synthetic total-return index",
        inceptionDate: INCEPTION[holding.assetId],
        frequency: "DAILY", calendar: "WEEKDAYS",
      };
    });
  });
}

export { parsePortfolioText } from "./holdings-input.ts";

export function parseHistoryCsv(value: string): HistoryObservation[] {
  if (value.length > MAX_HISTORY_BYTES || new TextEncoder().encode(value).length > MAX_HISTORY_BYTES) throw new HistoryImportError("CSV exceeds the maximum file size.", { code: "limit" });
  const rows = value.replace(/^\uFEFF/, "").trimEnd().split(/\r?\n/);
  const header = rows.shift()?.split(",").map((cell) => cell.trim().toLowerCase()) ?? [];
  const required = ["date", "asset", "value", "currency", "return_basis"];
  const supported = new Set([...required, "source", "provenance", "inception_date", "frequency", "calendar", "closed_dates"]);
  if (required.some((field) => !header.includes(field))) throw new HistoryImportError("CSV requires date, asset, value, currency, return_basis columns.", { code: "header", row: 1 });
  if (new Set(header).size !== header.length) throw new HistoryImportError("CSV header names must be unique.", { code: "header", row: 1 });
  if (header.some((field) => !supported.has(field))) throw new HistoryImportError("CSV contains an unsupported column.", { code: "header", row: 1 });
  if (!rows.length) throw new HistoryImportError("CSV contains no valuation rows.", { code: "row", row: 2 });
  if (rows.length > MAX_HISTORY_ROWS) throw new HistoryImportError("CSV exceeds the maximum row count.", { code: "limit" });
  const output: HistoryObservation[] = [];
  const last = new Map<string, { date: string; signature: string }>();
  const closureLists = new Map<string, readonly string[]>();
  for (const [index, line] of rows.entries()) {
    if (!line.trim()) continue;
    const fail = (code: HistoryIssueCode, field?: string, message = "Invalid CSV " + (field ?? "row") + "."): never => {
      throw new HistoryImportError(message, { code, row: index + 2, field });
    };
    const cells = line.split(",").map((cell) => cell.trim());
    if (cells.length !== header.length) fail("row", undefined, "Every CSV row must contain exactly one value for each header column.");
    const get = (name: string) => cells[header.indexOf(name)] ?? "";
    const date = get("date"), asset = get("asset"), decimal = get("value"), currency = get("currency").toUpperCase();
    const basis = get("return_basis") as HistoryObservation["returnBasis"];
    const inception = get("inception_date") || undefined;
    const frequency = (get("frequency") || undefined) as HistoryObservation["frequency"];
    const calendar = (get("calendar") || undefined) as HistoryObservation["calendar"];
    const closureText = get("closed_dates");
    if (!ASSET_ID.test(asset) || asset.length > MAX_ASSET_ID) fail("asset", "asset");
    if (!isIsoDate(date)) fail("date", "date");
    const level = Number(decimal);
    if (!/^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(decimal) || !Number.isFinite(level) || level <= 0) fail("decimal", "value");
    if (!/^[A-Z]{3}$/.test(currency) || currency === "XXX" || currency === "XTS" || !currencyNames.of(currency)) fail("currency", "currency");
    if (!["TOTAL_RETURN", "PRICE_RETURN_SPLIT_ADJUSTED", "UNADJUSTED_PRICE"].includes(basis)) fail("basis", "return_basis");
    if (inception && (!isIsoDate(inception) || inception > date)) fail("inception", "inception_date");
    if (frequency && !["DAILY", "WEEKLY", "MONTHLY", "IRREGULAR"].includes(frequency)) fail("frequency", "frequency");
    if (calendar && !["WEEKDAYS", "EVERY_DAY"].includes(calendar)) fail("frequency", "calendar");
    if (closureText.length > 4096 || (closureText && (frequency !== "DAILY" || calendar !== "WEEKDAYS"))) fail("frequency", "closed_dates");
    if (!closureLists.has(closureText)) {
      const dates = closureText ? closureText.split("|") : [];
      if (dates.some((day, i) => !isIsoDate(day) || (i > 0 && day <= dates[i - 1]))) fail("frequency", "closed_dates");
      closureLists.set(closureText, dates);
    }
    const assetId = asset.toUpperCase();
    const source = get("source") || "User-supplied local CSV";
    const provenance = get("provenance") || "User-supplied local CSV; processed in browser";
    if (source.length > 300 || provenance.length > 300) fail("limit", source.length > 300 ? "source" : "provenance");
    const signature = JSON.stringify([currency, basis, inception, frequency, calendar, closureText, source, provenance]);
    const previous = last.get(assetId);
    if (previous && date <= previous.date) fail("order", "date");
    if (previous && signature !== previous.signature) fail("metadata", "asset");
    last.set(assetId, { date, signature });
    if (last.size > MAX_POSITIONS) fail("limit", "asset");
    output.push({ assetId, date, value: level, currency, returnBasis: basis, source, provenance, inceptionDate: inception,
      frequency, calendar, closedDates: closureLists.get(closureText) });
  }
  if (!output.length) throw new HistoryImportError("CSV contains no valuation rows.", { code: "row", row: 2 });
  return output;
}
