import s from "./edition.module.css";

// ranking/named_statistical_reference.csv: lower_5pct_delta and upper_95pct_delta.
// Both rows use trend_spy_cash_12p and the historical CAGR / annualized volatility ratio.
const comparisons = [
  { policy: "V3", protocol: "zero_cash", low: -0.6011003083777723, high: 0.9767249637812804 },
  { policy: "V7", protocol: "bil_cash", low: -0.7171659783381924, high: 0.9963327447686308 },
];
export function BootstrapChart({ lang, sourceHref }: { lang: "es" | "en"; sourceHref: string }) {
  const es = lang === "es";
  const num = new Intl.NumberFormat(lang, {minimumFractionDigits: 4, maximumFractionDigits: 4, signDisplay: "always"});
  return (
    <figure id="td3-bootstrap" className={s.intervals} aria-labelledby="td3-uncertainty">
      <div className={s.kicker}>{es ? "Diagnóstico histórico · Bootstrap pareado" : "Historical diagnostic · Paired bootstrap"}</div>
      <h3 id="td3-uncertainty">{es ? "Ambos rangos incluyen el cero" : "Both ranges include zero"}</h3>
      <div className={s.direction}><span>{es ? "Favorece a Tendencia" : "Favors Trend"}</span><span>{es ? "Favorece a TD3" : "Favors TD3"}</span></div>
      {comparisons.map(({policy, protocol, low, high}) => <div id={"td3-bootstrap-" + protocol} className={s.intervalRow} key={protocol}>
        <div className={s.intervalLabel}>
          <b>{policy} · {protocol === "bil_cash" ? "BIL" : es ? "Efectivo al 0 %" : "Zero-yield cash"}</b>
          <span>{num.format(low)} {es ? "a" : "to"} {num.format(high)}</span>
        </div>
        <div className={s.intervalTrack} aria-hidden="true">
          <span style={{left: (low + 1) * 50 + "%", width: (high - low) * 50 + "%"}} />
        </div>
      </div>)}
      <div className={s.intervalAxis} aria-hidden="true"><span>−1</span><span>0</span><span>+1</span></div>
      <figcaption>
        {es
          ? "La curva sintética promedia cada viernes los rendimientos netos de diez carteras TD3. Ninguna cartera del estudio siguió esa trayectoria. Para TD3 y Tendencia se dividió el crecimiento anual compuesto por la volatilidad anualizada. Las barras muestran los percentiles 5 y 95 de la diferencia (TD3 menos Tendencia) en 1.000 remuestreos pareados por bloques de 12 semanas."
          : "The ten TD3 runs’ net returns were averaged each Friday to form a synthetic diagnostic path. It describes an average across portfolios. None of the portfolios traded that path. For each strategy, compound annual growth was divided by annualized volatility. The bars show the 5th and 95th percentiles of the TD3 ratio minus the Trend ratio across 1,000 paired resamples in 12-week blocks."}
        <a className={s.thesisLink} href={sourceHref}>{es ? "Filas y cifras del bootstrap (CSV)" : "Bootstrap rows and figures (CSV)"}</a>
      </figcaption>
    </figure>
  );
}
