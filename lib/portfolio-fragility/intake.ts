import { isIsoDate, neumaierSum, normalizeWeights } from "./engine.ts";
import { ASSET_ID, MAX_ASSET_ID, MAX_POSITIONS } from "./holdings-input.ts";

export type EntryMode = "weights" | "broker" | "manual";
export type OperationKind = "buy" | "sell" | "deposit" | "withdraw" | "";
export type PositionInput = { asset: string; quantity: string; price: string; marketValue: string; currency: string; date: string; unsupported?: boolean };
export type OperationInput = { kind: OperationKind; asset: string; date: string; amount: string; price: string;
  quantity: string; currency: string; fee: string; feeCurrency?: string; unsupported?: boolean };
type Issue = "position" | "operation" | "currency" | "date" | "cash" | "valuation" | "incomplete" | "short" | "fx" | "limit";
type Problem = { row?: number; code: Issue };
export const emptyOperation: OperationInput = {kind:"buy",asset:"",date:"",amount:"",price:"",quantity:"",currency:"",fee:""};
export const emptyPosition: PositionInput = {asset:"",date:"",quantity:"",price:"",marketValue:"",currency:""};

export function readBrokerCsv(text: string) {
  if (new TextEncoder().encode(text).length > 4 * 1024 * 1024) throw new Error("size");
  const input = text.replace(/^\uFEFF/, "");
  const first = (input.split(/\r?\n/).find(line => line.trim()) ?? "").replace(/"(?:[^"]|"")*"/g, "");
  const separator = [",",";","\t"].reduce((best, candidate) => first.split(candidate).length > first.split(best).length ? candidate : best);
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false, closed = false;
  function addCell() { row.push(cell.trim()); cell = ""; closed = false; }
  function addRow() {
    addCell();
    if (row.some(Boolean)) rows.push(row);
    if (rows.length > 10_000) throw new Error("size");
    row = [];
  }
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else cell += char;
    } else if (char === separator) addCell();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      addRow();
    } else if (char === '"' && !cell && !closed) quoted = true;
    else {
      if (char === '"' || (closed && char.trim())) throw new Error("csv");
      cell += char;
    }
  }
  if (quoted) throw new Error("csv");
  if (row.length || cell || closed) addRow();
  if (rows.length < 2) throw new Error("csv");
  return rows;
}
const aliases = {
  asset:["symbol","ticker","asset","activo","instrument"],
  quantity:["quantity","qty","position","shares","cantidad"],
  valuation:["close price","mark price","market price","markprice","precio de mercado"],
  value:["position value","market value","value","positionvalue","marketvalue","valor de mercado"],
  currency:["currency","currency primary","currencyprimary","moneda"],
  date:["report date","reportdate","as of date","as of","date/time","trade date","tradedate","settle date","date","fecha"],
  kind:["buy/sell","buysell","side","action","type","operation","operación"],
  amount:["proceeds","trade money","trademoney","gross amount","amount","monto","importe"],
  tradePrice:["t. price","trade price","tradeprice","unit price","price","precio"],
  fee:["comm/fee","comm/tax","commission","ibcommission","total commission","fee","comisión"],
  feeCurrency:["ibcommissioncurrency","commission currency","fee currency"],
  category:["asset category","assetcategory","asset class","assetclass"],
  multiplier:["mult","multiplier"],
} as const;
export type Mapping = Partial<Record<keyof typeof aliases, number>>;
const normalized = (value: string) => value.toLowerCase().trim().replace(/[_-]+/g," ").replace(/\s+/g," ");
export function suggestMapping(headers: readonly string[]): Mapping {
  const names = headers.map(normalized);
  return Object.fromEntries(Object.entries(aliases).flatMap(([key, candidates]) => {
    for (const candidate of candidates) {
      const index = names.indexOf(candidate);
      if (index >= 0) return [[key,index]];
    }
    return [];
  }));
}

