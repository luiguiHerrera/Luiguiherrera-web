import { debtOutcome, etfOutcome, offerOutcome, portfolioOutcome, portfolioWeights, propertyOutcome, reserveCoverage, type PropertyInputs } from "@/lib/protection/calculations";
import { assetCopy, translator, type Label } from "@/lib/protection/presentation-copy";
import { presentMoney, presentNumber, presentPercent } from "@/lib/protection/money";
import { assets, cases, defaultShocks, weights, type Asset, type CaseId, type Choice, type Currency, type PracticeLocale } from "@/lib/protection/scenarios";
import { Bars, Metrics, Slider, Stack, Waterfall, type Datum } from "./PracticeFigures";
import styles from "./Practice.module.css";

export type Assumptions = {
  amortizationShare: number;
  property: PropertyInputs;
  etfDrop: number;
  etfExposure: number;
  shocks: Record<Asset, number>;
};

export const defaults: Assumptions = {
  amortizationShare: cases.debt.amortizationShare,
  property: { rent: cases.property.rent, payment: cases.property.payment, vacancy: cases.property.vacancy, extraMaintenance: cases.property.extraMaintenance },
  etfDrop: cases.etf.drop, etfExposure: cases.etf.firstTranche, shocks: defaultShocks,
};

export function formatters(id: CaseId, locale: PracticeLocale, currency: Currency) {
  const t = translator(locale);
  const money = (amount: number) => presentMoney(amount, cases[id].currency, currency, locale);
  const percent = (amount: number) => presentPercent(amount, locale);
  const number = (amount: number) => presentNumber(amount, locale);
  const datum = (key: Label, value: number | null, formatter = money, id?: string, tone?: number): Datum => ({
    id, label: t(key), display: value === null ? t("noEstimate") : formatter(value), value: value ?? undefined, tone,
  });
  return { t, money, percent, number, datum, locale };
}

type Format = ReturnType<typeof formatters>;
type ViewProps = { a: Assumptions; set: (next: Assumptions) => void; f: Format };

export function SituationMetrics({ id, f }: { id: CaseId; f: Format }) {
  const { datum: d, t, percent, number } = f;
  const money = f.money;
  const debt = cases.debt;
  const offer = cases.offer;
  const property = cases.property;
  const etf = cases.etf;
  const portfolio = cases.portfolio;
  const facts: Record<CaseId, Datum[]> = {
    debt: [d("savings", debt.savings, money, "debt-savings"), d("balance", debt.balance, money, "debt-opening"),
      d("originalReserve", debt.fund), d("outside", debt.savings - debt.fund), d("payment", debt.monthlyPayment),
      d("essential", debt.essential), d("free", debt.monthlyFreeAfterPayment)],
    offer: [d("minimum", offer.minimum, money, "offer-minimum"), d("offered", offer.offeredAnnualRate, percent),
      { label: t("proven"), display: t("unverified") }, d("referral", offer.referralRate, percent)],
    property: [d("price", property.price, money, "property-price"), d("equity", property.downPayment),
      d("loan", property.financing), d("savings", property.cash)],
    etf: [d("capital", etf.capital, money, "etf-opening"), d("tolerance", etf.tolerance, percent),
      d("horizon", etf.horizonYears, value => `${number(value)} ${t("years")}`), d("savingsContribution", etf.regularContribution)],
    portfolio: [d("capital", portfolio.capital, money, "portfolio-opening"), d("goal", portfolio.goal),
      d("goalHorizon", portfolio.months, value => `${number(value)} ${t("months")}`), d("tolerance", portfolio.tolerance, percent)],
  };
  return <Metrics items={facts[id]} />;
}

