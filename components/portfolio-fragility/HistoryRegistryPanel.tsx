"use client";
import { useContext, useRef } from "react";
import { ExportScope } from "./LabVisuals";
import { downloadLocalCsv } from "./download-local-csv";
import type { InstrumentIdentity } from "@/lib/portfolio-fragility/broker-types";
import type { Unavailable } from "@/lib/portfolio-fragility/engine";
import type { Locale, createFormatters } from "@/lib/portfolio-fragility/format";
import type { HistoryRegistryEntry, registryCoverage } from "@/lib/portfolio-fragility/history-registry";
import { nominalSelection } from "./HistoryMapping";

type Props = {
  locale:Locale; coverage:ReturnType<typeof registryCoverage>; entries:readonly HistoryRegistryEntry[];
  positions:ReadonlyMap<string,InstrumentIdentity|undefined>; links:ReadonlyMap<string,string>; drafts:ReadonlyMap<string,string>;
  confirmed:boolean; selectable:ReadonlyMap<string,Set<string>>; issues:ReadonlyMap<string,Unavailable>; currency:string;
  onMatch:(asset:string,series:string)=>void; onConfirm:()=>void; onSource:(series:string,id:string|null,remove?:boolean)=>void;
  f:ReturnType<typeof createFormatters>;
};
const selectStyle="min-h-11 w-full min-w-0 max-w-full rounded border border-line bg-white px-1 text-sm";
const actionStyle="min-h-11 rounded px-2 text-sm text-petrol underline";
function sourceLabel(entry:HistoryRegistryEntry) {
  const name=entry.publicSource?.publisher ?? (entry.inputs[0]?.scope ? entry.inputs[0]?.source : entry.inputName) ?? entry.source;
  const fingerprint=(entry.identity.fx?.sha256 || entry.sha256).slice(0,8);
  return [name,entry.rows[0].currency,entry.identity.fx?.source,entry.acquiredDate,fingerprint].filter(Boolean).join(" · ");
}
export function HistoryRegistryPanel({locale,coverage,entries,positions,links,drafts,confirmed,selectable,issues,currency,onMatch,onConfirm,onSource,f}:Props) {
  const es=locale==="es";
  const exportContext=useContext(ExportScope);
  const library=useRef<HTMLDetailsElement>(null);
  const controls=useRef(new Map<string,HTMLSelectElement>());
  function inspectSources(key:string) {
    if (!library.current) return;
    library.current.open=true;
    controls.current.get(key)?.focus();
  }
  const active=new Map(entries.filter(item=>item.active).map(item=>[item.asset,item]));
  const keys=[...active.keys()];
  const used=[...drafts.values()];
  const duplicate=used.length!==new Set(used).size;
  const impossible=[...drafts].some(([asset,key])=>key===nominalSelection ? asset!=="CASH."+currency : !selectable.get(asset)?.has(key));
  function status(asset:string,count:number) {
    const issue=issues.get(asset);
    if(issue?.observed.source_issue==="LISTING_CURRENCY_UNDECLARED") return es?"Declara la moneda de cotización":"Declare the listing currency";
    if(issue?.reason_code==="FX_UNAVAILABLE") return es?"Conversión histórica pendiente":"Historical FX required";
    if(issue?.observed.source_issue==="LOCAL_ACQUISITION_AFTER_CUTOFF" || issue?.observed.source_issue==="VINTAGE_AFTER_CUTOFF") return es?"Edición posterior al corte":"Acquired after cutoff";
    if(issue) return es?"Fuente incompatible":"Incompatible source";
    if(count) return es?"Admitida al corte":"Admitted at cutoff";
    if(links.get(asset)) return es?"Sin niveles admisibles al corte":"No eligible levels at cutoff";
    return es?"Sin correspondencia":"Unmatched";
  }
  function downloadCoverage() {
    if (!exportContext) return;
    const columns=["position","weight_fraction","selected_series","active_source","first_admitted","last_admitted","admitted_valuations","series_currency","state","source_sha256","fx_sha256","series_nature"];
    const rows=coverage.positions.map(({asset,weight,count,first,last})=>{
      const key=links.get(asset);
      const entry=key && key!==nominalSelection ? active.get(key) : undefined;
      const nominal=key===nominalSelection;
      return [asset,weight,key??null,entry?.source??(nominal?"EXPLICIT_NOMINAL_CASH_ASSUMPTION":null),first,last,count,
        entry?.rows[0].currency??(nominal?currency:null),status(asset,count),entry?.sha256??null,entry?.identity.fx?.sha256??null,
        entry?.synthetic?"SYNTHETIC":entry?.publicSource ? (entry.identity.fx?"PUBLIC_AND_USER_LOCAL":"PUBLIC_PROVIDER") : entry?"USER_LOCAL":nominal?"NOMINAL_ASSUMPTION":null];
    });
    const declaredSynthetic=coverage.positions.some(({asset})=>active.get(links.get(asset)??"")?.synthetic);
    downloadLocalCsv("pfl-history-registry",columns,rows,undefined,declaredSynthetic ? {...exportContext,nature:"SYNTHETIC"} : exportContext);
  }
  return <section aria-labelledby="pfl-registry-title" data-pfl-registry-summary data-pfl-table="pfl-history-registry" className="space-y-3 rounded border border-line p-3 text-sm">
    <h3 id="pfl-registry-title" className="font-semibold">{es?"Cobertura histórica de la cartera":"Portfolio history coverage"}</h3>
    <p>{es?"Capital con histórico admitido":"Capital with admitted history"} · <strong data-pfl-covered-capital={coverage.coveredWeight} data-value={coverage.coveredWeight}>{f.visiblePct(coverage.coveredWeight)}</strong>
      {" · "}{es?"Capital pendiente":"Pending capital"} · <strong data-pfl-pending-capital={coverage.pendingWeight} data-value={coverage.pendingWeight}>{f.visiblePct(coverage.pendingWeight)}</strong></p>
    <p>{es?"Fechas observadas en todas las posiciones":"Dates observed for all holdings"} · {coverage.common ? coverage.common.first+" → "+coverage.common.last+" ("+coverage.common.count+")" : "—"}
      {" · "}{es?"Valoraciones alineadas":"Aligned valuations"} · {coverage.alignedValuations}{" · "}{es?"Retornos utilizados":"Returns used"} · {coverage.estimationReturns}</p>
    <div role="region" tabIndex={0} aria-labelledby="pfl-registry-title" className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-xs"><thead><tr>{(es?["Activo","Peso","Fuente activa","Cobertura","Moneda","Estado","Acción"]:["Holding","Weight","Active source","Coverage","Currency","Status","Action"]).map(label=><th key={label} scope="col" className="border-b border-line p-2">{label}</th>)}</tr></thead>
      <tbody>{coverage.positions.map(({asset,weight,count,first,last})=>{
        const position=positions.get(asset);
        const linked=links.get(asset);
        const selected=linked ? active.get(linked) : undefined;
        const nominal=linked===nominalSelection;
        const candidateKey=linked ?? drafts.get(asset) ?? asset;
        const versions=entries.filter(item=>item.asset===candidateKey).length;
        return <tr key={asset} data-pfl-registry-row={asset}>
          <th scope="row" className="p-2">{asset}{position?.isin && <span className="block font-normal">{position.isin}</span>}</th>
          <td className="p-2">{f.visiblePct(weight)}</td><td className="p-2">{selected ? sourceLabel(selected) : nominal ? (es?"Efectivo nominal":"Nominal cash") : "—"}</td>
          <td className="p-2">{count ? <>{first} → {last} ({count})</> : "—"}</td><td className="p-2">{selected?.rows[0].currency ?? (nominal?currency:"—")}</td>
          <td className="p-2">{status(asset,count)}</td><td className="p-2">{entries.length>0 && <select aria-label={(es?"Correspondencia de ":"Match for ")+asset} data-pfl-history-map={asset}
            className={selectStyle+" sm:max-w-56"} value={drafts.get(asset)??""} onChange={event=>onMatch(asset,event.target.value)}>
            <option value="">{es?"Sin correspondencia":"No match"}</option>
            {keys.map(key=><option key={key} value={key} disabled={!selectable.get(asset)?.has(key)}>{[key,active.get(key)?.identity.isin,active.get(key)?.identity.exchange].filter(Boolean).join(" · ")}</option>)}
            {asset==="CASH."+currency && <option value={nominalSelection}>{es?"Asumir efectivo nominal sin remuneración":"Assume nominal unremunerated cash"} · {currency}</option>}
          </select>}
            {versions>1 && <button type="button" className={actionStyle} onClick={()=>inspectSources(candidateKey)}>{versions} {es?"fuentes":"sources"}</button>}
          </td></tr>;
      })}</tbody></table>
    </div>
    <button type="button" className={actionStyle} onClick={downloadCoverage}>{es?"Descargar CSV":"Download CSV"}</button>
    {!!entries.length && <div data-pfl-history-identities>
      {duplicate && <p role="alert">{es?"Cada serie debe corresponder a una sola posición.":"Each series must correspond to a single holding."}</p>}
      <button id="pfl-accept-history-mapping" type="button" className="min-h-11 rounded border border-petrol px-3 font-semibold" onClick={onConfirm}
        disabled={confirmed || !used.length || duplicate || impossible}>{confirmed ? (es?"Correspondencia confirmada":"Match confirmed") : (es?"Confirmar correspondencia de instrumentos":"Confirm instrument matching")}</button>
      <details className="mt-2" data-pfl-source-library ref={library}><summary className="min-h-11 cursor-pointer py-2 font-semibold">{es?"Fuentes cargadas":"Loaded sources"} ({entries.length})</summary>
        {[...new Set(entries.map(entry=>entry.asset))].map(key=>{
          const options=entries.filter(entry=>entry.asset===key);
          const current=active.get(key);
          return <div key={key} className="my-2 rounded border border-line p-2"><label className="block font-semibold">{key} · {es?"Fuente seleccionada":"Selected source"}
            <select className={selectStyle} data-pfl-source-select={key} ref={element=>{if(element) controls.current.set(key,element);else controls.current.delete(key);}} value={current?.id??""} onChange={event=>onSource(key,event.target.value||null)}>
              <option value="">{es?"Ninguna":"None"}</option>{options.map(entry=><option key={entry.id} value={entry.id}>{sourceLabel(entry)}</option>)}
            </select></label>
            {!!current && <button className={actionStyle} type="button" data-pfl-source-remove={key} onClick={()=>onSource(key,current.id,true)}>{es?"Quitar fuente seleccionada":"Remove selected source"} · {key}</button>}
            {options.map(entry=><details key={entry.id} className="text-xs"><summary className="min-h-11 cursor-pointer py-2">{sourceLabel(entry)}</summary>
              <p>{entry.source} · {entry.synthetic ? (es?"Sintética":"Synthetic") : entry.publicSource ? entry.publicSource.publisher : (es?"Declarada por el usuario":"User declared")} · {entry.rows[0].returnBasis} · {entry.rows[0].calendar ?? "—"} · {entry.rows[0].frequency ?? "—"}</p>
              <p>{es?"Licencia o autorización de los niveles":"Level licence or authorization"} · {entry.license}</p>
              <p>{entry.rows[0].date} → {entry.rows.at(-1)?.date} ({entry.rows.length}). {es?"Adquisición":"Acquisition"} · {entry.acquiredDate ?? "—"} · {es?"Importación":"Import"} · {entry.importedUtc}</p>
              <p className="break-all">{es?"Huella de los niveles":"Levels digest"} · SHA-256 · {entry.sha256}</p>
              <p>{[entry.identity.isin,entry.identity.conid,entry.identity.exchange,entry.identity.provider_id,...entry.limitations].filter(Boolean).join(" · ")}</p>
              {entry.identity.fx && <div className="my-1 border-l border-line pl-2">
                <p>{es?"Conversión histórica":"Historical conversion"} · {entry.identity.fx.from} → {entry.identity.fx.to} · {entry.identity.fx.direction} · {entry.identity.fx.rateField ?? entry.identity.fx.method}</p>
                <p>{entry.identity.fx.source} · {entry.identity.fx.methodology} · {entry.identity.fx.acquired} · {entry.identity.fx.authorization}</p>
                {entry.identity.fx.sha256 && <p className="break-all">FX SHA-256 · {entry.identity.fx.sha256}</p>}
              </div>}
              {!entry.active && <button type="button" className={actionStyle} data-pfl-source-delete={entry.id} onClick={()=>onSource(key,entry.id,true)}>{es?"Quitar esta fuente":"Remove this source"} · {key}</button>}
            </details>)}</div>;
        })}
      </details>
    </div>}
  </section>;
}
