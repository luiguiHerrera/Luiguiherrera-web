"use client";

import { modelLabel } from "./models";
import { useState } from "react";
import rows from "./seed-volatility.json";
import { story } from "./story";
import s from "./edition.module.css";

type Column = "version" | "pathVol" | "seedVol";
export function VolatilityTable({lang}: {lang: keyof typeof story}) {
  const c = story[lang];
  const es = lang === "es";
  const [column,setColumn] = useState<Column>("pathVol");
  const [ascending,setAscending] = useState(false);
  const [expanded,setExpanded] = useState(false);
  const columns = [["version",c.candidate],["pathVol",c.volPath],["seedVol",c.volSeed]] as const;
  const ordered = [...rows].sort((a,b) => {
    const diff = column === "version" ? a.version.localeCompare(b.version) : a[column]-b[column];
    return (ascending ? diff : -diff) || b.protocol.localeCompare(a.protocol);
  });
  const percent = new Intl.NumberFormat(lang,{style:"percent", minimumFractionDigits:2, maximumFractionDigits:2});
  function sort(next: Column) {
    setAscending(next === column ? !ascending : next === "version");
    setColumn(next);
  }
  return <div className={s.volBlock}>
    <table className={s.table} id="td3-volatility-table">
      <caption>{c.vols}</caption>
      <thead><tr>{columns.map(([key,label]) =>
        <th key={key} scope="col" aria-sort={key === column ? (ascending ? "ascending" : "descending") : undefined}>
          <button type="button" onClick={()=>sort(key)}>{label} <span aria-hidden="true">{key === column ? (ascending ? "↑" : "↓") : "↕"}</span></button>
        </th>)}</tr></thead>
      <tbody>{ordered.slice(0,expanded ? ordered.length : 4).map((row,i)=>{
        const peek = !expanded && i === 3;
        return <tr key={row.version+row.protocol} className={peek ? s.peekRow : undefined} aria-hidden={peek || undefined}>
          <th scope="row"><div>{modelLabel(row.version,lang)}<small>{row.protocol === "zero_cash" ? c.zero : c.bil}</small></div></th>
          <td><div>{percent.format(row.pathVol)}</div></td><td><div>{percent.format(row.seedVol)}</div></td>
        </tr>;
      })}</tbody>
    </table>
    <button className={s.expandVol} type="button" aria-controls="td3-volatility-table" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      {expanded ? (es ? "Ver solo tres filas" : "Show just three rows") : (es ? "Ver las diez carteras TD3" : "Show all ten TD3 portfolios")} <span aria-hidden="true">{expanded ? "−" : "+"}</span>
    </button>
  </div>;
}
