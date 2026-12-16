import { story } from "./story";
import { TrainingDiagram } from "./TrainingDiagram";
import { sources } from "./sources";
import s from "./edition.module.css";

const decisions = [
  {
    title: ["Usé solo lo que se sabía al invertir", "I used only information available when investing"],
    code: "returns = build_returns_dataset(config_path)\nraw_features = build_configured_features(returns, config)\nfeatures_available_before_return = raw_features.shift(1).dropna()\n\ntrain_returns, train_features = slice_dataset_by_date(\n    returns,\n    features_available_before_return,\n    fold[\"train_start\"],\n    fold[\"train_end\"],\n)",
    why: ["Las señales se retrasan una semana. El modelo decide con la información disponible hasta el viernes anterior.", "Signals are lagged by one week. The model decides using information available through the previous Friday."],
    file: "walk_forward_split.py",
  },
  {
    title: ["Cobré el coste de cada operación", "I charged each trade its cost"],
    code: "asset_turnover = np.abs(weights - self.previous_weights)\nturnover = float(np.sum(asset_turnover))\ntransaction_cost_result = self._compute_transaction_cost(asset_turnover, turnover)\nrealized_transaction_cost = transaction_cost_result[\"transaction_cost\"]\nportfolio_return = float(np.dot(weights, period_returns))\nfinancial_net_return = portfolio_return - realized_transaction_cost\nnew_portfolio_value = self.portfolio_value * (1.0 + financial_net_return)",
    why: ["Cambiar los pesos de los activos del portafolio cuesta dinero. El coste aplicado depende del activo y del importe negociado. Para el efectivo es cero en el primer escenario y dos puntos básicos en BIL.", "Changing the weights of the portfolio’s assets costs money. The charge depends on the asset and the amount traded. Cash trades cost zero in the first setting and two basis points for BIL."],
    file: "portfolio_env.py",
  },
  {
    title: ["Medí primero cada cartera", "I measured each portfolio first"],
    code: "result = dict(average_path_metrics)\nfor metric in BASE_METRIC_COLUMNS:\n    result[metric] = float(pd.to_numeric(seed_metrics[metric], errors=\"raise\").mean())",
    why: ["Cada semilla aporta una historia de 228 viernes al unir sus cuatro tramos de prueba. Esta línea promedia las diez métricas ya calculadas. Así se conserva el riesgo que experimentó cada cartera.", "Joining the four test periods gives each seed a history of 228 Fridays. This line averages the ten metrics already computed, preserving the risk each portfolio experienced."],
    file: "paper_seed_aggregated_comparison.py",
  },
] as const;

const training = [
  {
    title: ["Cómo elegía los pesos", "How it chose the weights"],
    why: ["Programé una red en PyTorch, el actor, que recibía las señales disponibles y proponía cinco pesos. La función softmax los convertía en proporciones positivas que sumaban uno. Después se aplicaba el tope por activo del candidato.", "I built a PyTorch network, the actor, that took the available signals and proposed five weights. Softmax converted them to positive proportions that added up to one. The candidate’s asset cap was then enforced."],
    file: "actor.py", href: sources.actor, code: "logits = self.network(state)\n\nreturn torch.softmax(logits / self.softmax_temperature, dim=-1)",
  },
  {
    title: ["Cómo evaluaba una decisión", "How it evaluated a decision"],
    why: ["Dos redes, los críticos, estimaban la recompensa futura de la asignación. Para entrenarlas tomé la menor de sus dos estimaciones. Así limitaba el efecto de una previsión demasiado optimista. El actor ajustaba sus pesos con menor frecuencia.", "Two networks, the critics, estimated the future reward of an allocation. I used the lower estimate to build their training target, limiting the influence of an overly optimistic forecast. The actor updated less often."],
    file: "td3_agent.py", href: sources.critics, code: "target_q1 = self.critic_1_target(next_states, target_actions)\ntarget_q2 = self.critic_2_target(next_states, target_actions)\ntarget_q = torch.min(target_q1, target_q2)\ntarget_q = rewards + self.gamma * (1.0 - dones) * target_q",
  },
  {
    title: ["Qué significaba un episodio", "What one episode meant"],
    why: ["Cada episodio recorría las semanas del tramo de entrenamiento. Guardé las decisiones, las recompensas y las observaciones siguientes en una memoria. El modelo aprendía con pequeñas muestras de esa memoria.", "One episode ran through the weeks of the training window. I stored decisions, rewards and subsequent observations in a replay buffer. The model learned from small batches drawn from that buffer."],
    file: "train_td3.py", href: sources.learning, code: "if len(replay_buffer) >= td3_config[\"batch_size\"]:\n    batch = replay_buffer.sample(td3_config[\"batch_size\"])\n    latest_losses = agent.train_step(batch)",
  },
] as const;

