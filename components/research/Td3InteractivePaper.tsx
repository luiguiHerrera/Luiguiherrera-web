import { td3Editorial } from "@/lib/research/td3-editorial";
import { formatEditorialDate } from "@/lib/editorial/dates";
import { story } from "./td3/story";
import { sources } from "./td3/sources";
import { PerformanceChart } from "./td3/PerformanceChart";
import { BootstrapChart } from "./td3/BootstrapChart";
import { TrainingBudget } from "./td3/TrainingBudget";
import { StudyCalendar } from "./td3/StudyCalendar";
import { AllocationChart } from "./td3/AllocationChart";
import { StrategyInventory } from "./td3/StudyUniverse";
import { VolatilityTable } from "./td3/VolatilityTable";
import { SeedChart } from "./td3/SeedChart";
import { RankedResults } from "./td3/RankedResults";
import { ResearchAppendix } from "./td3/ResearchAppendix";
import s from "./td3/edition.module.css";

export function Td3InteractivePaper({ lang }: { lang: keyof typeof story }) {
  const es = lang === "es";
  const c = story[lang];
  const meta = td3Editorial[lang];
  const questionId = es ? "pregunta" : "question";
  const dataId = es ? "datos" : "data";
  const seedsId = es ? "semillas" : "seeds";
  const resultsId = es ? "evidencia" : "evidence";
  const reviewId = es ? "pruebas" : "tests";
  const methodId = es ? "metodo" : "method";
  const number = (value: number, digits = 2) => value.toLocaleString(lang, {minimumFractionDigits: digits, maximumFractionDigits: digits});
  const contents = [[questionId,c.questionNav],[dataId,es ? "Las estrategias" : "The strategies"],["claims",c.datesNav],[seedsId,c.seedsNav],[resultsId,c.resultNav],[reviewId,c.reviewNav],[methodId,c.methodNav]];
  return (
    <article lang={lang} className={s.edition}>
      <header className={s.hero}>
        <div className={s.intro}>
          <p className={s.kicker}>{c.kicker}</p>
          <h1>{meta.headline}</h1>
          <p className={s.deck}>{c.deck}</p>
          <p className={s.by}><a href={es ? "/sobre-mi" : "/en/about"}>Luigui Herrera</a> · <time dateTime={meta.publishedAt}>{formatEditorialDate(meta.publishedAt, lang)}</time><br />{es ? "Revisión del " : "Revised "}<time dateTime={meta.modifiedAt}>{formatEditorialDate(meta.modifiedAt, lang)}</time></p>
        </div>
        <AllocationChart es={es} />
      </header>
      <nav className={s.nav} aria-label={es ? "Índice del estudio" : "Study contents"}>
        {contents.map(([id,label]) => <a key={id} href={"#" + id}>{label}</a>)}
      </nav>
      <div className={s.body}>
        <section className={s.section} id={questionId}>
          <div className={s.rail}>{c.questionNav}</div>
          <div className={s.copy}>
            <h2>{c.questionTitle}</h2><p>{c.design}</p><p>{c.cash}</p>
            <a className={s.thesisLink} href={sources.thesis}>{c.thesis}</a>
          </div>
        </section>
        <section className={s.section} id={dataId}>
          <div className={s.rail}>{es ? "Preparación de estrategias" : "Strategy preparation"}</div>
          <div className={s.copy}>
            <h2>{es ? "Cómo preparé la comparación" : "How I set up the comparison"}</h2>
            <p>{es ? "Organicé los precios por viernes y calculé rendimientos semanales. TD3 aprendía qué peso asignar a cada activo. Las otras carteras seguían reglas fijadas de antemano. A todas les apliqué los mismos costes por activo dentro de cada escenario." : "I aligned prices to Fridays and calculated weekly returns. TD3 learned how much to allocate to each asset. The other portfolios followed rules set in advance. All faced the same costs per asset within each cash setting."}</p>
            <StrategyInventory es={es} />
          </div>
        </section>
        <section className={s.section} id="claims">
          <div className={s.rail}>{es ? "Prueba fuera de muestra" : "Out-of-sample test"}</div>
          <div className={s.copy}><h2>{c.datesTitle}</h2><p>{c.datesText}</p>
            <StudyCalendar lang={lang} />
          </div>
        </section>
        <section className={s.section} id={seedsId}>
          <div className={s.rail}>{es ? "Riesgo por entrenamiento" : "Risk across training runs"}</div>
          <div className={s.copy}><h2>{c.seedsTitle}</h2><p>{c.seedsText}</p>
            <SeedChart lang={lang} />
            <VolatilityTable lang={lang} />
          </div>
        </section>
        <section className={s.section} id={resultsId}>
          <div className={s.rail}>{c.resultNav}</div>
          <div id="conclusion" className={s.copy}><h2>{c.finalTitle}</h2><p>{c.finalText}</p>
            <RankedResults lang={lang} />
            <PerformanceChart lang={lang} />
          </div>
        </section>
        <section className={s.section} id={reviewId}>
          <div className={s.rail}>{es ? "Prueba estadística · Bootstrap" : "Statistical test · Bootstrap"}</div>
          <div className={s.copy}><h2>{c.pairTitle}</h2><p>{c.pairIntro}</p>
            <BootstrapChart lang={lang} sourceHref={sources.tests} />
          </div>
        </section>
        <section className={s.section} id="td3-white-reality-check" aria-labelledby="td3-wrc-title">
          <div className={s.rail}>White Reality Check</div>
          <div className={s.copy}>
            <h2 id="td3-wrc-title">{c.whiteTitle}</h2><p>{c.whiteIntro}</p><p>{c.pMeaning}</p>
            <table className={s.table}>
              <caption>{es ? "¿Superó el conjunto de TD3 a Trend SPY/CASH?" : "Did the TD3 models outperform Trend SPY/CASH?"}</caption>
              <thead><tr>{[es ? "Escenario" : "Cash setting", es ? "Candidatos" : "Candidates", "P Value"].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
              <tbody>{[[c.zero,0.7136431784107946],[c.bil,0.6766616691654173]].map(([cash,p]) =>
                <tr key={cash}><th scope="row">{cash}</th><td>5</td><td>{number(Number(p),4)}</td></tr>)}</tbody>
            </table>
            <p className={s.note}>{c.whiteNote} {es ? "Se usaron 2.000 remuestreos centrados en bloques de ocho semanas." : "The test used 2,000 centered resamples in eight-week blocks."} <a href={sources.tests}>{es ? "Valores originales (CSV)" : "Original values (CSV)"}</a></p>
          </div>
        </section>
        <TrainingBudget es={es} />
        <section id={methodId} className={s.section}>
          <div className={s.rail}>{c.methodNav}</div>
          <div className={s.copy} id={es ? "apendice" : "appendix"}><ResearchAppendix lang={lang} /></div>
        </section>
      </div>
    </article>
  );
}
