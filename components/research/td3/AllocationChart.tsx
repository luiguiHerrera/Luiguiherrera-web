"use client";

import { useState } from "react";
import weeks from "./v3-allocations.json";
import s from "./edition.module.css";

const assets = [
  { ticker: "SPY", es: "Acciones del S&P 500", en: "S&P 500 stocks", color: "#b3cfa9" },
  { ticker: "TLT", es: "Bonos del Tesoro a largo plazo", en: "Long-term US Treasuries", color: "#81aaca" },
  { ticker: "GLD", es: "Oro", en: "Gold", color: "#edbb66" },
  { ticker: "BTC-USD", es: "Bitcoin", en: "Bitcoin", color: "#cc8576" },
  { ticker: "CASH", es: "Efectivo al 0 %", en: "Zero-yield cash", color: "#efeee3" },
] as const;
const width = weeks.length * 2;
const height = 118;

// Each two-unit column shows the weights applied to that week's return.
const bands = assets.map((_,asset) => weeks.map(({weights},i) => {
  const lower = weights.slice(0,asset).reduce((a,b)=>a+b,0);
  const y = height * (1-lower-weights[asset]);
  return "M" + (2*i) + " " + y.toFixed(2) + "h2v" + (height*weights[asset]).toFixed(2) + "h-2Z";
}).join(""));
const yearStarts = weeks.flatMap((week,i) =>
  i === 0 || week.date.slice(0,4) !== weeks[i-1].date.slice(0,4) ? [{i,year:week.date.slice(0,4)}] : []);

export function AllocationChart({es}: {es:boolean}) {
  const [week,setWeek] = useState(0);
  const lang = es ? "es" : "en";
  const {date,weights} = weeks[week];
  const dateLabel = new Intl.DateTimeFormat(lang,{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(date+"T12:00:00Z"));
  const pct = new Intl.NumberFormat(lang,{style:"percent",minimumFractionDigits:1,maximumFractionDigits:1});
  return <aside className={s.chart} aria-labelledby="td3-assets">
    <div className={s.chartTop}><span>{es ? "La cartera del experimento" : "The experimental portfolio"}</span><span>{es ? "V3 · semilla 42" : "V3 · seed 42"}</span></div>
    <h2 id="td3-assets">{es ? "¿Cómo repartió TD3 la cartera?" : "How did TD3 allocate the portfolio?"}</h2>
    <p className={s.unit}>{es ? "Cada franja muestra qué porcentaje asignó a un activo durante los 228 viernes de prueba." : "Each band shows one asset’s share of the portfolio across the 228 test Fridays."}</p>
    <div className={s.allocationPlot}>
      <svg viewBox={"0 0 "+width+" "+height} preserveAspectRatio="none" role="img"
        aria-label={es ? "Distribución semanal de V3 entre cinco activos, de 2022 a 2026" : "Weekly V3 allocation across five assets from 2022 to 2026"}
        onClick={e => {const rect=e.currentTarget.getBoundingClientRect();setWeek(Math.max(0,Math.min(weeks.length-1,Math.floor((e.clientX-rect.left)/rect.width*weeks.length))));}}>
        {assets.map((asset,i)=><path key={asset.ticker} fill={asset.color} d={bands[i]} />)}
        {yearStarts.slice(1).map(({i})=><line key={i} x1={i*2} x2={i*2} y1="0" y2={height} stroke="#183837" strokeOpacity=".35" strokeDasharray="2 3" />)}
        <line x1={week*2+1} x2={week*2+1} y1="0" y2={height} stroke="#182f30" strokeWidth="2" />
      </svg>
      <div className={s.years} aria-hidden="true">{yearStarts.map(({i,year})=><span key={year} style={{left:(i/weeks.length*100)+"%"}}>{year}</span>)}</div>
    </div>
    <div className={s.weekControl}>
      <label htmlFor="td3-week">{es ? "Explora los viernes" : "Explore the Fridays"}</label>
      <output htmlFor="td3-week">{dateLabel}</output>
      <input id="td3-week" type="range" min="0" max={weeks.length-1} value={week} aria-valuetext={dateLabel} onChange={e=>setWeek(Number(e.target.value))} />
    </div>
    <dl className={s.allocationKey}>{assets.map((asset,i)=><div key={asset.ticker}>
      <dt><i style={{backgroundColor:asset.color}} />{asset.ticker}</dt>
      <dd><strong>{pct.format(weights[i])}</strong><span>{asset[lang]}</span></dd>
    </div>)}</dl>
  </aside>;
}