const reading = [
  { title: ["La pregunta de partida", "The original question"], links: [
    {href: sources.article2024, title: ["Jiang, Olmo y Atwi · 2024", "Jiang, Olmo and Atwi · 2024"], note: ["Deep reinforcement learning for portfolio selection. Tabla 2, Sharpe de 1,19 en la cartera de acciones.", "Deep reinforcement learning for portfolio selection. Table 2 reports a Sharpe of 1.19 for the stock portfolio."]},
    {href: sources.article2025, title: ["Jiang, Olmo y Atwi · 2025", "Jiang, Olmo and Atwi · 2025"], note: ["High-dimensional multi-period portfolio allocation using deep reinforcement learning. Horizonte de inversión y costes de operar.", "High-dimensional multi-period portfolio allocation using deep reinforcement learning. Investment horizon and trading costs."]},
  ]},
  { title: ["Documentos del estudio", "Study documents"], links: [
    {href: sources.thesis, title: ["Mi trabajo de fin de máster (PDF)", "My master’s thesis (PDF)"], note: ["Pregunta original, siete diseños y criterios de evaluación.", "Original question, seven designs and evaluation criteria."]},
    {href: sources.paper, title: ["Manuscrito del estudio (PDF)", "Study manuscript (PDF)"], note: ["Resultados por semilla, pruebas estadísticas y calendario de los cuatro tramos.", "Per-seed results, statistical tests and dates of all four folds."]},
  ]},
  { title: ["Para comprobar las cifras", "Check the numbers"], links: [
    {href: sources.rankings, title: ["Clasificación completa (CSV)", "Complete ranking (CSV)"], note: ["19 estrategias por escenario, con rentabilidad, volatilidad y Sharpe.", "19 strategies in each setting, with returns, volatility and Sharpe."]},
    {href: sources.tests, title: ["Bootstrap y prueba de White (CSV)", "Bootstrap and White’s test (CSV)"], note: ["Candidatos, signo de las diferencias, percentiles y P Values.", "Candidates, direction of differences, percentiles and P Values."]},
    {href: sources.volatility, title: ["Volatilidad por candidato (CSV)", "Volatility by candidate (CSV)"], note: ["Curva media y volatilidad media de los diez entrenamientos de cada modelo.", "Mean-path volatility and average volatility across ten runs of each model."]},
    {href: sources.weeklyWeights, title: ["Pesos de la portada (CSV)", "Opening chart weights (CSV)"], note: ["V3 con efectivo al 0 %, tope del 70 % y semilla 42. Una fila por viernes.", "V3 with zero-yield cash, a 70% cap and seed 42. One row per Friday in that series."]},
    {href: sources.signalRules, title: ["Las cuatro reglas de señales", "The four signal rules"], note: ["Selección de activos y ventanas de doce semanas en Python.", "Asset selection and twelve-week lookbacks in Python."]},
    {href: sources.histories, title: ["Series semanales", "Weekly histories"], note: ["Trayectorias de las semillas, de las reglas y del promedio sintético.", "Seed histories, rule-based histories and synthetic mean paths."]},
    {href: sources.formulas, title: ["Definiciones de las métricas (JSON)", "Metric definitions (JSON)"], note: ["Fórmulas, orden de cálculo y tratamiento del efectivo.", "Formulas, order of calculation and treatment of cash."]},
  ]},
] as const;