function DebtView({ a, set, f }: ViewProps) {
  const { t, datum: d, money, percent, number } = f;
  const original = cases.debt;
  const maximum = original.balance / original.savings * 100;
  const x = debtOutcome(2, a.amortizationShare);
  const baseline = reserveCoverage(original.fund, original.monthlyPayment);
  return <>
    <div className={styles.figureGrid}>
      <Bars title={t("annualRateGap")} items={[d("debtRate", original.debtAnnualRate, percent), d("expectedRate", original.expectedAnnualRate, percent, undefined, 1)]} />
      <div className={styles.chartContext}>
        <p className={styles.bigNumber}>{number(original.debtAnnualRate - original.expectedAnnualRate)} <small>{t("pp")}</small></p>
        <p>{t("rateTiming")} · {number(original.lockDays)} {t("days")}.</p>
        <Metrics items={[d("essentialMonths", baseline.essentialMonths, number), d("committedMonths", baseline.committedMonths, number)]} />
      </div>
    </div>
    <div className={styles.controlPanel}>
      <Slider label={t("debtShare")} max={maximum} value={a.amortizationShare} display={percent(a.amortizationShare)} onChange={amortizationShare => set({ ...a, amortizationShare })} />
    </div>
    <div className={styles.figureGrid}>
      <Stack title={`${t("allocation")} · ${t("debtPreview")}`} items={[d("fund", x.reserve, money, "debt-reserve"), d("contribution", x.amortization, money, "debt-prepayment"), d("investment", x.investment, money, "debt-investment")]} />
      <Bars title={t("balance")} items={[d("debtBefore", original.balance), d("debtAfter", x.remainingBalance, money, "debt-remaining", 1)]} />
    </div>
    <Metrics items={[d("liquidity", x.liquidity), d("essentialMonths", x.essentialMonths, number),
      d("committedMonths", x.committedMonths, number), d("free", x.freeMonthly)]} />
    {x.payment === null && <p className={styles.note}>{t("partialUnknown")}</p>}
  </>;
}

function OfferView({ f }: ViewProps) {
  const { t, datum: d, money, number, percent } = f;
  const o = cases.offer;
  const rows: [Label, Label, Label][] = [
    ["offered", "proven", "unverified"], ["fundingSource", "fundingDetail", "incomplete"],
    ["custody", "custodyDetail", "unverified"], ["retrieval", "retrievalDetail", "incomplete"],
    ["authorization", "regulatorDetail", "unknown"], ["independent", "independentDetail", "unverified"],
    ["sales", "salesDetail", "stated"],
  ];
  const map: [Label, Label][] = [["investor", "investorRole"], ["promoter", "promoterRole"], ["recipient", "recipientRole"], ["custodian", "custodianRole"]];
  return <>
    <figure className={styles.figure}>
      <figcaption>{t("roles")}</figcaption>
      <ul className={styles.incentives}>{map.map(([role, action]) => <li key={role}><strong>{t(role)}</strong><span>{t(action)}</span></li>)}</ul>
    </figure>
    <div className={styles.figureGrid}>
      <Bars title={t("referral")} items={[d("minimum", o.minimum), { ...d("referralPayout", offerOutcome(1).referral, money, "offer-referral", 1), label: `${t("referralPayout")} · ${percent(o.referralRate)}` }]} />
      <figure className={styles.figure}>
        <figcaption>{t("timeline")}</figcaption>
        <ol className={styles.timeline}>
          <li>{t("noticeStart")}</li><li><strong>{number(o.noticeDays)} {t("days")}</strong> · {t("noticePeriod")}</li><li>{t("noticeFinal")}</li>
        </ol>
      </figure>
    </div>
    <table className={styles.evidence}>
      <caption>{t("offerMatrix")}</caption>
      <thead><tr><th scope="col">{t("subject")}</th><th scope="col">{t("indicated")}</th><th scope="col">{t("evidence")}</th></tr></thead>
      <tbody>{rows.map(([label, detail, status]) => (
        <tr key={label}><th scope="row">{t(label)}</th><td>{t(detail)}</td><td><span className={styles.status} data-status={status}>{t(status)}</span></td></tr>
      ))}</tbody>
    </table>
    <p className={styles.note}>{t("offerLimits")}</p>
  </>;
}

