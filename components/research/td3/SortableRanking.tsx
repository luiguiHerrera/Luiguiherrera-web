"use client";

import { useState } from "react";
import rankings from "./rankings.json";
import { StrategyName } from "./StrategyName";
import type { CashProtocol } from "./leaders";
import s from "./edition.module.css";

type Metric = "sharpe" | "annualReturn" | "volatility" | "mandateScore" | "drawdown";
type Props = {lang: "es" | "en"; protocol: CashProtocol; mandate?: boolean};

export function SortableRanking({lang,protocol,mandate = false}: Props) {
  const es = lang === "es";
  const columns: [Metric,string][] = mandate ? [
    ["mandateScore", es ? "Puntuación" : "Score"],
    ["drawdown", "Drawdown"],
  ] : [
    ["sharpe","Sharpe"],
    ["annualReturn",es ? "Rentab. anual" : "Annual return"],
    ["volatility",es ? "Vol. anual" : "Annual vol."],
  ];
  const [sort,setSort] = useState<{metric:Metric; ascending:boolean}>({metric:mandate ? "mandateScore" : "sharpe",ascending:false});
  const ordered = [...rankings[protocol]].sort((a,b) => {
    const difference = a[sort.metric]-b[sort.metric];
    return (sort.ascending ? difference : -difference) || a.rank-b.rank;
  });
  const ratio = new Intl.NumberFormat(lang,{minimumFractionDigits:4,maximumFractionDigits:4});
  const percent = new Intl.NumberFormat(lang,{style:"percent",minimumFractionDigits:2,maximumFractionDigits:2});
  const setting = protocol === "zero_cash" ? (es ? "efectivo al 0 %" : "zero-yield cash") : (es ? "efectivo en BIL" : "cash in BIL");
  const rankLabel = mandate ? (es ? "Puesto por mandato y cartera" : "Mandate rank and portfolio") : (es ? "Puesto por Sharpe y cartera" : "Sharpe rank and portfolio");
  return <table className={s.fullRanking} data-mandate={mandate ? protocol : undefined}>
    <caption>{es ? "Ordena las 19 carteras por columna" : "Sort the 19 portfolios by column"} · {setting}</caption>
    <thead><tr><th scope="col">{rankLabel}</th>
      {columns.map(([metric,label])=><th key={metric} scope="col" aria-sort={sort.metric===metric ? (sort.ascending ? "ascending" : "descending") : undefined}>
        <button type="button" onClick={()=>setSort({metric,ascending:sort.metric===metric && !sort.ascending})}>
          {label} <span aria-hidden="true">{sort.metric===metric ? (sort.ascending ? "↑" : "↓") : "↕"}</span>
        </button>
      </th>)}</tr></thead>
    <tbody>{ordered.map(row=><tr key={row.id} data-strategy={row.id}>
      <th scope="row"><span className={s.rankNumber}>{mandate ? row.mandateRank : row.rank}</span><span><StrategyName id={row.id} lang={lang} /></span></th>
      {columns.map(([metric])=><td key={metric}>{(metric === "sharpe" || metric === "mandateScore" ? ratio : percent).format(row[metric])}</td>)}
    </tr>)}</tbody>
  </table>;
}