export function recordedDate(value: string): string {
  const clean = value.trim();
  const iso = /^(\d{4}-\d{2}-\d{2})(?:[ T,;].*)?$/.exec(clean)?.[1];
  const compact = /^(\d{4})(\d{2})(\d{2})(?:[ T,;].*)?$/.exec(clean);
  const date = iso ?? (compact ? compact.slice(1).join("-") : "");
  if (isIsoDate(date)) return date;
  const human = /^([A-Za-z]{3,9}) (\d{1,2}), (\d{4})$/.exec(clean);
  if (human) {
    const months = ["january","february","march","april","may","june","july","august","september","october","november","december"];
    const month = months.findIndex(value => value === human[1].toLowerCase() || value.slice(0,3) === human[1].toLowerCase()) + 1;
    const candidate = human[3] + "-" + String(month).padStart(2,"0") + "-" + human[2].padStart(2,"0");
    if (month && isIsoDate(candidate)) return candidate;
  }
  return "";
}

function operationKind(value: string): OperationKind {
  switch (normalized(value)) {
    case "buy": case "b": case "bot": case "compra": return "buy";
    case "sell": case "s": case "sld": case "venta": return "sell";
    case "deposit": case "contribution": case "aportación": case "aporte": return "deposit";
    case "withdrawal": case "withdraw": case "retirada": return "withdraw";
    default: return "";
  }
}
const currencyNames = new Intl.DisplayNames(["en"], {type:"currency", fallback:"none"});
const symbol = (value: string) => value.trim().toUpperCase();
const validAsset = (value: string) => value.length <= MAX_ASSET_ID && ASSET_ID.test(value);
export function validCurrency(code: string) {
  return /^[A-Z]{3}$/.test(code) && !["XXX","XTS"].includes(code) && !!currencyNames.of(code);
}
function number(text: string) {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text.trim())) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}
function importedNumber(text: string, convention: "dot" | "comma", broker: boolean, absolute = false) {
  if (!text) return "";
  const cleaned = broker && convention === "dot" && /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text)
    ? text.replaceAll(",","") : convention === "comma" ? text.replace(",",".") : text;
  const value = number(cleaned);
  return value === null ? text : String(absolute ? Math.abs(value) : value);
}

export function assignGenericCsv(rows: readonly string[][], mapping: Mapping, mode: "positions" | "operations", convention: "dot" | "comma", broker = false) {
  const positions: PositionInput[] = [], operations: OperationInput[] = [];
  for (const row of rows) {
    const get = (key: keyof Mapping) => row[mapping[key] ?? -1] ?? "";
    const num = (key: keyof Mapping, absolute = false) => importedNumber(get(key),convention,broker,absolute);
    const date = recordedDate(get("date")) || get("date");
    const base = {asset:symbol(get("asset")),currency:symbol(get("currency")),date,quantity:num("quantity"),
      unsupported: (!!get("category") && !["stock","stocks","stk","equity","etf","etfs","cash"].includes(normalized(get("category")))) ||
        (!!get("multiplier") && number(num("multiplier")) !== 1)};
    if (mode === "positions") positions.push({...base,price:num("valuation"),marketValue:num("value")});
    else {
      const signed = broker && !get("kind") ? number(base.quantity) : null;
      operations.push({...base,kind:operationKind(get("kind")) || (signed ? signed > 0 ? "buy" : "sell" : ""),
        quantity:broker ? num("quantity",true) : base.quantity,price:num("tradePrice"),
        amount:num("amount",broker),fee:num("fee",broker),feeCurrency:symbol(get("feeCurrency"))});
    }
  }
  return {positions,operations};
}