function PropertyView({ a, set, f }: ViewProps) {
  const { t, datum: d, money, number, percent } = f;
  const p = cases.property;
  const x = propertyOutcome(a.property);
  function setProperty<K extends keyof PropertyInputs>(key: K, value: PropertyInputs[K]) {
    set({ ...a, property: { ...a.property, [key]: value } });
  }
  const steps = [
    { key: "rent", value: x.rent },
    { key: "vacancyLoss", value: -x.vacancyCostMonthly },
    { key: "hoa", value: -p.hoa },
    { key: "maintenance", value: -x.annualMaintenance / 12 },
    { key: "payment", value: -x.payment },
  ] as const;
  return <>
    <Metrics items={[d("afterDebt", x.monthlyCashFlow, money, "property-cashflow"), d("gross", x.grossYield, percent), d("net", x.netYield, percent),
      d("liquidity", x.liquidity), d("breakEven", x.breakEvenRent, money, "property-breakeven")]} />
    <div className={styles.controlPanel}>
      <Slider label={t("vacancy")} max={12} value={a.property.vacancy} display={`${number(a.property.vacancy)} ${t("months")}`} onChange={value => setProperty("vacancy", value)} />
      <Slider label={t("rent")} max={10_000_000} step={100_000} value={a.property.rent} display={money(a.property.rent)} onChange={value => setProperty("rent", value)} />
      <Slider label={t("payment")} max={10_000_000} step={100_000} value={a.property.payment} display={money(a.property.payment)} onChange={value => setProperty("payment", value)} />
      <Slider label={t("extraMaintenance")} max={15_000_000} step={250_000} value={a.property.extraMaintenance} display={money(a.property.extraMaintenance)} onChange={value => setProperty("extraMaintenance", value)} />
    </div>
    <div className={styles.figureGrid}>
      <Waterfall title={t("waterfall")} items={steps.map(({ key, value }) => ({ ...d(key, value), value }))} total={{ ...d("afterDebt", x.monthlyCashFlow), value: x.monthlyCashFlow }} />
      <div className={styles.figureColumn}>
        <Stack title={t("equityMix")} items={[d("equity", p.downPayment), d("loan", p.financing)]} />
        <Bars title={t("breakEven")} items={[d("rent", x.rent), d("breakEven", x.breakEvenRent, money, undefined, 1), d("payment", x.payment)]} />
      </div>
    </div>
    <p className={styles.note}>{t("propertyLimits")}</p>
  </>;
}

function EtfView({ a, set, f }: ViewProps) {
  const { t, datum: d, money, percent } = f;
  const e = cases.etf;
  const gradual = etfOutcome(a.etfDrop, a.etfExposure);
  const full = etfOutcome(a.etfDrop, 100);
  return <>
    <div className={styles.controlPanel}>
      <Slider label={t("etfDrop")} max={100} value={a.etfDrop} display={percent(a.etfDrop)} onChange={etfDrop => set({ ...a, etfDrop })} />
      <Slider label={t("firstTranche")} max={100} value={a.etfExposure} display={percent(a.etfExposure)} onChange={etfExposure => set({ ...a, etfExposure })} />
    </div>
    <div className={styles.figureGrid}>
      <Stack title={t("gradual")} items={[d("cash", gradual.cash), d("etfPositionRemaining", gradual.invested - gradual.loss), d("loss", gradual.loss, money, "etf-loss", 5)]} />
      <Bars title={t("compareLoss")} limit={e.tolerance} items={[d("full", full.lossPercent, percent, "etf-full-percent", 5),
        d("gradual", gradual.lossPercent, percent, "etf-gradual-percent"), d("tolerance", e.tolerance, percent, undefined, 1)]} />
    </div>
    <Metrics items={[d("capitalRemaining", gradual.remaining), d("tolerance", full.toleranceMoney),
      d("investedRecovery", full.etfRecovery, percent, "etf-recovery"), d("portfolioRecovery", gradual.recovery, percent)]} />
    <p className={styles.note}>{t("etfLimits")}</p>
  </>;
}

