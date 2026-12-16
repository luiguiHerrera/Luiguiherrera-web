import { SortableRanking } from "./SortableRanking";
import { protocols } from "./leaders";
import { sources } from "./sources";
import s from "./edition.module.css";

export function MandateRanking({lang}: {lang: "es" | "en"}) {
  const es = lang === "es";
  return <div className={s.allResults}><details id="td3-mandate-ranking" className={s.detail}>
    <summary>{es ? "Puntuación de mandato y drawdown por cartera" : "Mandate score and maximum drawdown by portfolio"}</summary>
    <p className={s.note}>{es ? "El drawdown de la tabla es la mayor pérdida desde un máximo anterior. Para cada TD3 medí esa caída en cada semilla y promedié las diez. Para cada regla medí su única trayectoria. Una caída superior al 30 % deja la puntuación en cero. Los empates comparten puesto." : "Maximum drawdown is the largest loss from a previous peak. For each TD3 I measured it per seed and averaged the ten drawdowns. For each rule I measured its single path. A loss deeper than 30% sets the mandate score to zero. Ties share a rank."}</p>
    {protocols.map(protocol=><SortableRanking key={protocol} lang={lang} protocol={protocol} mandate />)}
    <p className={s.note}><a href={sources.rankings}>{es ? "Puntuaciones y caídas originales (CSV)" : "Original scores and drawdowns (CSV)"}</a></p>
  </details></div>;
}
