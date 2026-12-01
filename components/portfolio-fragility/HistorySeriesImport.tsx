"use client";
import { useState, type FormEvent } from "react";
import type { InstrumentIdentity } from "@/lib/portfolio-fragility/broker-types";
import { HISTORY_CATALOG } from "@/lib/portfolio-fragility/history-catalog";
import { publicListingMatch } from "@/lib/portfolio-fragility/history-admission";
import { PUBLIC_PACK_AVAILABLE, PUBLIC_PACK_AVAILABLE_FROM, PUBLIC_PACK_REVIEW } from "@/lib/portfolio-fragility/public-history";
import type { Locale } from "@/lib/portfolio-fragility/format";
import { SeriesInputError, type SeriesEntry, type SeriesProblem } from "@/lib/portfolio-fragility/history-series";

const copy = {
  es: {
    title:"Añadir un histórico por instrumento", how:"Cómo obtener el archivo",
    steps:["En tu proveedor autorizado, selecciona el instrumento y su mercado. Comprueba el identificador y la moneda de la serie.",
      "Solicita el nivel diario del índice de retorno total del propio instrumento, con distribuciones reinvertidas y ajustes documentados. Guarda la referencia de la ficha metodológica. Los precios de cierre, Adj Close, el NAV por participación y la TWR de la cuenta son campos diferentes.",
      "Exporta la fecha y el nivel, o copia esas dos columnas con sus cabeceras desde la hoja de cálculo. Sirven, por ejemplo, Date y Total Return Index, o Fecha e Índice de retorno total. Si el proveedor solo ofrece precios o porcentajes, la serie queda pendiente."],
    summary:"Selecciona una posición y abre su exportación o pega dos columnas. Cada serie se añade a las anteriores en esta pestaña.",
    position:"Posición del portafolio", source:"Proveedor o fuente", reference:"Referencia de la metodología del campo", providerId:"Identificador de la serie en la fuente",
    file:"Archivo CSV o TSV", paste:"O pegar dos columnas con cabeceras", date:"Formato de fechas", dot:"Punto",comma:"Coma",decimal:"Separador decimal",
    calendar:"Frecuencia y calendario documentados", unknown:"Sin declaración suficiente",week:"Diaria · lunes a viernes",daily:"Diaria · siete días",
    closures:"Cierres declarados (AAAA-MM-DD, en orden)",currency:"Moneda de la serie", identifiers:"Identidad y adquisición, si constan en la fuente",
    assetClass:"Clase del instrumento según la fuente",exchange:"Mercado de la serie", acquired:"Fecha de adquisición declarada", synthetic:"Los niveles son sintéticos",
    confirm:"He comprobado que la serie corresponde a esta posición y a su moneda, que el campo documenta retorno total a precio de mercado con dividendos reinvertidos, antes de retenciones personales, y puedo usar el archivo localmente.",
    add:"Incorporar esta serie",saved:"Serie local incorporada", working:"Leyendo la serie…",cancelled:"Lectura cancelada.",
    eligible:"Disponible en el paquete público · confirma la cotización",review:"Serie pública en revisión",vintage:"Se necesita una edición disponible al corte",pending:"Falta histórico", imported:"Serie aportada",mapped:"Serie vinculada al corte", heading:"Históricos de tus posiciones", waiting:"Pendiente de correspondencia o de fechas válidas al corte",
    cash:"Consultar la hipótesis de efectivo al vincular las series",foreignCash:"Requiere historial de la divisa y conversión compatible",noInput:"Abre un archivo o pega las dos columnas.", max:"Hasta 9.999 valoraciones por archivo. Se admiten coma, punto y coma y tabulador. Los niveles se importan en las fechas observadas.",
    note:"Procedencia declarada por el usuario. La comprobación de la base, la moneda y el calendario determina qué análisis se habilitan.",
    problems:{columns:"Se necesitan exactamente dos columnas con cabeceras, una de ellas Date o Fecha.",basis:"El campo debe identificar un nivel de retorno total admitido. Verifica la definición original del proveedor.",date:"La fecha es inválida o posterior a la adquisición declarada.",
      value:"El nivel debe ser positivo, finito y usar el decimal seleccionado, sin separadores de miles.",duplicate:"Fecha, archivo, serie o posición duplicada. Para sustituir un conjunto ya cargado utiliza el importador avanzado o limpia el histórico.",
      evidence:"Indica la fuente, su identificador y la referencia metodológica, y confirma el origen y uso.",identity:"Comprueba la identidad de la serie. Para un producto cotizado con símbolo BTC o ETH hacen falta clase, ISIN y mercado.",
      currency:"La moneda de la serie es inválida o difiere de la moneda documentada de la posición.",calendar:"Comprueba el calendario y sus cierres declarados.",limit:"Se ha superado el límite de tamaño o de observaciones.",read:"No se ha podido leer el archivo en UTF-8."},
  },
  en: {
    title:"Add history one instrument at a time",how:"How to obtain the file",
    steps:["In your authorized data service, select the instrument and its listing. Check the identifier and currency of the series.",
      "Request the instrument’s own daily total-return index level, including reinvested distributions and documented adjustments. Keep the field methodology reference. Closing prices, Adj Close, NAV per share and account TWR are different fields.",
      "Export the date and level, or copy both spreadsheet columns with their headers. Examples include Date and Total Return Index, or Fecha and Índice de retorno total. If the provider offers only prices or percentages, the series remains pending."],
    summary:"Choose a holding and open its export or paste two columns. Each series is added to those already held in this tab.",
    position:"Portfolio holding",source:"Provider or source",reference:"Field methodology reference",providerId:"Source series identifier",
    file:"CSV or TSV file",paste:"Or paste two columns with headers",date:"Date format",dot:"Dot",comma:"Comma",decimal:"Decimal separator",
    calendar:"Documented frequency and calendar",unknown:"Insufficient declaration",week:"Daily · Monday to Friday",daily:"Daily · seven days",
    closures:"Declared closures (YYYY-MM-DD, sorted)",currency:"Series currency",identifiers:"Identity and acquisition, if reported by the source",
    assetClass:"Source-reported instrument class",exchange:"Series exchange",acquired:"Declared acquisition date",synthetic:"The levels are synthetic",
    confirm:"I checked that the series matches this holding and its currency, the documented field contains market-price total-return levels with reinvested distributions before personal withholding, and I may use the file locally.",
    add:"Add this series",saved:"Local series added",working:"Reading series…",cancelled:"Read canceled.",
    eligible:"Available in the public pack · confirm the listing",review:"Public series under review",vintage:"A vintage available at cutoff is required",pending:"History needed",imported:"Series supplied",mapped:"Series matched at cutoff",heading:"History for your holdings",waiting:"Awaiting matching or eligible observations at cutoff",
    cash:"Review the cash assumption when matching the series",foreignCash:"Requires currency history and compatible conversion",noInput:"Open a file or paste the two columns.",max:"Up to 9,999 valuations per file. Commas, semicolons and tabs are supported. Levels retain their observed dates.",
    note:"The source is user-declared. Return basis, currency and calendar checks determine which analyses become available.",
    problems:{columns:"Exactly two columns with headers are required, one titled Date or Fecha.",basis:"The field must identify a supported total-return level. Check the provider’s original definition.",
      date:"A date is invalid or later than the declared acquisition.",value:"The level must be positive and finite, with the selected decimal and no thousands separators.",
      duplicate:"Duplicate date, file, series or holding. To replace a loaded dataset, use the advanced importer or clear history.",
      evidence:"Enter the source, source identifier and methodology reference, then confirm the source and use.",identity:"Check the series identity. A listed product with ticker BTC or ETH requires its class, ISIN and exchange.",
      currency:"The series currency is invalid or differs from the holding’s documented currency.",calendar:"Check the calendar and its declared closures.",limit:"The file size or observation limit was exceeded.",read:"The file could not be read as UTF-8."},
  },
} as const;
const field = "block min-h-11 w-full min-w-0 rounded border border-line bg-white px-2 py-1 text-base";
type Submit = (entry:SeriesEntry,file:File | string)=>Promise<boolean>;
type Props = {locale:Locale; holdings:{asset:string; identity?:InstrumentIdentity}[]; linked:string[]; supplied:string[]; onImport:Submit; reportingCurrency?:string;analysisDate:string};

