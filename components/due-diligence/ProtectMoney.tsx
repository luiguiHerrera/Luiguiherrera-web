"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { checkCopy, local, type Bilingual } from "@/lib/due-diligence/check-copy";
import { downloadReport } from "@/lib/due-diligence/export";
import { fraudPatterns, incidentCases, mifidTopics, responseSteps } from "@/lib/due-diligence/guides";
import {
  canConfirmMissingAuthorization, canMarkNA, dimensions, initialContext, jurisdictions,
  products, retainApplicable, review, selectProduct, servicesFor, setAnswer, states,
  type Answers, type ApplicableCheck, type CheckId, type Context, type Dimension, type Locale, type State,
} from "@/lib/due-diligence/model";
import { reviewSources, sourceGroups, sourceLink, type SourceId } from "@/lib/due-diligence/sources";
import {
  absentAuthorization, dimensionNames, independent, jurisdictionNames, limits, localAuthority, noCustody,
  productNames, registerNote, reportLabels, serviceNames, stateNames, stateTotals,
} from "@/lib/due-diligence/ui-copy";
import styles from "./ProtectMoney.module.css";

type Mode = "review" | "act";
type Copy = (es: string, en: string) => string;

function focusWorkspace(title: HTMLHeadingElement | null) {
  title?.focus({ preventScroll: true });
  title?.scrollIntoView({ block: "start" });
}

