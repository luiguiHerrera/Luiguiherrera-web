import s from "./edition.module.css";

const rules = [
  ["Trend SPY/CASH","Si el S&P 500 ganó en las doce semanas anteriores, invierte todo en SPY la semana siguiente. Si quedó igual o perdió, pasa a efectivo.","If the S&P 500 gained over the preceding twelve weeks, hold SPY for the next week. Otherwise hold cash."],
  ["Defensiva","Con SPY al alza en esas doce semanas, mantiene SPY. Cuando el rendimiento es cero o negativo, elige el que más rindió entre bonos (TLT), oro (GLD) y efectivo.","Hold SPY after a positive twelve-week return. Otherwise select the best performer among Treasuries (TLT), gold (GLD) and cash."],
  ["Momentum","Cada semana compara los cinco activos, incluido el efectivo, e invierte todo en el que más rindió en las doce semanas anteriores.","Each week compare all five assets, including cash, and hold the one with the highest return over the preceding twelve weeks."],
  ["Momentum ajustado por riesgo","Divide la rentabilidad de esas doce semanas por la volatilidad semanal de cada activo. Elige el cociente más alto entre los activos con volatilidad suficiente para calcularlo.","Divide each asset’s twelve-week return by its weekly volatility over that window. Hold the asset with the highest ratio among those with sufficient volatility to compute it."],
] as const;
const englishNames = ["Trend SPY/CASH","Defensive risk-off","Momentum","Risk-adjusted momentum"];

function SignalRules({es}: {es:boolean}) {
  return <div className={s.ruleList}>{rules.map(([name,spanish,english],i) =>
    <details key={name}><summary>{es ? name : englishNames[i]}</summary>
      <p>{es ? spanish : english}</p>
    </details>)}</div>;
}

export function StrategyInventory({es}: {es:boolean}) {
  const groups = es ? [
    ["TD3 · 5 versiones","V3 macroeconómica, V4 con volatilidad GARCH, V5 sin indicadores de volatilidad, V7 macro y GARCH, V8 con volatilidad EWMA y GARCH."],
    ["Reglas · 4 de compra y tenencia","Comprar y mantener SPY, TLT, GLD o bitcoin por separado."],
    ["Reglas · 3 de pesos fijos","Pesos iguales con efectivo, pesos iguales sin efectivo y cartera 60/40 de acciones y bonos."],
    ["Reglas · 4 de señales",null],
    ["Reglas · 3 de riesgo","Markowitz sin posiciones cortas, mínima varianza y pesos por volatilidad inversa."],
  ] : [
    ["TD3 · 5 versions","V3 macro, V4 with GARCH volatility, V5 without volatility indicators, V7 macro and GARCH, V8 with EWMA and GARCH volatility."],
    ["Rules · 4 buy-and-hold","Buy and hold one asset for the entire period (SPY, TLT, GLD or bitcoin)."],
    ["Rules · 3 fixed-weight","Equal weights with cash, equal weights without cash, and a 60/40 stock and bond portfolio."],
    ["Rules · 4 signal-based",null],
    ["Rules · 3 risk-based","Long-only Markowitz, minimum variance and inverse-volatility weights."],
  ];
  return <table className={s.inventory}>
    <caption>{es ? "Las 19 estrategias de la prueba" : "The 19 strategies in the test"}</caption>
    <thead><tr><th scope="col">{es ? "Familia" : "Family"}</th><th scope="col">{es ? "Estrategias" : "Strategies"}</th></tr></thead>
    <tbody>{groups.map(([group,members])=><tr key={group}><th scope="row">{group}</th><td>{members ?? <SignalRules es={es} />}</td></tr>)}</tbody>
  </table>;
}