export function ResearchAppendix({lang}: {lang: keyof typeof story}) {
  const es = lang === "es";
  const n = es ? 0 : 1;
  const c = story[lang];
  return <>
    <details className={s.detail}>
      <summary>{c.method}</summary>
      <p>{es ? "TD3 elegía cada semana qué parte de la cartera asignar a cada activo, sin posiciones cortas. Para cada escenario de efectivo probé cinco familias de señales, cuatro límites por activo (50 %, 70 %, 80 % o sin tope), diez semillas y cuatro tramos. Las 800 historias recorren un mismo mercado. V2 (referencia) y V6 (indicadores de puntuación financiera) figuran en el registro del TFM y quedaron fuera de esta comparación final." : "TD3 chose long-only portfolio weights each week. In each cash setting I tested five signal families, four asset caps (50%, 70%, 80% or uncapped), ten seeds and four folds. Those 800 histories share one market. V2 (reference design) and V6 (financial scores) were recorded in the thesis and left out of the final comparison."}</p>
      <table className={s.table}>
        <caption>{es ? "Cuándo se entrenó y evaluó cada modelo" : "When each model was trained and tested"}</caption>
        <thead><tr>{(es ? ["Tramo","Entrenamiento","Validación","Prueba"] : ["Fold","Training","Validation","Test"]).map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{[2020,2021,2022,2023].map((last,i) => <tr key={last}><th scope="row">{i+1}</th><td>2015–{last}</td><td>{last+1}</td><td>{i===3 ? (es ? "2025–15 may 2026" : "2025–15 May 2026") : last+2}</td></tr>)}</tbody>
      </table>
      <p className={s.note}>{es ? "El inicio previsto para entrenar fue el 3 de abril de 2015. Algunas señales necesitaron más historial para dar su primer valor." : "The nominal training start was 3 April 2015. Some signals needed more history to produce their first usable value."} <a href={sources.folds}>{es ? "Fechas exactas" : "Exact dates"}</a></p>
      {decisions.map(item => <div key={item.file} className={s.codeChoice}>
        <h3>{item.title[n]}</h3><p>{item.why[n]}</p>
        <details className={s.snippet}><summary>{es ? "Ver fragmento de código" : "View code excerpt"}</summary>
          <small>{item.file}</small><pre><code>{item.code}</code></pre>
        </details>
      </div>)}
    </details>
    <details id="td3-training" className={s.detail}>
      <summary>{es ? "Cómo construí y entrené TD3" : "How I built and trained TD3"}</summary>
      <TrainingDiagram es={es} />
      {training.map(step => <div key={step.file} className={s.codeChoice}>
        <h3>{step.title[n]}</h3><p>{step.why[n]}</p>
        <details className={s.snippet}><summary>{es ? "Ver fragmento de código" : "View code excerpt"}</summary>
          <small>{step.file}</small><pre><code>{step.code}</code></pre>
          <a className={s.thesisLink} href={step.href}>{es ? "Archivo original" : "Original source"}</a>
        </details>
      </div>)}
      <p className={s.note}>{es ? "El protocolo cuenta episodios. El estudio no documenta los minutos por corrida." : "The protocol counts episodes. Elapsed minutes per run are unavailable."} <a href="#td3-training-budget">{es ? "Ver la prueba de 60 episodios" : "See the 60-episode test"}</a></p>
    </details>
    <details className={s.detail}><summary>{c.limitations}</summary><p>{c.limitText}</p></details>
    <h2 className={s.sourceTitle}>{c.sources}</h2>
    {reading.map(group => <section key={group.title[n]} className={s.sourceGroup}>
      <h3>{group.title[n]}</h3>
      <ul>{group.links.map(ref => <li key={ref.href}><a href={ref.href}>{ref.title[n]} <span aria-hidden="true">↗</span></a><p>{ref.note[n]}</p></li>)}</ul>
    </section>)}
    <div className={s.references}><a href={sources.repo}>{es ? "Repositorio del estudio" : "Study repository"}</a><a href={sources.alignment}>{es ? "Auditoría del calendario" : "Calendar audit"}</a></div>
    <p id="td3-bil-close" className={s.note} role="note" tabIndex={-1}>
      <span aria-hidden="true">* </span>{es
        ? "En el escenario BIL, la semana del 15 de mayo de 2026 se calculó hasta el jueves 14, el último cierre disponible en la serie que usé al preparar el TFM. Para el escenario con efectivo al 0 % usé el cierre del viernes 15."
        : "For the week ending Friday 15 May 2026, the BIL scenario used prices through Thursday 14 May, the last close available in the data I used for my master’s thesis. The zero-yield cash scenario used Friday’s close."}
    </p>
  </>;
}
