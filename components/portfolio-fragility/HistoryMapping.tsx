"use client";
import type { InstrumentIdentity } from "@/lib/portfolio-fragility/broker-types";
import { identityConflict, type SeriesIdentities } from "@/lib/portfolio-fragility/history-admission";
import type { Locale } from "@/lib/portfolio-fragility/format";

export const nominalSelection = "__NOMINAL__"; // Asset IDs must start with an alphanumeric character.
export function positionIdentity(asset: string, identities: readonly InstrumentIdentity[]) {
  const candidates = identities.filter(i=>[i.ticker,i.conid && "IBKR."+i.conid,i.isin && i.isin+"."+i.currency,i.exchange && [i.ticker,i.exchange,i.currency].join(".")].includes(asset));
  return candidates.length===1 ? candidates[0] : undefined;
}

export function HistoryMapping({assets,series,identities,instruments,seriesIdentities,currency,locale,links,onChange,onConfirm,confirmed,publicOption}:{
  assets:readonly string[]; series:readonly string[]; identities:readonly InstrumentIdentity[]; instruments?:readonly {asset:string;identity:InstrumentIdentity}[]; seriesIdentities: SeriesIdentities;
  publicOption?:(asset:string,series:string)=>boolean; currency:string; locale:Locale; links:ReadonlyMap<string,string>; onChange:(asset:string,series:string)=>void; onConfirm:()=>void; confirmed:boolean;
}) {
  const es=locale==="es";
  const values=Array.from(links.values()).filter(Boolean);
  return <fieldset className="space-y-2 rounded border border-line p-3" data-pfl-history-identities>
    <legend className="px-1 text-sm font-semibold">{es?"Correspondencia entre posiciones y series":"Match positions to historical series"}</legend>
    <p className="text-sm">{es?"Confirma el instrumento de cada serie local. Una posición sin correspondencia conserva su peso y limita los cálculos que requieren su histórico.":"Confirm the instrument for each local series. An unmatched holding retains its weight and limits calculations that require its history."}</p>
    {assets.map(asset=>{
      const id=instruments?.find(i=>i.asset===asset)?.identity ?? positionIdentity(asset,identities);
      return <label key={asset} className="grid gap-1 text-sm sm:grid-cols-2"><span>{[asset,id?.isin,id?.conid && "ConID "+id.conid,id?.exchange,id?.currency].filter(Boolean).join(" · ")}</span>
        <select data-pfl-history-map={asset} className="min-h-11 w-full rounded border border-line" value={links.get(asset)??""} onChange={event=>onChange(asset,event.currentTarget.value)}>
          <option value="">{es?"Sin correspondencia confirmada":"No confirmed match"}</option>
          {series.map(s=><option key={s} value={s} disabled={publicOption ? !publicOption(asset,s) : identityConflict(id,seriesIdentities[s])}>{[s,seriesIdentities[s]?.isin,seriesIdentities[s]?.exchange].filter(Boolean).join(" · ")}</option>)}
          {asset==="CASH."+currency && <option value={nominalSelection}>{es?"Asumir efectivo nominal sin remuneración":"Assume nominal unremunerated cash"} · {currency}</option>}
        </select></label>;
    })}
    {values.length!==new Set(values).size && <p role="alert">{es?"Cada serie debe corresponder a una sola posición.":"Each series must correspond to a single holding."}</p>}
    <button id="pfl-accept-history-mapping" type="button" className="min-h-11 rounded border border-petrol px-3 text-sm font-semibold" onClick={onConfirm} disabled={confirmed || !values.length || values.length!==new Set(values).size}>{confirmed ? (es?"Correspondencia confirmada":"Match confirmed") : (es?"Confirmar correspondencia de instrumentos":"Confirm instrument matching")}</button>
  </fieldset>;
}