function Sources({ ids, locale }: { ids: readonly SourceId[]; locale: Locale }) {
  return <ul className={styles.sources}>{ids.map(id => {
    const source = sourceLink(id, locale);
    return <li key={id}><a href={source.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
      {source.label} <span aria-hidden="true">↗</span><span className={styles.srOnly}>{locale === "es" ? " (se abre en una pestaña nueva)" : " (opens in a new tab)"}</span>
    </a></li>;
  })}</ul>;
}

function CheckRow({ check, context, answers, locale, onAnswer }: {
  check: ApplicableCheck;
  context: Context;
  answers: Answers;
  locale: Locale;
  onAnswer: (id: CheckId, state: State, basis?: "independent") => void;
}) {
  const copy = checkCopy(check.id, locale, context);
  const answer = answers[check.id];
  const state = answer?.state ?? "pending";
  const specialAuthorization = check.id === "authorization" && state === "discrepancy";
  const allowEvidence = state === "checked" || (state === "discrepancy" && (!specialAuthorization || canConfirmMissingAuthorization(context)));
  const checkId = `dd-check-${check.id}`;
  return (
    <div className={styles.check} data-check={check.id} data-state={state}>
      <label className={styles.checkName} htmlFor={checkId}>{copy.title}</label>
      <select id={checkId} value={state} onChange={event => onAnswer(check.id, event.currentTarget.value as State)}>
        {states.filter(status => status !== "na" || canMarkNA(check, context)).map(status => (
          <option key={status} value={status}>{local(stateNames[status], locale)}</option>
        ))}
      </select>
      <details className={styles.checkNote}>
        <summary>{locale === "es" ? "Cómo comprobar" : "How to check"}</summary>
        <p>{copy.explanation}</p>
        {state === "pending" && !check.priority && <p>{copy.action}</p>}
      </details>
      {state === "na" && <p className={styles.checkNote}>{local(noCustody, locale)}</p>}
      {allowEvidence && (
        <label className={styles.evidence}>
          <input type="checkbox" checked={answer?.basis === "independent"} onChange={event =>
            onAnswer(check.id, state, event.currentTarget.checked ? "independent" : undefined)} />
          {local(specialAuthorization ? absentAuthorization : independent, locale)}
        </label>
      )}
    </div>
  );
}

type ReviewResult = ReturnType<typeof review>;

function Findings({ ids, context, locale }: { ids: CheckId[]; context: Context; locale: Locale }) {
  return <ul className={styles.findings}>{ids.map(id => {
    const { title, action } = checkCopy(id, locale, context);
    return <li key={id}><strong>{title}</strong><p>{action}</p></li>;
  })}</ul>;
}

function Segments({ group }: { group: Record<State, number> }) {
  return (
    <span className={styles.bar} aria-hidden="true">
      {states.filter(state => group[state] > 0).map(state => (
        <span key={state} data-tone={state} style={{ flexGrow: group[state] }} />
      ))}
    </span>
  );
}

function ReviewReport({ context, answers, result, locale, t }: {
  context: Context; answers: Answers; result: ReviewResult; locale: Locale; t: Copy;
}) {
  const [expanded, setExpanded] = useState(false);
  const report = useRef<HTMLElement>(null);
  const sources = reviewSources(context);

  useEffect(() => {
    const panel = report.current;
    if (!panel) return;
    const fit = () => panel.toggleAttribute("data-fits-view", panel.offsetHeight <= window.innerHeight - 112);
    const observer = new ResizeObserver(fit);
    observer.observe(panel);
    window.addEventListener("resize", fit);
    fit();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);

  return (
    <section aria-labelledby="dd-report-title" ref={report} className={styles.report} data-report>
      <div className={styles.reportHeading}>
        <h3 id="dd-report-title" tabIndex={-1}>{local(reportLabels.title, locale)}</h3>
        <button type="button" className={styles.secondary} onClick={() => downloadReport(context, answers, locale)}>
          {t("Descargar PDF", "Download PDF")} <span aria-hidden="true">↓</span>
        </button>
      </div>
      <dl className={styles.totals}>
        {states.map(state => <div key={state} data-tone={state}><dt>{local(stateTotals[state], locale)}</dt><dd>{result.total[state]}</dd></div>)}
      </dl>
      <Segments group={result.total} />
      <p className={styles.reportNote}>{t("El gráfico muestra el estado de las comprobaciones. La revisión reúne únicamente lo que declares.", "The chart shows the status of checks. The review reflects only what you report.")}</p>
      <button type="button" className={styles.reportToggle} aria-expanded={expanded} aria-controls="dd-report-body" onClick={() => setExpanded(value => !value)}>
        {expanded ? t("Ocultar detalle del informe", "Hide report details") : t("Ampliar informe", "Expand report")}
        <span aria-hidden="true">{expanded ? "−" : "+"}</span>
      </button>
      <div id="dd-report-body" className={styles.reportBody} data-expanded={expanded}>
        <h4>{t("Avance por dimensión", "Progress by dimension")}</h4>
        <ul className={styles.matrix}>
          {dimensions.map(id => {
            const group = result.byDimension[id];
            return (
              <li key={id}>
                <span>{local(dimensionNames[id], locale)}</span>
                <Segments group={group} />
                <span className={styles.srOnly}>{states.map(state => `${local(stateTotals[state], locale)}: ${group[state]}`).join(", ")}</span>
              </li>
            );
          })}
        </ul>
        <div className={styles.reportDetails}>
          <h4>{t("Próximas acciones", "Next steps")}</h4>
          {(["differences", "documents", "pending", "fit"] as const).filter(key => result[key].length > 0).map(key => (
            <details key={key}>
              <summary>{local(reportLabels[key], locale)} <span>{result[key].length}</span></summary>
              <Findings ids={result[key]} context={context} locale={locale} />
            </details>
          ))}
          <details>
            <summary>{local(reportLabels.sources, locale)}</summary>
            {sources.length > 0 ? <Sources ids={sources} locale={locale} /> : <p>{local(localAuthority, locale)}</p>}
            <p>{local(registerNote, locale)}</p>
          </details>
        </div>
        <p className={styles.reportNote}>{local(limits, locale)}</p>
      </div>
    </section>
  );
}

function DimensionNavigation({ current, result, locale, t, onSelect }: {
  current: Dimension; result: ReviewResult; locale: Locale; t: Copy; onSelect: (dimension: Dimension, moveFocus?: boolean) => void;
}) {
  return (
    <nav className={styles.dimensions} aria-labelledby="dd-nav-title">
      <div className={styles.dimensionNavHeading}>
        <h3 id="dd-nav-title">{t("Dimensiones de revisión", "Review dimensions")}</h3>
        <a href="#dd-report-title" className={styles.reportJump}>{t("Ver informe", "View report")}</a>
      </div>
      <div className={styles.compactDimension}>
        <label className={styles.srOnly} htmlFor="dd-dimension-select">{t("Dimensión seleccionada", "Selected dimension")}</label>
        <select id="dd-dimension-select" value={current} onChange={event => onSelect(event.currentTarget.value as Dimension, false)}>
          {dimensions.map(id => <option key={id} value={id}>{local(dimensionNames[id], locale)}</option>)}
        </select>
        <span className={styles.dimensionCount}>{t(
          `${result.byDimension[current].checked} comprobadas · ${result.byDimension[current].pending} pendientes`,
          `${result.byDimension[current].checked} checked · ${result.byDimension[current].pending} pending`,
        )}</span>
        {result.byDimension[current].discrepancy > 0 && (
          <span className={styles.dimensionDiscrepancy}>{local(stateTotals.discrepancy, locale)}: {result.byDimension[current].discrepancy}</span>
        )}
        <Segments group={{ ...result.byDimension[current], na: 0 }} />
      </div>
      <ol className={styles.dimensionList}>
        {dimensions.map((id, index) => {
          const group = result.byDimension[id];
          const total = group.checked + group.pending + group.discrepancy;
          return (
            <li key={id}>
              <button type="button" aria-current={id === current ? "step" : undefined} aria-controls="dd-active-dimension" data-dimension={id} onClick={() => onSelect(id)}>
                <span className={styles.dimensionIndex} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                <span className={styles.dimensionLabel}>{local(dimensionNames[id], locale)}</span>
                <span className={styles.dimensionCount}>{t(`${group.checked} de ${total} comprobadas`, `${group.checked} of ${total} checked`)}</span>
                {group.discrepancy > 0 && <span className={styles.dimensionDiscrepancy}>{t(
                  group.discrepancy === 1 ? "1 discrepancia" : `${group.discrepancy} discrepancias`,
                  group.discrepancy === 1 ? "1 discrepancy" : `${group.discrepancy} discrepancies`,
                )}</span>}
                <Segments group={{ ...group, na: 0 }} />
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function ActionProtocol({ locale, t }: { locale: Locale; t: Copy }) {
  return (
    <div className={styles.protocol}>
      <ol className={styles.steps}>
        {responseSteps.map((step, i) => {
          const index = String(i + 1).padStart(2, "0");
          return i < 2 ? (
            <li key={step.title[1]} className={styles.immediateStep}>
              <p className={styles.stepTag}><span aria-hidden="true">{index} · </span>{t("Prioridad inmediata", "Immediate priority")}</p>
              <h3>{local(step.title, locale)}</h3>
              <p>{local(step.text, locale)}</p>
            </li>
          ) : (
            <li key={step.title[1]} className={styles.laterStep}>
              {i === 2 && <h3>{t("Continúa con estas medidas", "Continue with these steps")}</h3>}
              <details open={i === 2 || undefined}>
                <summary><span aria-hidden="true">{index}</span>{local(step.title, locale)}</summary>
                <p>{local(step.text, locale)}</p>
                {i === 4 && <a href="#dd-sources" onClick={() => {
                  const panel = document.querySelector<HTMLDetailsElement>("#dd-sources");
                  if (panel) panel.open = true;
                }}>{t("Fuentes por jurisdicción", "Sources by jurisdiction")}</a>}
              </details>
            </li>
          );
        })}
      </ol>
      <div className={styles.scenarios}>
        <h3>{t("Qué ha ocurrido", "What happened")}</h3>
        {incidentCases.map(item => (
          <details key={item.id} data-situation={item.id}>
            <summary>{local(item.title, locale)}</summary>
            <p>{local(item.text, locale)}</p>
            {item.sources && <Sources ids={item.sources} locale={locale} />}
          </details>
        ))}
      </div>
      <p className={styles.recovery}><strong>{t("Cuidado con las ofertas de recuperación", "Watch for recovery offers")}</strong>
        {" "}{t("Desconfía de quien promete recuperar el dinero y exige un anticipo. Las opciones de recuperación dependen de los hechos, del medio de pago y de la jurisdicción.", "Be wary of anyone promising to recover your money in return for advance payment. Recovery options depend on the facts, payment method and jurisdiction.")}</p>
    </div>
  );
}

const modes: { id: Mode; name: Bilingual; description: Bilingual }[] = [
  { id: "review", name: ["Antes de invertir", "Before investing"], description: ["Comprueba quién ofrece la inversión, cómo funciona y si encaja contigo.", "Check who is offering the investment, how it works and whether it fits your circumstances."] },
  { id: "act", name: ["Después de entregar dinero", "After sending money"], description: ["Accede a los primeros pasos si algo no cuadra o no puedes retirar fondos.", "See what to do first if something seems wrong or you cannot withdraw funds."] },
];

export function ProtectMoney({ locale }: { locale: Locale }) {
  const t: Copy = (es, en) => locale === "es" ? es : en;
  const [mode, setMode] = useState<Mode | null>(null);
  const [context, setContext] = useState<Context>(initialContext);
  const [answers, setAnswers] = useState<Answers>({});
  const [dimension, setDimension] = useState<Dimension>("identity");
  const workTitle = useRef<HTMLHeadingElement>(null);
  const resetDialog = useRef<HTMLDialogElement>(null);
  const productSelect = useRef<HTMLSelectElement>(null);
  const dimensionTitle = useRef<HTMLHeadingElement>(null);
  const focusDimension = useRef(false);
  const priority = useRef<HTMLElement>(null);
  const result = review(context, answers);
  const dimensionIndex = dimensions.indexOf(dimension);
  const rows = result.rows.filter(({ check }) => check.dimension === dimension).map(({ check }) => check);
  const core = rows.filter(check => !check.follow || answers[check.follow]?.state === "discrepancy");
  const extra = rows.filter(check => !core.includes(check));

  useLayoutEffect(() => {
    if (mode) focusWorkspace(workTitle.current);
  }, [mode]);

  useLayoutEffect(() => {
    if (!focusDimension.current) return;
    focusDimension.current = false;
    const heading = dimensionTitle.current;
    heading?.focus({ preventScroll: true });
    (priority.current ?? heading)?.scrollIntoView({ block: "nearest" });
  }, [dimension]);

  function navigate(next: Dimension, moveFocus = true) {
    if (dimension === next) return;
    focusDimension.current = moveFocus;
    setDimension(next);
  }

  function show(next: Mode) {
    if (next === mode) focusWorkspace(workTitle.current);
    else setMode(next);
  }

  function updateContext(next: Context) {
    setAnswers(current => retainApplicable(context, next, current));
    setContext(next);
  }

  function answerCheck(id: CheckId, state: State, basis?: "independent") {
    const next = setAnswer(context, answers, id, state, basis);
    setAnswers(next);
    if (review(context, next).urgent.some(urgent => !result.urgent.includes(urgent))) {
      window.requestAnimationFrame(() => priority.current?.scrollIntoView({ block: "nearest" }));
    }
  }

  function reset() {
    setContext(initialContext);
    setAnswers({});
    setDimension("identity");
    resetDialog.current?.close();
    productSelect.current?.focus();
  }

  return (
    <div className={styles.shell} data-protect-money>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <h1>{t("Protege tu dinero", "Protect your money")}</h1>
          <p>{t("Comprueba antes de confiar. Actúa si algo no cuadra.", "Verify before you trust. Act when something does not add up.")}</p>
        </div>
      </header>

      <div className={styles.paths} role="group" aria-label={t("Elige tu recorrido", "Choose a path")}>
        {modes.map(option => (
          <button key={option.id} type="button" aria-pressed={mode === option.id} aria-controls="dd-workspace" onClick={() => show(option.id)} data-path={option.id}>
            <span className={styles.pathIcon} aria-hidden="true">{option.id === "review" ? "▤" : "◇"}</span>
            <span className={styles.pathTitle}>{local(option.name, locale)}</span>
            <span className={styles.pathDescription}>{local(option.description, locale)}</span>
            <span className={styles.pathArrow} aria-hidden="true">{mode === option.id ? "↓" : "→"}</span>
          </button>
        ))}
      </div>

      <div id="dd-workspace">
        {mode && (
          <section className={styles.workspace} aria-labelledby="dd-work-title">
            <h2 id="dd-work-title" ref={workTitle} tabIndex={-1}>{mode === "review" ? t("Revisa la propuesta", "Review the offer") : t("Qué hacer ahora", "What to do now")}</h2>
            {mode === "act" ? <ActionProtocol locale={locale} t={t} /> : (
              <>
                <div className={styles.context}>
                  <div className={styles.field}>
                    <label htmlFor="dd-product">{t("Tipo de propuesta", "Type of offer")}</label>
                    <select id="dd-product" ref={productSelect} value={context.product} onChange={e => updateContext(selectProduct(context, e.currentTarget.value as Context["product"]))}>
                      <option value="">{t("Selecciona una propuesta", "Select an offer")}</option>
                      {products.map(key => <option value={key} key={key}>{local(productNames[key], locale)}</option>)}
                    </select>
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="dd-jurisdiction">{t("Jurisdicción del servicio", "Jurisdiction of the service")}</label>
                    <select id="dd-jurisdiction" value={context.jurisdiction} onChange={e => updateContext({ ...context, jurisdiction: e.currentTarget.value as Context["jurisdiction"] })}>
                      <option value="">{t("Selecciona una jurisdicción", "Select a jurisdiction")}</option>
                      {jurisdictions.map(key => <option value={key} key={key}>{local(jurisdictionNames[key], locale)}</option>)}
                    </select>
                  </div>
                  {context.product && (
                    <div className={styles.field}>
                      <label htmlFor="dd-service">{t("Servicio o modalidad", "Service or transaction type")}</label>
                      <select id="dd-service" value={context.service} onChange={e => updateContext({ ...context, service: e.currentTarget.value as Context["service"] })}>
                        {servicesFor(context.product).map(key => <option value={key} key={key}>{local(serviceNames[key], locale)}</option>)}
                      </select>
                    </div>
                  )}
                  {Object.keys(answers).length > 0 && (
                    <button type="button" className={styles.textButton} onClick={() => resetDialog.current?.showModal()}>{t("Restablecer", "Reset")}</button>
                  )}
                </div>
                <div role="status" className={styles.srOnly}>
                  {result.rows.length > 0 && states.map(state => `${local(stateTotals[state], locale)}: ${result.total[state]}`).join(". ")}
                  {result.urgent.length > 0 && `. ${local(reportLabels.urgent, locale)}: ${result.urgent.map(id => checkCopy(id, locale, context).title).join(", ")}.`}
                </div>
                {result.urgent.length > 0 && (
                  <section aria-labelledby="dd-priority" className={styles.priority} data-priority ref={priority}>
                    <span className={styles.priorityIcon} aria-hidden="true">!</span>
                    <div>
                      <h3 id="dd-priority">{local(reportLabels.urgent, locale)}</h3>
                      <Findings ids={result.urgent} context={context} locale={locale} />
                    </div>
                    <button type="button" className={styles.textButton} onClick={() => show("act")}>{t("Ya entregué dinero", "I already sent money")} <span aria-hidden="true">→</span></button>
                  </section>
                )}
                {result.rows.length === 0 ? (
                  <p className={styles.empty}>{t("Selecciona la propuesta y la jurisdicción para ver las comprobaciones.", "Select the offer and jurisdiction to see the checks.")}</p>
                ) : (
                  <div className={styles.reviewGrid} data-review-grid>
                    <DimensionNavigation current={dimension} result={result} locale={locale} t={t} onSelect={navigate} />
                    <section id="dd-active-dimension" className={styles.dimension} aria-labelledby="dd-dimension-title">
                      <div className={styles.dimensionHeading}>
                        <h3 id="dd-dimension-title" ref={dimensionTitle} tabIndex={-1}>{local(dimensionNames[dimension], locale)}</h3>
                        <span>{t(`${result.byDimension[dimension].checked} de ${rows.length - result.byDimension[dimension].na} comprobadas`, `${result.byDimension[dimension].checked} of ${rows.length - result.byDimension[dimension].na} checked`)}</span>
                      </div>
                      <div key={dimension}>
                        {core.map(check => <CheckRow key={check.id} {...{ check, context, answers, locale }} onAnswer={answerCheck} />)}
                        {extra.length > 0 && <details className={styles.moreChecks}>
                          <summary>{t("Ampliar comprobaciones", "Show additional checks")}</summary>
                          {extra.map(check => <CheckRow key={check.id} {...{ check, context, answers, locale }} onAnswer={answerCheck} />)}
                        </details>}
                      </div>
                      <div className={styles.dimensionActions}>
                        <button type="button" className={styles.secondary} data-dimension-prev disabled={dimensionIndex === 0} onClick={() => navigate(dimensions[dimensionIndex - 1])}>
                          <span aria-hidden="true">←</span> {t("Anterior", "Previous")}
                        </button>
                        <button type="button" className={styles.primary} data-dimension-next disabled={dimensionIndex === dimensions.length - 1} onClick={() => navigate(dimensions[dimensionIndex + 1])}>
                          {t("Siguiente dimensión", "Next dimension")} <span aria-hidden="true">→</span>
                        </button>
                      </div>
                    </section>
                    <ReviewReport {...{ context, answers, result, locale, t }} />
                  </div>
                )}
                <p className={styles.contextNote}>{t("La autorización, la transparencia y la adecuación se comprueban por separado. Una inversión autorizada y transparente puede ser inadecuada para ti.", "Authorization, transparency and investor fit are separate checks. An authorized and transparent investment can still be unsuitable for you.")}</p>
                <dialog aria-labelledby="dd-reset-title" ref={resetDialog} className={styles.dialog} onClick={e => {
                  if (e.target === e.currentTarget) resetDialog.current?.close();
                }}>
                  <div>
                    <h3 id="dd-reset-title">{t("¿Restablecer la revisión?", "Reset this review?")}</h3>
                    <p>{t("Se borrarán el contexto y las respuestas de esta página.", "This will clear the context and answers on this page.")}</p>
                    <div className={styles.dialogActions}>
                      <button type="button" className={styles.secondary} onClick={() => resetDialog.current?.close()}>{t("Cancelar", "Cancel")}</button>
                      <button type="button" className={styles.primary} onClick={reset}>{t("Borrar revisión", "Clear review")}</button>
                    </div>
                  </div>
                </dialog>
              </>
            )}
          </section>
        )}
      </div>

      <div className={styles.supplement}>
        <details id="dd-sources" className={styles.guide}>
          <summary><span aria-hidden="true">↗</span>{t("Centro de fuentes oficiales", "Official sources")}</summary>
          <div className={styles.guideBody}>
            <div className={styles.sourceGrid}>
              <section><h3>{t("España", "Spain")}</h3><Sources ids={sourceGroups.es} locale={locale} /></section>
              <section><h3>{t("Unión Europea", "European Union")}</h3><Sources ids={sourceGroups.eu} locale={locale} /></section>
            </div>
            <p>{local(registerNote, locale)}</p><p>{local(localAuthority, locale)}</p>
          </div>
        </details>
        <details className={styles.guide}>
          <summary><span aria-hidden="true">◇</span>{t("Modalidades de fraude", "Fraud patterns")}</summary>
          <div className={styles.guideBody}>
            <div className={styles.library}>{fraudPatterns.map((pattern, i) => (
              <details key={pattern.id} data-pattern={pattern.id}>
                <summary><span aria-hidden="true">{String(i + 1).padStart(2, "0")}</span> {local(pattern.title, locale)}</summary>
                <dl>
                  <div><dt>{t("Ejemplo ficticio", "Fictional example")}</dt><dd>{local(pattern.example, locale)}</dd></div>
                  <div><dt>{t("Qué comprobar", "What to check")}</dt><dd>{local(pattern.verify, locale)}</dd></div>
                  <div><dt>{t("Cómo actuar", "What to do")}</dt><dd>{local(pattern.action, locale)}</dd></div>
                </dl>
                <Sources ids={pattern.sources} locale={locale} />
              </details>
            ))}</div>
          </div>
        </details>
        <details className={styles.guide}>
          <summary><span aria-hidden="true">≡</span>{t("Marco de protección al inversor", "Investor protection framework")}</summary>
          <div className={styles.guideBody}>
            <p>{t("La normativa depende del servicio y del territorio. MiFID II se aplica a determinados servicios sobre instrumentos financieros. Un test puede no ser exigible en una operación concreta.", "Rules depend on the service and jurisdiction. MiFID II applies to certain services involving financial instruments. An assessment may not be required for a particular transaction.")}</p>
            <dl className={styles.mifid}>{mifidTopics.map(item => (
              <div key={item.title[1]}><dt>{local(item.title, locale)}</dt><dd>{local(item.text, locale)}</dd></div>
            ))}</dl>
            <Sources ids={["mifidArticle", "mifid", "euInvestor"]} locale={locale} />
            <div className={styles.moreLinks}>
              <Link href={locale === "es" ? "/diagnostico" : "/en/diagnostic"}>{t("Diagnóstico del inversor", "Investor diagnostic")} <span aria-hidden="true">→</span></Link>
              <Link href={locale === "es" ? "/simuladordedecisiones" : "/en/financial-decision-simulator"}>{t("Simulador de decisiones financieras", "Financial decision simulator")} <span aria-hidden="true">→</span></Link>
            </div>
          </div>
        </details>
      </div>

      <p className={styles.privacy}>{t("Las respuestas y el PDF se generan en tu navegador. La herramienta no envía ni guarda tus respuestas.", "Your answers and PDF are handled in your browser. This tool does not transmit or store your answers.")}</p>
    </div>
  );
}
