"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { practiceCopy } from "@/lib/protection/investment-practice-cases";
import { copPerCurrency, presentNumber } from "@/lib/protection/money";
import { translator } from "@/lib/protection/presentation-copy";
import { caseIds, currencies, type CaseId, type Choice, type Currency, type PracticeLocale } from "@/lib/protection/scenarios";
import { CaseView, decisionFigures, defaults, formatters, SituationMetrics, type Assumptions } from "./PracticeCaseViews";
import { Disclosure, Metrics } from "./PracticeFigures";
import styles from "./Practice.module.css";

const choices = [0, 1, 2] as const;

export function InvestmentPractice({ locale }: { locale: PracticeLocale }) {
  const t = translator(locale);
  const copy = practiceCopy[locale];
  const [id, setId] = useState<CaseId>("debt");
  const [currency, setCurrency] = useState<Currency>(locale === "es" ? "COP" : "USD");
  const [choice, setChoice] = useState<Choice | null>(null);
  const [compare, setCompare] = useState(false);
  const [a, setAssumptions] = useState<Assumptions>(defaults);
  const [announcement, setAnnouncement] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const caseIndex = useRef<HTMLDivElement>(null);
  const target = useRef<"case" | "results" | null>(null);
  const current = copy[id];
  const f = formatters(id, locale, currency);

  useEffect(() => {
    if (target.current === "case") heading.current?.focus();
    if (target.current === "results") resultHeading.current?.focus();
    target.current = null;
  }, [id, choice, compare]);

  function chooseCase(next: CaseId) {
    if (next === id) return;
    target.current = "case";
    setId(next);
    setChoice(null);
    setCompare(false);
    setAssumptions(defaults);
    setAnnouncement("");
  }

  function chooseDecision(next: Choice) {
    if (choice === next) {
      resultHeading.current?.focus();
      return;
    }
    target.current = "results";
    setChoice(next);
  }

  function setScenario(next: Assumptions) {
    setAssumptions(next);
    const hypotheticalChoice = id === "debt" ? 2 : id === "portfolio" ? 1 : 0;
    const summary = decisionFigures(id, hypotheticalChoice, next, f).slice(0, 3);
    setAnnouncement(summary.map(item => `${item.label} ${item.display}`).join(". "));
  }

  function returnToIndex() {
    const mobile = caseIndex.current?.querySelector<HTMLSelectElement>("[data-case-select]");
    const activeCase = caseIndex.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (mobile?.offsetWidth) mobile.focus();
    else activeCase?.focus();
  }

  const card = (index: Choice, expanded: boolean) => {
    const d = current.decisions[index];
    return (
      <article className={styles.decisionResult} key={index} data-compared-choice={expanded ? undefined : index}>
        <h4>{d.title}</h4>
        <Metrics items={decisionFigures(id, index, a, f)} />
        <dl className={styles.tradeoffs}>
          <div><dt>{t("protect")}</dt><dd>{d.protect}</dd></div>
          <div><dt>{t("sacrifice")}</dt><dd>{d.sacrifice}</dd></div>
          <div><dt>{t("depends")}</dt><dd>{d.depends}</dd></div>
          <div><dt>{t("risk")}</dt><dd>{d.risk}</dd></div>
          <div><dt>{t("verify")}</dt><dd>{d.verify}</dd></div>
        </dl>
        {expanded && <Disclosure title={t("interpretation")}><p>{d.reading}</p></Disclosure>}
      </article>
    );
  };

  return (
    <div className={styles.shell}>
      <header className={styles.hero}>
        <div className={styles.heroText}>
          <p className={styles.kicker}>{t("educational")}</p>
          <h1>{t("title")}</h1>
          <p>{t("introduction")}</p>
        </div>
        <div className={styles.heroLines} aria-hidden="true"><i /><i /><i /><i /><i /></div>
      </header>

      <div className={styles.index} ref={caseIndex}>
        <div className={styles.indexTop}>
          <h2 id="practice-index">{t("cases")}</h2>
          <label className={styles.currency}><span>{t("currency")}</span>
            <select autoComplete="off" value={currency} onChange={event => setCurrency(event.currentTarget.value as Currency)}>
              {currencies.map(c => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <nav aria-labelledby="practice-index" className={styles.caseButtons}>
          {caseIds.map(c => <button key={c} type="button" aria-pressed={c === id} data-case-control={c} onClick={() => chooseCase(c)}>{copy[c].category}</button>)}
        </nav>
        <label className={styles.caseSelect}>
          <span className={styles.srOnly}>{t("cases")}</span>
          <select autoComplete="off" data-case-select value={id} onChange={event => chooseCase(event.currentTarget.value as CaseId)}>
            {caseIds.map(c => <option value={c} key={c}>{copy[c].category}</option>)}
          </select>
        </label>
        <Disclosure title={t("readingGuide")}>
          <p>{t("guide")}</p>
          <p>{t("local")} {t("disclaimer")}</p>
          <p>{t("illustrativeRates")} · USD 1 = COP {presentNumber(copPerCurrency.USD, locale)} · EUR 1 = COP {presentNumber(copPerCurrency.EUR, locale)}.</p>
        </Disclosure>
      </div>

      <div className={styles.caseBody} data-practice-case={id}>
        <section className={styles.situation} aria-labelledby="practice-case-title">
          <div>
            <p className={styles.kicker}>{t("situation")} · {current.category}</p>
            <h2 id="practice-case-title" ref={heading} tabIndex={-1}>{current.title}</h2>
            <p>{current.situation}</p>
          </div>
          <div>
            <p className={styles.focus}>{current.focus}</p>
            <SituationMetrics id={id} f={f} />
          </div>
        </section>

        <section className={styles.section} aria-labelledby="practice-analysis-title">
          <div className={styles.sectionTop}>
            <h2 id="practice-analysis-title">{t("analysis")}</h2>
            {id !== "offer" && <button type="button" className={styles.textButton} onClick={() => setScenario(defaults)}>{t("reset")}</button>}
          </div>
          <CaseView id={id} a={a} set={setScenario} f={f} />
          <p className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">{announcement}</p>
        </section>

        <section className={styles.section} aria-labelledby="practice-decisions-title">
          <div className={styles.sectionTop}>
            <div><h2 id="practice-decisions-title">{t("decisions")}</h2><p>{t("choicesIntro")}</p></div>
            <button type="button" className={styles.compareButton} aria-expanded={compare} aria-controls="practice-comparison"
              onClick={() => {
                if (!compare) target.current = "results";
                setCompare(!compare);
              }}>{t(compare ? "hideCompare" : "compare")}</button>
          </div>
          <div className={styles.choiceGrid}>
            {choices.map(index => (
              <button key={index} type="button" data-decision={index} aria-pressed={choice === index} onClick={() => chooseDecision(index)}>
                <span>{current.decisions[index].title}</span><i aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>

        <section className={styles.section} aria-labelledby="practice-results-title">
          <h2 id="practice-results-title" ref={resultHeading} tabIndex={-1}>{t("outcomes")}</h2>
          {!compare && (choice === null ? <p className={styles.note}>{t("pickDecision")}</p> : (
            <div data-selected-result={choice}>
              <h3 className={styles.kicker}>{t("selected")}</h3>{card(choice, true)}
            </div>
          ))}
          <div id="practice-comparison" hidden={!compare}>
            {compare && <><h3 className={styles.kicker}>{t("compared")}</h3>
              <div className={styles.comparison} data-active-choice={choice ?? undefined}>{choices.map(index => card(index, false))}</div></>}
          </div>
        </section>
        {id === "portfolio" && <button type="button" className={styles.textButton} onClick={returnToIndex}>{t("returnToCases")}</button>}
      </div>

      <nav className={styles.related} aria-label={t("related")}>
        <Link href={locale === "es" ? "/protege-tu-dinero" : "/en/protect-your-money"}>{t("warningSigns")}</Link>
        <Link href={locale === "es" ? "/dashboard" : "/en/dashboard"}>{t("dashboard")}</Link>
      </nav>
    </div>
  );
}
