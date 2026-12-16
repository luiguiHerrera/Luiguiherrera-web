import { SortableRanking } from "./SortableRanking";
import { MandateRanking } from "./MandateRanking";
import { StrategyName } from "./StrategyName";
import { story } from "./story";
import { sources } from "./sources";
import s from "./edition.module.css";

import { protocols, sharpeLeaders } from "./leaders";
// IDs and unrounded values come from sources.rankings, sorted by its rank_sharpe column.
export function RankedResults({lang}: {lang: keyof typeof story}) {
  const es = lang === "es";
  const c = story[lang];
  const ratio = new Intl.NumberFormat(lang, {minimumFractionDigits: 4, maximumFractionDigits: 4});
  return <>
    <table id="td3-seed-ranking" className={s.table}>
      <caption>{c.ranking}</caption>
      <thead><tr>{[c.policy, c.place, c.sharpe].map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
      {protocols.map(protocol => {
        const {td3,rule} = sharpeLeaders(protocol);
        return <tbody key={protocol}>
        <tr><th colSpan={3} scope="rowgroup" className={s.group}>
          {protocol === "zero_cash" ? c.zero : (
            <a href="#td3-bil-close" role="doc-noteref" aria-label={c.bil + ". " + c.closeNoteLabel}>{c.bil}<sup>*</sup></a>
          )}
        </th></tr>
        {[rule,td3].map(row =>
          <tr key={row.id}><th scope="row"><StrategyName id={row.id} lang={lang} /></th>
            <td>{row.rank}</td><td>{ratio.format(row.sharpe)}</td></tr>)}
      </tbody>;
      })}
    </table>
    <p className={s.note}>{c.explanation}</p>
    <div className={s.allResults}>
      {protocols.map(protocol => {
        const cash = protocol === "zero_cash" ? c.zero : c.bil;
        return <details key={protocol} id={"td3-ranking-" + protocol} className={s.detail}>
          <summary>{es ? "Todas las estrategias con " + cash : "All strategies with " + cash[0].toLowerCase() + cash.slice(1)}</summary>
          <SortableRanking lang={lang} protocol={protocol} />
          <p className={s.note}>{es ? "Los puestos usan las cifras antes de redondear." : "Ranks use the figures before rounding."} <a href={sources.rankings}>{es ? "Tabla original (CSV)" : "Original table (CSV)"}</a></p>
        </details>;
      })}
    </div>
    <p>{c.mandateFinding}</p>
    <aside className={s.mandateFormula} id="td3-mandate-formula" aria-labelledby="td3-formula-title">
      <h3 id="td3-formula-title">{es ? "Cómo calculé la puntuación de mandato" : "How I calculated the mandate score"}</h3>
      <p>{es ? "Partí de la puntuación robusta de cada cartera (R). Para penalizar su peor caída, tomé la magnitud del drawdown máximo (D) como fracción positiva." : "I started with each portfolio’s robust score (R). To penalize its worst decline, I expressed the size of its maximum drawdown (D) as a positive fraction."}</p>
      <dl className={s.formulaCases}>
        <div><dt>{es ? "Hasta el 30 % de caída" : "Drawdown up to 30%"}</dt>
          <dd><var>M</var> = <var>R</var> × (1 − <var>D</var> / (1 − <var>D</var>))</dd></div>
        <div><dt>{es ? "Más del 30 % de caída" : "Drawdown over 30%"}</dt><dd><var>M</var> = 0</dd></div>
      </dl>
      <p>{es ? "Una caída del 20 % exige ganar un 25 % para recuperar el máximo anterior. En ese caso, la cartera conserva el 75 % de su puntuación robusta." : "A 20% drawdown takes a 25% gain to recover the previous peak. The portfolio therefore keeps 75% of its robust score."}</p>
      <details className={s.formulaDetail}>
        <summary>{es ? "Qué entra en la puntuación robusta" : "What goes into the robust score"}</summary>
        <p>{es ? "R combina seis componentes. El Sharpe deflactado pesa un 30 %, Sortino un 20 %, Calmar un 20 %, drawdown un 15 %, estabilidad un 10 % y disciplina de la cartera un 5 %. Cada componente se expresa en una escala de 0 a 1." : "R combines six components. Deflated Sharpe carries 30%, Sortino 20%, Calmar 20%, drawdown 15%, stability 10% and portfolio discipline 5%. Each component is scored on a scale from 0 to 1."}</p>
        <div className={s.references}><a href={sources.mandateFormula}>{es ? "Cálculo del mandato" : "Mandate calculation"}</a><a href={sources.robustWeights}>{es ? "Pesos del índice robusto" : "Robust score weights"}</a></div>
      </details>
    </aside>
    <MandateRanking lang={lang} />
  </>;
}
