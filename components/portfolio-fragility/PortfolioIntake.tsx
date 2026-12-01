"use client";

import { useMemo, useRef, useState } from "react";
import { assignGenericCsv, emptyOperation, emptyPosition, interpretBrokerCsv, readBrokerCsv, recordedDate,
  reconstructLedger, valueCurrentPositions, type EntryMode, type Mapping, type OperationInput, type PositionInput } from "@/lib/portfolio-fragility/intake";
import type { PortfolioPreview } from "@/lib/portfolio-fragility/holdings-input";
import type { Locale } from "@/lib/portfolio-fragility/format";

import { brokerPerformance, ledgerPerformance, type AccountEvidence } from "@/lib/portfolio-fragility/account-performance";

export type IntakeSource = { origin: "IBKR" | "GENERIC_CSV" | "MANUAL_LEDGER"; date: string; reporting_currency: string; fx: Record<string,string>; synthetic?: boolean };
const labels = {
  es: {
    origin: "Origen del portafolio", broker: "Importar desde mi bróker", manual: "Registrar mis operaciones", weights: "Portafolio hipotético",
    file: "CSV del bróker", local: "Abre un CSV de actividad de IBKR o asigna las columnas de un CSV genérico. El archivo se lee en esta pestaña.",
    synthetic: "El extracto contiene datos sintéticos",
    readError: "Formato de CSV incompatible o archivo demasiado grande.", position: "Posiciones", operation: "Operaciones",
    decimal: "Decimal del CSV", select: "Sin asignar", assign: "Interpretar columnas", imported: "Filas recuperadas",
    mapping: "Asignación de columnas", add: "Añadir fila", addCash: "Añadir efectivo", remove: "Eliminar fila",
    asOf: "Fecha de valoración", report: "Moneda de informe", previous: "Anterior", next: "Siguiente",
    asset: "Activo", date: "Fecha", kind: "Operación", quantity: "Cantidad", tradePrice: "Precio unitario", amount: "Monto bruto",
    currency: "Moneda", fee: "Comisiones", valuation: "Precio de mercado", value: "Valor de mercado",
    buy: "Compra", sell: "Venta", deposit: "Aportación", withdraw: "Retirada", empty: "Seleccionar",
    initial: "El registro comienza con posiciones y efectivo en cero. Incluye todos los movimientos desde entonces. La cuenta solo tuvo las operaciones registradas y sus comisiones.",
    cashConfirmed: "Las filas incluyen todo el efectivo o confirmo que el saldo es cero.",
    fromPositions: "Usar posiciones del extracto", fromOps: "Reconstruir desde operaciones",
    review: "Revisar composición calculada", quotes: "Valoraciones al cierre indicado",
    quotesHelp: "Indica el precio actual o el valor de mercado. El precio de compra se conserva en las operaciones.",
    unavailable: "Un registro completo desde cero permite calcular el resultado de la cuenta. Las aportaciones y retiradas posteriores necesitan su valoración para calcular la rentabilidad ponderada por tiempo (TWR).",
    fx: "Tipo de cambio a la fecha de valoración", feeCurrency: "Moneda de comisión", category: "Clase de activo", multiplier: "Multiplicador",
    errors: {
      position: "Revisa el identificador, duplicados y la conciliación de la posición. El modo inicial admite acciones, ETF y efectivo sin posiciones cortas ni multiplicadores.",
      operation: "Revisa el lado, el monto bruto, el precio, la cantidad y la comisión. Escribe 0 si confirmas que la comisión fue cero.",
      currency: "Falta una moneda válida o la comisión está en otra moneda.",
      date: "Falta una fecha válida o hay una fecha posterior o distinta al corte que corresponde.",
      cash: "Declara el saldo de efectivo o completa los movimientos. Un saldo deudor no es compatible.",
      valuation: "Falta una valoración de mercado válida o el monto declarado no concilia.",
      incomplete: "Confirma el origen del registro o usa una fotografía de posiciones ya valoradas.",
      short: "La venta supera las posiciones registradas. Revisa los movimientos o aporta la fotografía inicial.",
      fx: "Falta un tipo de cambio positivo para una moneda distinta a la de informe.",
      limit: "El laboratorio admite hasta 40 posiciones.",
    },
  },
  en: {
    origin: "Portfolio source", broker: "Import from my broker", manual: "Enter my transactions", weights: "Hypothetical portfolio",
    file: "Broker CSV", local: "Open an IBKR Activity Statement CSV or map a generic CSV. This tab reads the file locally.",
    synthetic: "The statement contains synthetic data",
    readError: "Unsupported CSV format or file too large.", position: "Positions", operation: "Transactions",
    decimal: "CSV decimal mark", select: "Unmapped", assign: "Read mapped columns", imported: "Rows recovered",
    mapping: "Column mapping", add: "Add row", addCash: "Add cash", remove: "Remove row",
    asOf: "Valuation date", report: "Reporting currency", previous: "Previous", next: "Next",
    asset: "Asset", date: "Date", kind: "Type", quantity: "Quantity", tradePrice: "Unit price", amount: "Gross amount",
    currency: "Currency", fee: "Fees", valuation: "Market price", value: "Market value",
    buy: "Buy", sell: "Sell", deposit: "Contribution", withdraw: "Withdrawal", empty: "Select",
    initial: "Starting holdings and cash were zero. This ledger includes every transaction since then. The account had only the recorded transactions and their fees.",
    cashConfirmed: "The rows include all cash or I confirm the cash balance is zero.",
    fromPositions: "Use statement positions", fromOps: "Rebuild from transactions",
    review: "Review calculated composition", quotes: "Valuations at the selected close",
    quotesHelp: "Enter the current price or market value. Purchase prices remain in the transaction ledger.",
    unavailable: "A complete ledger from inception supports account gain or loss. Later contributions and withdrawals need a valuation to calculate time-weighted return (TWR).",
    fx: "FX rate on the valuation date", feeCurrency: "Fee currency", category: "Asset class", multiplier: "Multiplier",
    errors: {
      position: "Check the identifier, duplicates and position reconciliation. The initial mode supports equities, ETFs and cash without shorts or multipliers.",
      operation: "Check side, gross amount, price, quantity and fee. Enter 0 if you confirm there was no fee.",
      currency: "A valid currency is required. Fees must be in the transaction currency.",
      date: "A valid date is required, consistent with the relevant valuation cut.",
      cash: "Declare the cash balance or complete the ledger. Debit cash balances are unsupported.",
      valuation: "A valid market valuation is missing or the reported amount does not reconcile.",
      incomplete: "Confirm the start of the ledger or use an existing position snapshot.",
      short: "The sale exceeds recorded holdings. Check the ledger or supply a position snapshot.",
      fx: "Enter a positive FX rate for any other currency.",
      limit: "The laboratory supports at most 40 holdings.",
    },
  },
} as const;
export const entryLabels = labels;
const field = "min-h-11 w-full min-w-0 rounded border border-line bg-white px-2 py-1 text-base text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-petrol";
const button = "min-h-11 rounded border border-petrol px-3 py-1 text-sm font-semibold text-petrol focus-visible:outline focus-visible:outline-2 focus-visible:outline-petrol disabled:opacity-50";
const overview = "rounded-md border border-line bg-white/70 p-3";
const tradeColumns = [["asset","asset"],["date","date"],["amount","amount"],["price","tradePrice"],["quantity","quantity"],["currency","currency"],["fee","fee"]] as const;
const positionColumns = [["asset","asset"],["quantity","quantity"],["price","valuation"],["marketValue","value"],["currency","currency"],["date","date"]] as const;
const kinds = ["buy","sell","deposit","withdraw"] as const;
type Generic = Extract<ReturnType<typeof interpretBrokerCsv>, {kind:"generic"}>;