export function HistorySeriesImport({locale,holdings,linked,supplied,onImport,reportingCurrency,analysisDate}:Props) {
  const t=copy[locale];
  const [chosen,setChosen]=useState(()=>holdings.find(h=>!h.asset.startsWith("CASH.") && !supplied.includes(h.asset))?.asset ?? "");
  const first=holdings.find(h=>!h.asset.startsWith("CASH.") && !linked.includes(h.asset) && !supplied.includes(h.asset)) ?? holdings.find(h=>!h.asset.startsWith("CASH."));
  const holding=holdings.find(h=>h.asset===chosen) ?? first;
  function status(asset:string,identity?:InstrumentIdentity) {
    if (linked.includes(asset)) return t.mapped;
    if (supplied.includes(asset)) return t.waiting;
    if (asset.startsWith("CASH.")) return asset==="CASH."+reportingCurrency?t.cash:t.foreignCash;
    const listed=HISTORY_CATALOG.find(row=>row.isin && publicListingMatch(asset,identity,row.ticker,{isin:row.isin,exchange:row.mic},row.currency));
    if (!listed) return t.pending;
    if (PUBLIC_PACK_REVIEW.includes(listed.ticker)) return t.review;
    if (PUBLIC_PACK_AVAILABLE.includes(listed.ticker)) return analysisDate>=PUBLIC_PACK_AVAILABLE_FROM?t.eligible:t.vintage;
    return t.pending;
  }
  if (!holdings.length) return null;
  return <section aria-label={t.heading} className="space-y-2 text-sm" data-pfl-guided-coverage>
    <h3 className="font-semibold">{t.heading}</h3>
    <ul className="grid gap-1 sm:grid-cols-2">{holdings.map(({asset,identity})=><li key={asset} className="rounded border border-line px-3 py-2"><strong>{asset}</strong>{" · "}{status(asset,identity)}</li>)}</ul>
    {holding && <details className="rounded border border-line p-3" data-pfl-guided-history><summary className="min-h-11 cursor-pointer py-2 font-semibold">{t.title}</summary>
      <p>{t.summary}</p><details className="my-2"><summary className="min-h-11 cursor-pointer py-2 font-semibold">{t.how}</summary><ol className="list-decimal space-y-2 pl-6">{t.steps.map(s=><li key={s}>{s}</li>)}</ol></details>
      <label className="block font-semibold">{t.position}<select className={field} id="pfl-series-position" value={holding.asset} onChange={e=>setChosen(e.target.value)}>
        {holdings.filter(h=>!h.asset.startsWith("CASH.")).map(h=><option key={h.asset}>{h.asset}</option>)}</select></label>
      <p className="py-2">{[holding.identity?.ticker,holding.identity?.isin,holding.identity?.exchange,holding.identity?.currency].filter(Boolean).join(" · ")}</p>
      <SeriesForm key={holding.asset} locale={locale} asset={holding.asset} currency={holding.identity?.currency || reportingCurrency || ""} onImport={onImport}/>
    </details>}
  </section>;
}
function SeriesForm({locale,asset,currency,onImport}:{locale:Locale;asset:string;currency:string;onImport:Submit}) {
  const t=copy[locale];
  const [calendar,setCalendar]=useState("");
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState<{status:"saved"|"cancelled"|"missing"|SeriesProblem; row?:number} | null>(null);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    const get=(name:string)=>String(data.get(name)??"").trim();
    const file=data.get("file");
    const hasFile=file instanceof File && !!file.name;
    const paste=String(data.get("paste")??"");
    if (hasFile===!!paste.trim()) { setResult({status:"missing"});return; }
    const entry:SeriesEntry={asset,providerId:get("provider-id"),source:get("source"),reference:get("reference"),currency:get("currency"),calendar:calendar as SeriesEntry["calendar"],
      closures:get("closures"),dateOrder:get("date") as SeriesEntry["dateOrder"],decimal:get("decimal") as SeriesEntry["decimal"],isin:get("isin"),conid:get("conid"),
      exchange:get("exchange"),assetClass:get("asset-class"),acquired:get("acquired"),synthetic:data.has("synthetic") || (hasFile && /syn(th)?etic|sint[eé]tic/i.test(file.name)),confirmed:data.has("confirm")};
    setBusy(true);setResult(null);
    try { setResult({status:await onImport(entry,hasFile?file:paste)?"saved":"cancelled"}); }
    catch (e) { setResult(e instanceof SeriesInputError ? {status:e.code,row:e.row}:{status:"read"}); }
    finally { setBusy(false); }
  }
  const input=(name:string,label:string,mandatory=false,defaultValue="",type="text")=><label className="block">{label}<input className={field} type={type} id={"pfl-series-"+name} name={name} defaultValue={defaultValue} maxLength={name==="closures"?4096:200} required={mandatory}/></label>;
  return <form onSubmit={submit} className="space-y-3" onChange={()=>setResult(null)}>
    <fieldset disabled={busy} className="space-y-3">
      <label className="block">{t.file}<input className="block min-h-11 w-full py-2" id="pfl-series-file" name="file" type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"/></label>
      <label className="block">{t.paste}<textarea className={field} id="pfl-series-paste" name="paste" rows={2} maxLength={4194304}/></label>
      <p>{t.max}</p>
      <div className="grid gap-3 sm:grid-cols-2">{input("source",t.source,true)}{input("reference",t.reference,true)}{input("provider-id",t.providerId,true)}{input("currency",t.currency,true,currency)}
        <label>{t.date}<select id="pfl-series-date" name="date" className={field}><option value="ISO">YYYY-MM-DD</option><option value="DMY">DD/MM/YYYY</option><option value="MDY">MM/DD/YYYY</option></select></label>
        <label>{t.decimal}<select id="pfl-series-decimal" name="decimal" className={field}><option value="dot">{t.dot} (1234.56)</option><option value="comma">{t.comma} (1234,56)</option></select></label>
        <label>{t.calendar}<select id="pfl-series-calendar" className={field} value={calendar} onChange={e=>setCalendar(e.target.value)}><option value="">{t.unknown}</option>
          <option value="WEEKDAYS">{t.week}</option><option value="EVERY_DAY">{t.daily}</option></select></label>
        {calendar==="WEEKDAYS" && input("closures",t.closures)}
      </div>
      <details className="rounded border border-line p-2"><summary className="min-h-11 cursor-pointer py-2">{t.identifiers}</summary>
        <div className="grid gap-3 sm:grid-cols-2">{input("isin","ISIN")}{input("conid","ConID")}{input("exchange",t.exchange)}{input("asset-class",t.assetClass)}{input("acquired",t.acquired,false,"","date")}</div>
      </details>
      <label className="flex min-h-11 items-center gap-2"><input name="synthetic" id="pfl-series-synthetic" type="checkbox"/>{t.synthetic}</label>
      <label className="flex min-h-11 items-start gap-2"><input className="mt-1" name="confirm" id="pfl-series-confirm" type="checkbox" required/>{t.confirm}</label>
      <button className="min-h-11 rounded border border-petrol bg-petrol px-4 py-2 font-semibold text-white" id="pfl-series-apply" type="submit">{t.add}</button>
    </fieldset>
    <div role="status" data-pfl-guided-status={busy?"loading":result?.status??"idle"}>{busy?t.working:result?result.status==="saved"?t.saved+" · "+asset:result.status==="cancelled"?t.cancelled:result.status==="missing"?t.noInput:
      t.problems[result.status]+(result.row?" · "+(locale==="es"?"Fila ":"Row ")+result.row:""):""}</div><p>{t.note}</p>
  </form>;
}