export function interpretBrokerCsv(rows: string[][]) {
  const sections = new Map<string,{header:string[];rows:string[][]}>();
  const known = new Set(["Statement","Account Information","Open Positions","Trades","Deposits & Withdrawals","Cash Report"]);
  for (const [section,type,...columns] of rows) {
    if (!known.has(section)) continue;
    if (type === "Header") {
      if (sections.has(section)) throw new Error("broker-sections");
      sections.set(section,{header:columns,rows:[]});
    } else if (type === "Data") sections.get(section)?.rows.push(columns);
  }
  if (!sections.size) {
    const map = suggestMapping(rows[0]);
    const broker = rows[0].some(header => ["IBCommission","TradePrice","CurrencyPrimary","PositionValue"].includes(header));
    return {kind:"generic" as const,headers:rows[0],records:rows.slice(1),map,broker,
      suggested:map.value === undefined && (map.kind !== undefined || map.tradePrice !== undefined) ? "operations" as const : "positions" as const};
  }
  const unsupportedEvents = new Set(["Dividends","Payment In Lieu Of Dividends","Withholding Tax","Interest","Broker Interest Paid and Received","Corporate Actions","Transfers","Incoming/Outgoing Trade Transfers","Other Fees","Other Income","Forex Balances","Transaction Fees","Cash Transactions","Deposits/Withdrawals of Securities","Grant Activity"]);
  const ledgerIncomplete = rows.some(([section,type]) => type === "Data" && unsupportedEvents.has(section));
  const info = sections.get("Account Information")?.rows ?? [];
  if (info.filter(row => row[0] === "Account").length > 1) throw new Error("multiple-accounts");
  const baseRows = info.filter(row => row[0] === "Base Currency");
  const baseCurrency = baseRows.length === 1 && validCurrency(baseRows[0][1] ?? "") ? baseRows[0][1] : "";
  const period = sections.get("Statement")?.rows.find(row => row[0] === "Period")?.[1] ?? "";
  const asOf = recordedDate(period.split(" - ").at(-1) ?? "");
  const positions: PositionInput[] = [], operations: OperationInput[] = [];
  for (const [section,mode,kind] of [["Open Positions","positions","Summary"],["Trades","operations","Order"]] as const) {
    const data = sections.get(section);
    if (!data) continue;
    const marker = data.header.indexOf("DataDiscriminator");
    const accepted = marker >= 0 && mode === "operations" && !data.rows.some(row => row[marker] === kind) ? "Trade" : kind;
    const mapped = assignGenericCsv(data.rows.filter(row => marker < 0 || row[marker] === accepted),suggestMapping(data.header),mode,"dot",true);
    positions.push(...mapped.positions); operations.push(...mapped.operations);
  }
  const flows = sections.get("Deposits & Withdrawals");
  if (flows) {
    const map = suggestMapping(flows.header);
    for (const row of flows.rows) {
      const amount = number(importedNumber(row[map.amount ?? -1] ?? "","dot",true));
      if (amount === 0) continue;
      operations.push({...emptyOperation,kind:amount === null ? "" : amount > 0 ? "deposit" : "withdraw",
        date:recordedDate(row[map.date ?? -1] ?? ""),currency:symbol(row[map.currency ?? -1] ?? ""),
        amount:amount === null ? "" : String(Math.abs(amount)),fee:"0"});
    }
  }
  const cash = sections.get("Cash Report");
  let cashDeclared = false;
  if (cash) {
    const currencyIndex = cash.header.indexOf("Currency"), total = cash.header.indexOf("Total");
    for (const row of cash.rows) {
      const currency = symbol(row[currencyIndex] ?? "");
      if (row[0] !== "Ending Cash" || !validCurrency(currency)) continue;
      const amount = number(importedNumber(row[total] ?? "","dot",true));
      if (amount === null) continue;
      cashDeclared = true;
      positions.push({...emptyPosition,asset:"CASH." + currency,currency,date:asOf,quantity:String(amount),price:"1",marketValue:String(amount)});
    }
  }
  if (!positions.length && !operations.length) throw new Error("broker-sections");
  return {kind:"ibkr" as const,positions:positions.map(row => row.date ? row : {...row,date:asOf}),operations,asOf,cashDeclared,baseCurrency,ledgerIncomplete};
}