function PortfolioView({ a, set, f }: ViewProps) {
  const { t, datum: d, money, percent, locale } = f;
  const localeIndex = locale === "es" ? 0 : 1;
  const current = portfolioOutcome(weights, a.shocks);
  const earmarked = portfolioOutcome(portfolioWeights(0), a.shocks);
  const p = cases.portfolio;
  const chartItems = (positions: typeof current.positions): Datum[] => positions.map(item => ({
    label: assetCopy[item.asset][0][localeIndex], display: percent(item.weight), value: item.weight,
  }));
  return <>
    <Metrics items={[d("cash", current.cash, money, "portfolio-cash"), d("exposed", current.exposed), d("gap", current.goalGap, money, "portfolio-gap"),
      d("covered", current.coverage, percent)]} />
    <div className={styles.figureGrid}>
      <Stack title={t("current")} items={chartItems(current.positions)} />
      <Stack title={t("earmarked")} items={chartItems(earmarked.positions)} />
    </div>
    <table className={styles.evidence}>
      <caption>{t("composition")}</caption>
      <thead><tr><th scope="col">{t("asset")}</th><th scope="col">{t("assetFunction")}</th><th scope="col">{t("current")}</th></tr></thead>
      <tbody>{current.positions.map(item => <tr key={item.asset}>
        <th scope="row">{assetCopy[item.asset][0][localeIndex]}</th><td>{assetCopy[item.asset][1][localeIndex]}</td><td>{money(item.amount)}</td>
      </tr>)}</tbody>
    </table>
    <div className={styles.figureGrid}>
      <Bars title={t("covered")} limit={p.goal} items={[d("goal", p.goal, money, undefined, 1),
        { ...d("cash", current.cash), label: `${t("cash")} · ${t("current")}` },
        { ...d("cash", earmarked.cash), label: `${t("cash")} · ${t("earmarked")}` }]} />
      <Bars title={t("compareLoss")} items={[d("current", current.lossPercent, percent, "portfolio-stress", 5),
        d("earmarked", earmarked.lossPercent, percent, undefined, 0), d("tolerance", p.tolerance, percent, undefined, 1)]} />
    </div>
    <h3 className={styles.smallHeading}>{t("stress")}</h3>
    <div className={styles.controlPanel}>{assets.filter(asset => asset !== "cash").map(asset => (
      <Slider key={asset} label={`${t("shock")} · ${assetCopy[asset][0][localeIndex]}`} max={100} value={a.shocks[asset]} display={percent(a.shocks[asset])}
        onChange={value => set({ ...a, shocks: { ...a.shocks, [asset]: value } })} />
    ))}</div>
    <Metrics items={[d("loss", current.loss, money, "portfolio-loss"), d("capitalRemaining", current.remaining),
      d("tolerance", current.toleranceMoney), { label: t("compareLoss"), display: t(current.lossPercent > p.tolerance ? "aboveTolerance" : "withinTolerance") }]} />
    <p className={styles.note}>{t("portfolioLimits")}</p>
  </>;
}

const views = { debt: DebtView, offer: OfferView, property: PropertyView, etf: EtfView, portfolio: PortfolioView };

export function CaseView({ id, ...props }: ViewProps & { id: CaseId }) {
  const View = views[id];
  return <View {...props} />;
}

export function decisionFigures(id: CaseId, choice: Choice, a: Assumptions, f: Format): Datum[] {
  const { datum: d, t, number, percent, money } = f;
  switch (id) {
    case "debt": {
      const x = debtOutcome(choice, a.amortizationShare);
      return [d("debtAfter", x.remainingBalance), d("fund", x.reserve), d("liquidity", x.liquidity),
        d("investment", x.investment), d("payment", x.payment), d("free", x.freeMonthly),
        d("essentialMonths", x.essentialMonths, number), d("committedMonths", x.committedMonths, number)];
    }
    case "offer": {
      const x = offerOutcome(choice);
      return [d("transfer", x.transferred), d("retained", x.capitalRetained), d("referralPayout", x.referral)];
    }
    case "property": {
      const x = propertyOutcome(a.property);
      if (choice === 2) return [d("liquidity", cases.property.cash), d("afterDebt", 0)];
      return [d("afterDebt", choice === 0 ? x.monthlyCashFlow : null),
        choice === 0 ? d("liquidity", x.liquidity) : d("propertyReserveUnknown", null)];
    }
    case "etf": {
      const x = etfOutcome(a.etfDrop, choice === 0 ? a.etfExposure : choice === 1 ? 100 : 0);
      return [d("investment", x.invested), d("loss", x.loss), d("capitalRemaining", x.remaining), d("portfolioRecovery", x.recovery, percent),
        { label: t("compareLoss"), display: `${percent(x.lossPercent)} · ${t(x.lossPercent > cases.etf.tolerance ? "aboveTolerance" : "withinTolerance")}` }];
    }
    case "portfolio": {
      const x = portfolioOutcome(portfolioWeights(choice), a.shocks);
      return [d("cash", x.cash), d("gap", x.goalGap), d("loss", x.loss, money),
        { label: t("compareLoss"), display: `${percent(x.lossPercent)} · ${t(x.lossPercent > cases.portfolio.tolerance ? "aboveTolerance" : "withinTolerance")}` }];
    }
  }
}
