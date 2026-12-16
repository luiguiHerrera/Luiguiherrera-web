"use client";

import { modelLabel } from "./models";
import { useState } from "react";
import defaultPaths from "./v3-index.json";
import otherPaths from "./other-seed-paths.json";
import metrics from "./seed-volatility.json";
import { story } from "./story";
import s from "./edition.module.css";

// Indices start at 100 and compound financial_net_return in exact Friday order.
// Inputs: aligned_td3_seed_histories.csv and average_return_synthetic_paths.csv.
// Round only the displayed index levels. The mean path compounds mean weekly returns.
type Paths = { seeds: Record<string, number[]>; meanPath: number[] };
const histories: Record<string, Paths> = { zero_cash_V3: defaultPaths, ...otherPaths };
const versions = ["V3", "V4", "V5", "V7", "V8"];
const allLevels = Object.values(histories).flatMap(({seeds}) => Object.values(seeds).flat());
const floor = Math.floor(Math.min(...allLevels) / 25) * 25;
const ceiling = Math.ceil(Math.max(...allLevels) / 25) * 25;
const ticks = Array.from({length: (ceiling-floor)/25+1}, (_,i) => floor+i*25);
const x = (week: number) => 38 + 458 * week / 228;
const y = (level: number) => 169 - 155 * (level-floor) / (ceiling-floor);
function line(points: number[]) {
  return points.map((point,i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(point).toFixed(1)).join(" ");
}

export function SeedChart({ lang }: { lang: keyof typeof story }) {
  const es = lang === "es";
  const c = story[lang];
  const [version,setVersion] = useState("V3");
  const [protocol,setProtocol] = useState("zero_cash");
  const [seed,setSeed] = useState("");
  const values = histories[protocol+"_"+version];
  const metric = metrics.find(row => row.protocol === protocol && row.version === version)!;
  const setting = protocol === "zero_cash" ? c.zero : c.bil;
  const cashText = setting[0].toLowerCase() + setting.slice(1);
  const cap = metric.cap === null ? (es ? "Sin tope por activo." : "No asset cap.")
    : (es ? "Tope por activo del " : "Asset cap of ") + (metric.cap/100).toLocaleString(lang,{style:"percent"}) + ".";
  const pct = new Intl.NumberFormat(lang,{style:"percent",minimumFractionDigits:2,maximumFractionDigits:2});
  const volMean = pct.format(metric.pathVol), volSeed = pct.format(metric.seedVol);
  return <>
    <figure id="td3-seed-chart" className={s.chart} aria-labelledby="td3-seed-figure-title">
      <div className={s.chartTop}><span>{version} · {setting}</span><span>2022 — 2026</span></div>
      <h3 className={s.seedTitle} id="td3-seed-figure-title">{c.chart}</h3><p className={s.unit}>{c.chartUnit}</p>
      <div className={s.seedFilters}>
        <label>{es ? "Modelo TD3" : "TD3 model"}<select value={version} onChange={e=>setVersion(e.target.value)}>
          {versions.map(v=><option key={v} value={v}>{modelLabel(v,lang)}</option>)}</select></label>
        <label>{es ? "Efectivo" : "Cash"}<select value={protocol} onChange={e=>setProtocol(e.target.value)}>
          <option value="zero_cash">{c.zero}</option><option value="bil_cash">{c.bil}</option></select></label>
      </div>
      <svg viewBox="0 0 510 197" role="img" aria-label={c.chart + " · " + version + " · " + setting} className={s.plot}>
        {ticks.map(n => <g key={n}>
          <line x1="38" x2="496" y1={y(n)} y2={y(n)} stroke={n === 100 ? "#799390" : "#3c5655"} strokeDasharray={n === 100 ? "4 3" : undefined} />
          <text x="30" y={y(n)+4} textAnchor="end">{n}</text>
        </g>)}
        {Object.entries(values.seeds).map(([id, points]) => <path key={id} data-seed={id} d={line(points)} fill="none" stroke="#aad0c5" opacity={seed ? (id === seed ? 1 : 0.1) : 0.56} strokeWidth={id === seed ? 2 : 1.15} />)}
        <path d={line(values.meanPath)} fill="none" stroke="#ffcd83" strokeWidth="2.8" />
        {[[0,2022],[53,2023],[105,2024],[157,2025],[209,2026]].map(([i,year]) =>
          <text key={year} x={x(i)} y="191" textAnchor={i ? "middle" : "start"}>{year}</text>)}
      </svg>
      <div className={s.legend}><span>{c.runs}</span><span>{c.synthetic}</span></div>
      <div className={s.controls}>
        <label>{es ? "Semilla" : "Seed"} <select value={seed} onChange={e=>setSeed(e.target.value)}>
          <option value="">{es ? "Ver las diez" : "Show all ten"}</option>
          {Object.keys(values.seeds).map(id => <option key={id}>{id}</option>)}
        </select></label>
        <span aria-live="polite">{seed ? (es ? "Valor final " : "Ending value ") + values.seeds[seed].at(-1)?.toLocaleString(lang,{maximumFractionDigits:2}) : (es ? "228 semanas" : "228 weeks")}</span>
      </div>
      <figcaption>{es ? "Cada línea fina muestra una cartera desde una base de 100." : "Each thin line tracks one portfolio from a starting value of 100."} {cap}</figcaption>
    </figure>
    <p aria-live="polite">{es
      ? `Una caída en una cartera puede coincidir con una subida en otra. En ${version} con ${cashText}, esas diferencias se compensan en la línea gruesa, cuya volatilidad anual es del ${volMean}. Quien eligiera un solo entrenamiento seguiría una línea fina. Al medir cada línea por separado, la volatilidad media de las diez fue del ${volSeed}.`
      : `One portfolio can fall in a week when another rises. For ${version} with ${cashText}, those moves offset each other in the thick line, whose annual volatility is ${volMean}. Someone choosing a single run would follow one thin line. Measured separately, the ten lines averaged ${volSeed} annual volatility.`}</p>
  </>;
}
