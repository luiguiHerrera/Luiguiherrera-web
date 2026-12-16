"use client";
import { useState } from "react";
import { protocols, sharpeLeaders, type CashProtocol } from "./leaders";
import s from "./edition.module.css";

export function PerformanceChart({ lang }: { lang: "es" | "en" }) {
  const es = lang === "es";
  const [cash, setCash] = useState<CashProtocol>("bil_cash");
  const {td3,rule} = sharpeLeaders(cash);
  const metrics = [
    { label: es ? "Rentabilidad neta anualizada" : "Annualized net return", values: [td3.annualReturn,rule.annualReturn] },
    { label: es ? "Volatilidad anual" : "Annual volatility", values: [td3.volatility,rule.volatility] },
  ];
  const labels = ["TD3 · "+td3.id.split("_")[0], es ? "Oro (GLD)" : "Gold (GLD)"];
  const format = new Intl.NumberFormat(lang,{style:"percent",minimumFractionDigits:2,maximumFractionDigits:2});
  return <figure className={s.chart} aria-labelledby="td3-performance">
    <div className={s.chartTop}><span>{es ? "Resultados fuera de muestra" : "Out-of-sample results"}</span><span>2022–2026</span></div>
    <h3 className={s.seedTitle} id="td3-performance">{es ? "Rentabilidad y riesgo de los líderes por Sharpe" : "Return and risk of the Sharpe leaders"}</h3>
    <div className={s.scenarios} role="group" aria-label={es ? "Tratamiento del efectivo" : "Cash assumption"}>
      {protocols.map(p=><button type="button" key={p} aria-pressed={p===cash} onClick={()=>setCash(p)}>
        {p==="bil_cash" ? (es ? "Efectivo en BIL" : "Cash in BIL") : (es ? "Efectivo al 0 %" : "Zero-yield cash")}
      </button>)}
    </div>
    <div aria-live="polite">
      {metrics.map(({label,values}) => <div className={s.metric} key={label}>
        <h4>{label}</h4>
        {values.map((value,i) => <div key={labels[i]} className={s.metricRow}>
          <span>{labels[i]}</span><span className={s.barTrack} aria-hidden="true"><i style={{width:value/0.25*100+"%"}}/></span>
          <strong>{format.format(value)}</strong>
        </div>)}
      </div>)}
    </div>
    <figcaption>{es ? "Media de diez entrenamientos de TD3 y una cartera de compra y tenencia de GLD, sobre los mismos 228 viernes." : "Average across ten TD3 runs and one buy-and-hold GLD portfolio, over the same 228 Fridays."}</figcaption>
  </figure>;
}