export function reconstructLedger(rows: readonly OperationInput[], completeFromZero: boolean, asOf: string) {
  const errors: Problem[] = [];
  const held = new Map<string,{asset:string;currency:string;quantity:number}>();
  const cash = new Map<string,number>();
  if (!completeFromZero) errors.push({code:"incomplete"});
  if (!isIsoDate(asOf)) errors.push({code:"date"});
  const dated = rows.map((row,i) => ({row,i,date:recordedDate(row.date)})).sort((a,b) => a.date.localeCompare(b.date));
  for (const {row,i,date} of dated) {
    const add = (code: Issue) => errors.push({row:i + 1,code});
    const currency = symbol(row.currency), asset = symbol(row.asset);
    if (!date || date > asOf) { add("date"); continue; }
    if (!validCurrency(currency) || (row.feeCurrency && row.feeCurrency !== currency)) { add("currency"); continue; }
    const amount = number(row.amount), balance = cash.get(currency) ?? 0;
    if (row.kind === "deposit" || row.kind === "withdraw") {
      if (amount === null || amount <= 0 || (row.fee.trim() && number(row.fee) !== 0)) { add("cash"); continue; }
      cash.set(currency,balance + (row.kind === "deposit" ? amount : -amount));
      continue;
    }
    if (!validAsset(asset) || row.unsupported || !["buy","sell"].includes(row.kind)) { add("operation"); continue; }
    const price = number(row.price), quantity = number(row.quantity), fee = number(row.fee);
    const units = quantity ?? (price && amount ? amount / price : null);
    const gross = amount ?? (price && units ? price * units : null);
    if ((row.quantity.trim() && quantity === null) || (row.price.trim() && (price === null || price <= 0)) ||
      (row.amount.trim() && amount === null) || units === null || units <= 0 || !Number.isFinite(units) ||
      gross === null || gross <= 0 || !Number.isFinite(gross) || fee === null || fee < 0 ||
      (price !== null && Math.abs(gross - units * price) > Math.max(.01,Math.abs(gross) * 1e-10))) { add("operation"); continue; }
    const key = asset + ":" + currency;
    const next = (held.get(key)?.quantity ?? 0) + (row.kind === "buy" ? units : -units);
    if (next < -1e-12 || !Number.isFinite(next)) { add("short"); continue; }
    held.set(key,{asset,currency,quantity:Math.max(0,next)});
    cash.set(currency,balance + (row.kind === "buy" ? -gross : gross) - fee);
  }
  if (Array.from(cash.values()).some(value => value < -1e-9 || !Number.isFinite(value))) errors.push({code:"cash"});
  return {errors,hold:[...held.values()].filter(row => row.quantity > 0),cash};
}

export function valueCurrentPositions(rows: readonly PositionInput[], asOf: string, reportCurrency: string, fx: Readonly<Record<string,string>>, cashDeclared: boolean) {
  const errors: Problem[] = [];
  const positions: {asset:string;currency:string;quantity:number|null;price:number|null;marketValue:number}[] = [];
  if (!cashDeclared) errors.push({code:"cash"});
  if (!isIsoDate(asOf)) errors.push({code:"date"});
  const currencies = [...new Set(rows.map(row => symbol(row.currency)).filter(validCurrency))];
  const reporting = reportCurrency ? symbol(reportCurrency) : currencies.length === 1 ? currencies[0] : "";
  if (!validCurrency(reporting)) errors.push({code:"currency"});
  if (rows.length > MAX_POSITIONS) errors.push({code:"limit"});
  const seen = new Set<string>();
  for (const [index,row] of rows.entries()) {
    const asset = symbol(row.asset), currency = symbol(row.currency), line = index + 1;
    const q = number(row.quantity), price = number(row.price), value = number(row.marketValue);
    if (!validAsset(asset) || row.unsupported || seen.has(asset) ||
      (row.quantity.trim() && (q === null || q < 0)) || (row.price.trim() && (price === null || price <= 0)) ||
      (row.marketValue.trim() && (value === null || value < 0))) { errors.push({row:line,code:"position"}); continue; }
    seen.add(asset);
    if (!validCurrency(currency)) { errors.push({row:line,code:"currency"}); continue; }
    if (row.date.trim() && recordedDate(row.date) !== asOf) { errors.push({row:line,code:"date"}); continue; }
    const derived = q !== null && price !== null ? q * price : null;
    const marketValue = value ?? derived;
    if (marketValue === null || !Number.isFinite(marketValue) ||
      (value !== null && derived !== null && Math.abs(value - derived) > Math.max(.01,Math.abs(value) * .0001))) {
      errors.push({row:line,code:"valuation"}); continue;
    }
    if (marketValue > 0) positions.push({asset,currency,quantity:q,price,marketValue});
  }
  const weights = positions.map(row => {
    const rate = row.currency === reporting ? 1 : number(fx[row.currency] ?? "");
    if (rate === null || rate <= 0) errors.push({code:"fx"});
    return {assetId:row.asset,rawWeight:row.marketValue * (rate ?? 0)};
  });
  const total = neumaierSum(weights.map(row => row.rawWeight));
  const normalized = normalizeWeights(weights);
  if (normalized.status !== "OK" || !Number.isFinite(total) || normalized.normalized_weights.some(weight => weight <= 0)) errors.push({code:"valuation"});
  return {errors,positions,currencies,reporting,total,weights,normalized};
}