export function PortfolioIntake({ locale, mode, onReview, onDirty, onEdit }: {
  locale: Locale; mode: Exclude<EntryMode, "weights">;
  onReview: (value: PortfolioPreview, source: IntakeSource, performance: AccountEvidence | null) => void;
  onDirty: () => void;
  onEdit: () => void;
}) {
  const t = labels[locale];
  const [imported, setImported] = useState<"IBKR" | "GENERIC_CSV">("GENERIC_CSV");
  const [positions, setPositions] = useState<PositionInput[]>([]);
  const [trades, setTrades] = useState<OperationInput[]>([]);
  const [manual, setManual] = useState<OperationInput[]>([{...emptyOperation}]);
  const [basis, setBasis] = useState<"positions" | "operations">("positions");
  const [generic, setGeneric] = useState<Generic | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [mappingMode, setMappingMode] = useState<"positions" | "operations">("positions");
  const [decimal, setDecimal] = useState<"dot" | "comma">("dot");
  const [file, setFile] = useState("");
  const [synthetic, setSynthetic] = useState(false);
  const [ledgerIncomplete,setLedgerIncomplete] = useState(false);
  const [reported, setReported] = useState<AccountEvidence | null>(null);
  const [readError, setReadError] = useState(false);
  const [asOf, setAsOf] = useState("");
  const [report, setReport] = useState("");
  const [fx, setFx] = useState<Record<string,string>>({});
  const [cashConfirmed, setCashConfirmed] = useState(false);
  const [complete, setComplete] = useState(false);
  const [quotes, setQuotes] = useState<Record<string,{price:string;marketValue:string}>>({});
  const [submitted, setSubmitted] = useState(false);
  const [offset, setOffset] = useState(0);
  const token = useRef(0);
  const ledger = mode === "manual" ? manual : trades;
  const useLedger = mode === "manual" || basis === "operations";
  const ledgerResult = useMemo(() => useLedger ? reconstructLedger(ledger, complete && !ledgerIncomplete, asOf) : null, [ledger, complete, ledgerIncomplete, asOf, useLedger]);
  const statedMarks = useMemo(() => new Map(mode === "broker"
    ? positions.filter(row => !row.unsupported && row.date === asOf && row.price).map(row => [row.asset + ":" + row.currency, row.price])
    : []), [positions, asOf, mode]);
  const valuedRows = ledgerResult ? [
    ...ledgerResult.hold.map(row => {
      const id = row.asset + ":" + row.currency;
      const quote = quotes[id];
      return {...row,date:"",quantity:String(row.quantity),price:quote?.price ?? statedMarks.get(id) ?? "",marketValue:quote?.marketValue ?? ""};
    }),
    ...Array.from(ledgerResult.cash).filter(([,value]) => value > 0).map(([currency,value]) => ({
      ...emptyPosition,asset:"CASH." + currency,currency,quantity:String(value),price:"1",marketValue:String(value),
    })),
  ] : positions;
  const current = valueCurrentPositions(valuedRows,asOf,report,fx,useLedger ? !!ledgerResult && !ledgerResult.errors.length : cashConfirmed);
  const errors = [...(ledgerResult?.errors ?? []), ...current.errors];
  function edit() { onDirty(); onEdit(); }
  function editPositions() { edit(); setReported(null); }
  function adopt(nextPositions: PositionInput[], nextTrades: OperationInput[], snapshotDate = "", cash = false) {
    setPositions(nextPositions);setTrades(nextTrades);setBasis(nextPositions.length ? "positions" : "operations");
    const dates = [...new Set(nextPositions.filter(row => row.date).map(row => recordedDate(row.date)))];
    setAsOf(snapshotDate || (dates.length === 1 ? dates[0] : ""));
    setCashConfirmed(cash || nextPositions.some(row => row.asset.startsWith("CASH.")));
    setComplete(false);setReport("");setFx({});setQuotes({});setOffset(0);setSubmitted(false);
  }
  async function load(next?: File) {
    if (!next) return;
    const request = ++token.current;
    edit();setReadError(false);setReported(null);setLedgerIncomplete(false);setFile("");setGeneric(null);adopt([],[]);
    try {
      if (next.size > 4 * 1024 * 1024) throw new Error("size");
      const contents = readBrokerCsv(await next.text());
      const result = interpretBrokerCsv(contents);
      if (request !== token.current) return;
      setFile(next.name);
      const declaredTitle=contents.find(r=>r[0]==="Statement" && r[1]==="Data" && r[2]==="Title")?.[3] ?? "";
      setSynthetic(/(?:^|[-_.\s])(?:synthetic|sint[eé]tico)(?:[-_.\s]|$)/i.test(next.name + " " + declaredTitle));
      if (result.kind === "ibkr") { setGeneric(null);setImported("IBKR");adopt(result.positions,result.operations,result.asOf,result.cashDeclared);setReport(result.baseCurrency);setLedgerIncomplete(result.ledgerIncomplete);setReported(brokerPerformance(contents)); }
      else { setGeneric(result);setImported(result.broker ? "IBKR" : "GENERIC_CSV");setMapping(result.map);setMappingMode(result.suggested);adopt([],[]); }
    } catch {
      if (request === token.current) setReadError(true);
    }
  }
  function editOp(index: number, patch: Partial<OperationInput>) {
    edit();
    (mode === "manual" ? setManual : setTrades)(rows => rows.map((row,i) => i === index ? {...row,...patch} : row));
  }
  function changePos(index: number, patch: Partial<PositionInput>) {
    editPositions();
    setPositions(rows => rows.map((row,i) => i === index ? {...row,...patch} : row));
  }
  function review() {
    setSubmitted(true);
    if (errors.length || current.normalized.status !== "OK") return;
    const { asset_ids, normalized_weights } = current.normalized;
    const normalized = new Map(asset_ids.map((id,i) => [id,normalized_weights[i]]));
    const draft = {text:"",numberFormat:"dot" as const,unit:"relative" as const};
    onReview({draft,holdings:current.weights,rows:current.weights.map(row => ({
      assetId:row.assetId,originalId:row.assetId,input:String(row.rawWeight),interpreted:row.rawWeight,normalized:normalized.get(row.assetId)!,
    })),enteredTotal:current.total,engineNormalization:current.normalized.normalization_applied,
    rescaled:current.normalized.normalization_applied,normalizedTotal:1}, {
      origin:mode === "manual" ? "MANUAL_LEDGER" : imported,date:asOf,reporting_currency:current.reporting,fx,synthetic:mode === "broker" && synthetic,
    }, useLedger && complete ? ledgerPerformance(ledger,current.reporting,asOf,current.total)
      : reported?.end === asOf && reported.currency === current.reporting ? reported : null);
  }
  const rows = useLedger ? ledger : trades;
  const mappingFields = mappingMode === "positions" ? ["asset","quantity","valuation","value","currency","date","category","multiplier"] as const
    : ["asset","kind","date","amount","tradePrice","quantity","currency","fee","feeCurrency","category","multiplier"] as const;
  return <div className="space-y-4" data-pfl-intake={mode}>
    {mode === "broker" && <div className={overview + " space-y-2"}>
      <label className="block font-semibold" htmlFor="pfl-broker-file">{t.file}</label>
      <input id="pfl-broker-file" type="file" accept=".csv,text/csv" className={field} onChange={event => { void load(event.target.files?.[0]); event.target.value=""; }} />
      <p className="text-sm">{t.local}</p>
      <a href="/pfl/IBKR-SYNTHETIC.csv" download className="inline-flex min-h-11 items-center text-sm font-semibold text-petrol underline">{locale === "es" ? "Descargar extracto de ejemplo (sintético)" : "Download sample statement (synthetic)"}</a>
      {readError && <p role="alert" className="text-sm text-red-800">{t.readError}</p>}
      {file && <>
        <p role="status" className="break-words text-sm">{file} · {t.imported} {positions.length} / {trades.length}</p>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={synthetic} onChange={event => {edit();setSynthetic(event.target.checked);}} />{t.synthetic}</label>
      </>}
      {generic && <details open className="space-y-2">
        <summary className="min-h-11 cursor-pointer py-2">{t.mapping}</summary>
        <div className="grid gap-2 sm:grid-cols-2">
          <label>{t.kind}<select className={field} value={mappingMode} onChange={event => {edit();setMappingMode(event.target.value as typeof mappingMode);}}>
            <option value="positions">{t.position}</option><option value="operations">{t.operation}</option>
          </select></label>
          <label>{t.decimal}<select className={field} value={decimal} onChange={event => {edit();setDecimal(event.target.value as typeof decimal);}}>
            <option value="dot">.</option><option value="comma">,</option>
          </select></label>
          {mappingFields.map(key => <label key={key}>{t[key]}<select className={field} value={mapping[key] ?? ""} onChange={event => {
            edit();setMapping(current => ({...current,[key]:event.target.value ? Number(event.target.value) : undefined}));
          }}><option value="">{t.select}</option>{generic.headers.map((name,i) => <option key={i} value={i}>{name || i + 1}</option>)}</select></label>)}
        </div>
        <button type="button" className={button} onClick={() => {
          edit();const result = assignGenericCsv(generic.records,mapping,mappingMode,decimal,generic.broker);
          adopt(result.positions,result.operations);
        }}>{t.assign}</button>
      </details>}
      {ledgerIncomplete && <p className="text-sm">{locale === "es" ? "El extracto incluye movimientos adicionales. Utiliza sus posiciones valoradas para la composición." : "This statement contains additional movements. Use its marked positions for the composition."}</p>}
      {positions.length > 0 && trades.length > 0 && <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={basis==="positions"} className={button} onClick={() => {edit();setBasis("positions");}}>{t.fromPositions}</button>
        <button type="button" aria-pressed={basis==="operations"} disabled={ledgerIncomplete} className={button} onClick={() => {edit();setBasis("operations");}}>{t.fromOps}</button>
      </div>}
    </div>}
    {(mode === "manual" || rows.length > 0) && <details open className={overview}>
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">{t.operation} · {rows.length}</summary>
      <div role="region" aria-label={t.operation} tabIndex={0} className="overflow-auto">
        <table className="w-full min-w-[51rem] text-sm">
          <thead><tr><th scope="col">{t.kind}</th>{tradeColumns.map(([key,label]) => <th key={key} scope="col">{t[label]}</th>)}<th scope="col">{t.remove}</th></tr></thead>
          <tbody>{rows.slice(offset,offset+25).map((row,index) => {
            const i=offset+index;
            return <tr key={i}>
              <td><select aria-label={t.kind + " " + (i+1)} className={field} value={row.kind} onChange={event => editOp(i,{kind:event.target.value as OperationInput["kind"]})}>
                <option value="">{t.empty}</option>{kinds.map(kind => <option key={kind} value={kind}>{t[kind]}</option>)}
              </select></td>
              {tradeColumns.map(([key,label]) => <td key={key}><input aria-label={t[label] + " " + (i+1)} className={field} value={row[key]}
                disabled={["deposit","withdraw"].includes(row.kind) && ["asset","price","quantity","fee"].includes(key)}
                onChange={event => editOp(i,{[key]:event.target.value})} /></td>)}
              <td><button type="button" className={button} aria-label={t.remove + " " + (i+1)} onClick={() => {
                edit();(mode==="manual" ? setManual:setTrades)(items=>items.filter((_,j)=>j!==i));setOffset(Math.min(offset,Math.max(0,25*Math.floor((rows.length-2)/25))));
              }}>×</button></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => {edit();(mode==="manual" ? setManual:setTrades)(items=>[...items,{...emptyOperation}]);setOffset(25*Math.floor(rows.length/25));}}>{t.add}</button>
        {rows.length > 25 && <>
          <button type="button" disabled={!offset} className={button} onClick={() => setOffset(offset-25)}>{t.previous}</button>
          <button type="button" disabled={offset+25>=rows.length} className={button} onClick={() => setOffset(offset+25)}>{t.next}</button>
        </>}
      </div>
    </details>}
    {(mode === "manual" || positions.length > 0 || trades.length > 0) && <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>{t.asOf}<input type="date" className={field} value={asOf} onChange={event => {
          editPositions();setAsOf(event.target.value);setFx({});setQuotes({});
          if (asOf) setPositions(rows=>rows.map(row=>row.date ? row : {...row,date:asOf}));
        }} /></label>
        <label>{t.report}<input className={field} value={report || (current.currencies.length === 1 ? current.currencies[0] : "")} maxLength={3}
          onChange={event => {editPositions();setReport(event.target.value.toUpperCase());setFx({});}} /></label>
        {current.currencies.filter(currency => currency !== current.reporting).map(currency => <label key={currency}>{t.fx} · {currency} → {current.reporting || "—"}
          <input className={field} inputMode="decimal" value={fx[currency] ?? ""} onChange={event => {editPositions();setFx(current => ({...current,[currency]:event.target.value}));}} />
        </label>)}
      </div>
      {useLedger && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={complete} onChange={event => {edit();setComplete(event.target.checked);}} />{t.initial}</label>}
      {!!valuedRows.length && <div className={overview}>
        <h3 className="font-semibold">{t.quotes}</h3><p className="text-sm">{t.quotesHelp}</p>
        <div role="region" aria-label={t.quotes} tabIndex={0} className="overflow-auto">
          <table className="w-full min-w-[39rem] text-sm">
            <thead><tr>{positionColumns.map(([key,label]) => <th key={key} scope="col">{t[label]}</th>)}</tr></thead>
            <tbody>{valuedRows.slice(0,40).map((row,i) => <tr key={i}>{positionColumns.map(([key,label]) => {
              const editable = !useLedger || (["price","marketValue"].includes(key) && !row.asset.startsWith("CASH."));
              return <td key={key}>{editable ? <input aria-label={t[label] + " " + (i+1)} className={field} value={row[key] || (key==="date" ? asOf : "")}
                onChange={event => {
                  if (!useLedger) changePos(i,{[key]:event.target.value});
                  else {edit();const id=row.asset + ":" + row.currency;setQuotes(current=>({...current,[id]:{...(current[id] ?? {price:"",marketValue:""}),[key]:event.target.value}}));}
                }} /> : row[key] || asOf}</td>;
            })}</tr>)}</tbody>
          </table>
        </div>
      </div>}
      {!useLedger && <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={cashConfirmed} onChange={event => {edit();setCashConfirmed(event.target.checked);}} />{t.cashConfirmed}</label>
        <button type="button" className={button} onClick={() => {
          editPositions();setCashConfirmed(false);setPositions(currentRows=>[...currentRows,{...emptyPosition,asset:current.reporting ? "CASH."+current.reporting : "CASH.",currency:current.reporting,price:"1"}]);
        }}>{t.addCash}</button>
      </div>}
      <button type="button" className={button} onClick={review}>{t.review}</button>
      {submitted && !!errors.length && <ul role="alert" className="list-disc space-y-1 pl-5 text-sm text-red-800">{errors.slice(0,10).map((issue,i) =>
        <li key={i}>{issue.row ? issue.row + " · " : ""}{t.errors[issue.code]}</li>)}</ul>}
      <p className="text-sm text-muted">{t.unavailable}</p>
    </>}
  </div>;
}
