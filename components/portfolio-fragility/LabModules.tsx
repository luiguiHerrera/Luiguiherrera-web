import { useMemo } from "react";
import { neumaierSum, type HistoryObservation } from "@/lib/portfolio-fragility/engine";
import { coverageForSeries, type CoverageSpan } from "@/lib/portfolio-fragility/coverage";
import type { createFormatters, Locale } from "@/lib/portfolio-fragility/format";
import type { PortfolioPreview } from "@/lib/portfolio-fragility/holdings-input";
import { Bars, CapitalStrip, CapitalWaterfall, CoverageTimeline, CapitalPie, DataTable, Panel, TimeSeries, useHistoryNature, visualText, type Cell, type PathMarkers } from "./LabVisuals";
import styles from "./LabVisuals.module.css";

type Format = ReturnType<typeof createFormatters>;
type Presentation = { locale: Locale; f: Format; synthetic?: boolean };
const percentage = (value: number | null | undefined) => value == null ? null : value * 100;

export function ReviewTable({ preview, locale, f }: Presentation & {preview: PortfolioPreview}) {
  const labels = locale === "es"
    ? ["Activo","Peso introducido","Peso interpretado","Peso normalizado (%)"]
    : ["Asset","Entered weight","Interpreted weight","Normalized weight (%)"];
  return <DataTable title={labels[3]} columns={labels} locale={locale} filename="pfl-normalized"
    formats={[undefined, undefined, f.visible, f.visible]}
    rows={preview.rows.map(row => [row.assetId, row.input, row.interpreted, percentage(row.normalized)])}
    total={[visualText[locale].total, null, neumaierSum(preview.rows.map(row => row.interpreted)), percentage(preview.normalizedTotal)]} />;
}

export function Composition({ ids, weights, effective, hhi, locale, f }: Presentation & {
  ids: string[]; weights: number[]; effective: number; hhi: number;
}) {
  const tx = visualText[locale];
  const ranked = ids.map((label, i) => ({ label, value: weights[i] })).sort((a,b) => b.value - a.value || a.label.localeCompare(b.label));
  const totals = ranked.map(({label}, i) => ({ label, value: neumaierSum(ranked.slice(0,i+1).map(row => row.value)) }));
  const rows = ranked.map(({label,value}, i) => [label, percentage(value), percentage(totals[i].value), value*value]);
  const asset = locale === "es" ? "Activo" : "Asset";
  return <Panel id="composition" title={tx.capital}>
    <CapitalStrip rows={ranked} title={tx.allocation} format={f.visiblePct} />
    <div className={styles.comparison}>
      <Bars rows={ranked.map(r => ({label:r.label, values:[r.value]}))} title={tx.ranked} labels={[tx.weight]} format={f.visiblePct} axisFormat={f.visiblePct} locale={locale} scale={[0,1]} />
      <div><h4 className="mt-2 text-sm font-semibold">{tx.allocation}</h4><CapitalPie rows={ranked} title={tx.allocation} format={f.visiblePct} />
        <h4 className="mt-3 text-sm font-semibold">{tx.nominalVsEffective}</h4><Bars rows={[{label:tx.nominal, values:[ids.length]}, {label:tx.effective,values:[effective]}]} title={tx.nominalVsEffective} labels={[tx.nominalVsEffective]} format={f.visible} axisFormat={f.visible} locale={locale} />
      </div>
    </div>
    <DataTable title={tx.capital} columns={[asset,tx.weight,tx.cumulative,tx.hhiPart]} rows={rows} locale={locale} formats={[undefined,f.visible,f.visible,f.ratio]} total={[tx.total,100,100,hhi]} filename="pfl-composition" />
    <DataTable title={tx.nominalVsEffective} columns={[tx.metrics,tx.nominal,tx.effective]} rows={[[tx.nominalVsEffective,ids.length,effective]]} locale={locale} formats={[undefined,f.number,f.visible]} filename="pfl-effective-holdings" />
  </Panel>;
}

export function Matrix({ ids, matrix, locale, f, title, filename }: Presentation & {
  ids: string[]; matrix: (number | null)[][]; title: string; filename: string;
}) {
  return <Panel id={filename} title={title}>
    <div className={styles.legend}><span>−1 {locale === "es" ? "Negativa" : "Negative"}</span><span>0</span><span>+1 {locale === "es" ? "Positiva" : "Positive"}</span><span>— {visualText[locale].unavailable}</span></div>
    <DataTable title={title} columns={[locale === "es" ? "Activo" : "Asset", ...ids]} rows={matrix.map((row, i) => [ids[i], ...row])} locale={locale}
      formats={[undefined,...ids.map(() => f.correlation)]} note={matrix.some(row => row.includes(null)) ? visualText[locale].undefinedPair : undefined} filename={filename} heat />
  </Panel>;
}

type Cluster = { cluster_id: string; asset_ids: string[]; capital_weight: number };
export function Behaviour({ locale, f, ids, weights, sigma, count, clusters, groupsOnly = false }: Presentation & {
  ids: string[]; weights: number[]; sigma?: number[]; count?: number; clusters?: Cluster[]; groupsOnly?: boolean;
}) {
  const tx = visualText[locale];
  const labels = locale === "es" ? { group:"Grupo", asset:"Activo" } : { group:"Group", asset:"Asset" };
  const name = (i: number) => labels.group + " " + (i + 1);
  const groups = new Map(clusters?.flatMap((group, i) => group.asset_ids.map(asset => [asset, name(i)] as const)));
  return <Panel id={groupsOnly ? "experiment-groups" : "behaviour"} title={groupsOnly ? tx.groupWeight : tx.behavior}>
    {!groupsOnly && <DataTable title={tx.behavior} columns={[labels.asset,tx.weight,tx.annualized,labels.group,locale === "es" ? "Retornos utilizados" : "Returns used"]}
      rows={ids.map((id,i) => [id,percentage(weights[i]),percentage(sigma?.[i]),groups.get(id) ?? null,count ?? null])}
      formats={[undefined,f.visible,f.visible,undefined,f.number]} locale={locale} filename="pfl-behaviour" />}
    {clusters && <>
      <CapitalStrip rows={clusters.map((cluster,i) => ({label:name(i),value:cluster.capital_weight}))} title={tx.groupWeight} format={f.visiblePct} />
      <Bars rows={clusters.map((cluster,i) => ({label:name(i),values:[cluster.capital_weight]}))} title={tx.groupWeight} labels={[tx.weight]} locale={locale} axisFormat={f.visiblePct} format={f.visiblePct} scale={[0,1]} />
      <DataTable title={tx.groupWeight} columns={[labels.group,tx.membership,tx.weight,tx.nominal]}
        rows={clusters.map((cluster,i) => [name(i),cluster.asset_ids.join(" · "),percentage(cluster.capital_weight),cluster.asset_ids.length])}
        total={[tx.total,null,100,ids.length]} formats={[undefined,undefined,f.visible,f.number]} locale={locale} filename={groupsOnly ? "pfl-experiment-groups" : "pfl-groups"} />
    </>}
  </Panel>;
}

export function RiskBreakdown({ locale, f, ids, weights, sigma, marginal, component, contribution, vol, ratio, window }: Presentation & {
  ids: string[]; weights: number[]; sigma: number[]; marginal?: number[]; component?: number[]; contribution?: number[];
  vol: number | null; ratio: number | null; window?: string;
}) {
  const tx = visualText[locale], asset = locale === "es" ? "Activo" : "Asset";
  const rows = ids.map((id,i) => [id,percentage(weights[i]),percentage(sigma[i]),percentage(marginal?.[i]),percentage(component?.[i]),percentage(contribution?.[i])]);
  const sumVol = neumaierSum(weights.map((weight, i) => weight * sigma[i]));
  return <Panel id="risk" title={tx.risk}>
    {window && <p className="text-sm text-muted">{tx.estimated} · {window}</p>}
    {vol === 0 && <p className="text-sm text-muted">{tx.noRisk}</p>}
    {ratio === null && <p className="text-sm text-muted">{tx.unavailableRatio}</p>}
    <div className={styles.comparison}>
      <div><h4 className="text-sm font-semibold">{tx.riskShares}</h4><Bars rows={ids.map((label,i) => ({label,values:[weights[i],contribution?.[i] ?? null]}))} title={tx.riskShares} labels={[tx.weight,"PCR (%)"]} format={f.visiblePct} axisFormat={f.visiblePct} locale={locale} /></div>
      <div><h4 className="text-sm font-semibold">{tx.diverging}</h4><Bars rows={ids.map((label,i) => ({label,values:[component?.[i] ?? null]}))} title={tx.diverging} labels={[tx.diverging]} format={value => f.riskPoints(value * 100) + " pp"} locale={locale} /></div>
    </div>
    <h4 className="mt-3 text-sm font-semibold">{tx.weightedVol}</h4>
    <Bars rows={[{label:tx.individual,values:[sumVol]},{label:tx.combined,values:[vol]}]} title={tx.weightedVol} labels={[tx.annualized]} locale={locale} format={f.visiblePct} axisFormat={f.visiblePct} />
    <DataTable title={tx.risk} columns={[asset,tx.weight,tx.annualized,"MCR (pp)","CCR (pp)","PCR (%)"]} rows={rows} locale={locale}
      total={[tx.total,100,null,null,component ? percentage(neumaierSum(component)) : null,contribution ? percentage(neumaierSum(contribution)) : null]}
      formats={[undefined,f.visible,f.visible,f.riskPoints,f.riskPoints,f.visible]} filename="pfl-risk-contributions" />
    <DataTable title={tx.weightedVol} columns={[tx.metrics,tx.annualized,tx.ratio]} rows={[[tx.individual,percentage(sumVol),null],[tx.combined,percentage(vol),ratio]]} locale={locale} formats={[undefined,f.visible,f.ratio]} filename="pfl-risk-totals" />
  </Panel>;
}

export function DirectStressVisual({ locale, f, ids, weights, shocks, contributions, capital, scenarioReturn }: Presentation & {
  ids: string[]; weights: number[]; shocks: number[]; contributions: number[]; capital: number; scenarioReturn: number;
}) {
  const tx = visualText[locale], asset = locale === "es" ? "Activo" : "Asset";
  const rows = ids.map((label, i) => ({ label, value: 100 * contributions[i] }));
  return <Panel id="direct-stress" title={tx.waterfall}>
    <CapitalWaterfall rows={rows} final={100 * capital} format={f.visible} from={tx.from} to={tx.to} title={tx.waterfall} />
    <DataTable title={tx.waterfall} columns={[asset,tx.weight,tx.signedShock,tx.contribution]} rows={rows.map((row,i) => [row.label,percentage(weights[i]),percentage(shocks[i]),row.value])}
      total={[tx.total,100,null,percentage(scenarioReturn)]} formats={[undefined,f.visible,f.visible,f.visible]} locale={locale} filename="pfl-direct-stress" weightsOnly />
    <DataTable title={tx.gross} columns={[tx.metrics,tx.before,tx.after,tx.delta]} locale={locale} rows={[[tx.gross,100,100*capital,percentage(scenarioReturn)]]} formats={[undefined,f.visible,f.visible,f.visible]} filename="pfl-stress-capital" weightsOnly />
  </Panel>;
}

export type Comparison = { label: string; before: number | null; after: number | null; unit: "%" | "×" | "" };
export function Comparisons({ title, items, locale, f, name, experimental = false }: Presentation & {
  title: string; items: Comparison[]; name: string; experimental?: boolean;
}) {
  const tx = visualText[locale], after = experimental ? tx.target : tx.after;
  const rows: Cell[][] = items.map(item => {
    const delta = item.before !== null && item.after !== null ? item.after - item.before : null;
    return [item.label, item.before, item.after, delta, delta !== null && item.before !== 0 && item.before !== null && Number.isFinite(delta * 100 / item.before) ? delta * 100 / item.before : null];
  });
  const comparisonValue = (value: number, row: readonly Cell[]) => {
    const item = items.find(entry => entry.label === row[0]);
    if (!item) return f.visible(value);
    const format = item.unit === "×" || item.label === "HHI" ? f.ratio : f.visible;
    return format(value) + (item.unit === "%" ? " %" : item.unit);
  };
  const difference = (value: number, row: readonly Cell[]) => {
    const item = items.find(entry => entry.label === row[0]);
    if (item?.unit === "%") return f.visible(value) + " pp";
    return comparisonValue(value, row);
  };
  return <Panel id={name} title={title}>
    <div className={styles.comparison}>{items.map(item => <div key={item.label}>
      <h4 className="text-sm font-semibold">{item.label}</h4>
      <Bars rows={[{label:item.label,values:[item.before,item.after]}]} title={item.label} labels={[tx.before,after]} locale={locale} format={value => (item.unit === "×" || item.label === "HHI" ? f.ratio(value) : f.visible(value)) + (item.unit === "%" ? " %" : item.unit)} />
    </div>)}</div>
    <DataTable title={title} columns={[tx.metrics,tx.before,after,tx.delta,tx.relative]} rows={rows} locale={locale} formats={[undefined,comparisonValue,comparisonValue,difference,f.visible]} filename={name} />
  </Panel>;
}

export function PairedWeights({ ids, before, after, title, metric, locale, f, contributions = false }: Presentation & {
  ids: string[]; before: (number | null)[]; after: (number | null)[]; title: string; metric: string; contributions?: boolean;
}) {
  const tx = visualText[locale], asset = locale === "es" ? "Activo" : "Asset";
  const name = contributions ? "pfl-experiment-pcr" : "pfl-experiment-weights";
  return <Panel id={name} title={title}>
    <Bars rows={ids.map((label,i) => ({label,values:[before[i],after[i]]}))} title={title} locale={locale} labels={[tx.before,tx.target]} format={f.visiblePct} axisFormat={f.visiblePct} />
    <DataTable title={title} columns={[asset,metric+" · "+tx.before,metric+" · "+tx.target,tx.delta+" (pp)"]} rows={ids.map((id,i) =>
      [id,percentage(before[i]),percentage(after[i]),before[i] == null || after[i] == null ? null : percentage(after[i]! - before[i]!)])}
      formats={[undefined,f.visible,f.visible,f.visible]} filename={name} weightsOnly={!contributions} locale={locale} />
  </Panel>;
}

export function Evidence({ locale, f, ids, history, qualified, synthetic, sample }: Presentation & {
  ids: string[]; history: readonly HistoryObservation[]; qualified: boolean; sample: readonly CoverageSpan[];
}) {
  const nature=useHistoryNature(locale,!!synthetic);
  const tx = visualText[locale];
  const rows = useMemo(() => {
    const grouped = new Map<string, HistoryObservation[]>();
    for (const row of history) {
      const series = grouped.get(row.assetId);
      if (series) series.push(row);
      else grouped.set(row.assetId, [row]);
    }
    const active = new Set(ids);
    return [...new Set([...ids, ...grouped.keys()])].map(id => {
      const series = grouped.get(id) ?? [];
      return { id, meta: series[0], active: active.has(id), ...coverageForSeries(series) };
    });
  }, [history, ids]);
  const labels = locale === "es" ? {
    asset: "Activo", origin: "Procedencia", unqualified: "Admisión estadística pendiente o incompatible",
    rule: "Cobertura por activo entre su primera y última valoración. Las sesiones esperadas son de lunes a viernes, salvo cierres declarados. Entre observaciones separadas por más de siete días con sesiones esperadas se muestra un periodo sin cobertura. El calendario es el declarado en los datos.",
  } : {
    asset: "Asset", origin: "Provenance", unqualified: "Statistical admission pending or incompatible",
    rule: "Coverage uses each asset's first to last valuation. Expected sessions are weekdays excluding declared closures. More than seven days between observations with expected sessions forms an uncovered period. The calendar is the one declared in the data.",
  };
  return <Panel id="evidence" title={tx.coverage}>
    <p className="text-sm text-muted">{tx.latest} · {nature}</p>
    {!history.length && <p className="mt-2 text-sm">{tx.historyPending}</p>}
    <CoverageTimeline locale={locale} series={rows} sample={sample} />
    <DataTable title={tx.coverage} columns={[labels.asset,tx.from,tx.to,tx.valuations,tx.expected,tx.absent,tx.coverageShare,tx.intervals,tx.longestGap,tx.reporting,tx.frequency,tx.calendar,tx.basis,tx.status]}
      rows={rows.map(row => [row.id,row.start ?? null,row.end ?? null,row.dates.length,row.expected,row.absent,percentage(row.fraction),
        row.compatible ? row.intervals.length : null,row.largestGap,row.meta?.currency ?? null,row.meta?.frequency ?? null,row.meta?.calendar ?? null,row.meta?.returnBasis ?? null,
        !row.meta ? tx.noSeries : !row.active ? tx.inactive : qualified ? tx.compatible : labels.unqualified])}
      locale={locale} formats={[undefined,undefined,undefined,f.number,f.number,f.number,f.visible,f.number,f.number]} filename="pfl-data-evidence" />
    {!!history.length && <details className="mt-3 text-sm">
      <summary className="min-h-11 cursor-pointer pt-2">{tx.conditions}</summary>
      <p className="mb-2">{labels.rule}</p>
      <dl className="space-y-2">{rows.map(row => row.meta && <div key={row.id}><dt className="font-semibold">{row.id}</dt>
        <dd className="break-words">{labels.origin} · {row.meta.source} · {row.meta.provenance}</dd>
        <dd>{tx.calendar} · {row.meta.calendar || tx.unavailable} · {tx.declaredClosures} · {row.closed.length}</dd>
        {!row.compatible && <dd>{tx.pointsOnly}</dd>}
        {row.missing.length > 0 && <dd>{tx.missingSessions} · {row.missing.slice(0,12).join(", ")}{row.missing.length > 12 ? " …" : ""}</dd>}
        {row.uncovered.length > 0 && <dd>{tx.incomplete} · {row.uncovered.map(interval => `${interval.start} → ${interval.end}`).join(" · ")}</dd>}
      </div>)}</dl>
    </details>}
  </Panel>;
}

type DrawdownInspection = PathMarkers & {
  maximum_drawdown: number; recovery_status: string; time_to_trough: { calendar_days: number; observations: number } | null;
  recovery_time: { calendar_days: number; observations: number } | null; total_underwater: { calendar_days: number; observations: number } | null;
};

export function ObservedPath({ dates, wealth, drawdown, locale, f, synthetic, replay }: Presentation & {
  dates: string[]; wealth: number[]; drawdown?: DrawdownInspection; replay?: { episode: string; requested: string; effective: string; total: number };
}) {
  const nature=useHistoryNature(locale,!!synthetic);
  const tx = visualText[locale];
  const states: Record<string, string> = {
    NO_DRAWDOWN: tx.noObserved,
    RECOVERED: locale === "es" ? "Recuperado" : "Recovered",
    NOT_RECOVERED_BY_AS_OF: locale === "es" ? "Sin recuperar al cierre" : "Unrecovered as of last date",
  };
  return <Panel id={replay ? "replay-path" : "observed-series"} title={replay ? tx.replay : tx.index}>
    <TimeSeries dates={dates} series={wealth} markers={drawdown} name={replay ? "pfl-replay-dates" : "pfl-history-dates"}
      synthetic={!!synthetic} format={f} locale={locale} />
    {replay && <DataTable title={tx.replay} columns={[tx.episode,tx.requested,tx.dates,tx.valuations,tx.return,tx.drawdown,tx.worstRecovery,tx.dataNature]} locale={locale}
      rows={[[replay.episode,replay.requested,replay.effective,dates.length,percentage(replay.total),percentage(drawdown?.maximum_drawdown),
        drawdown ? states[drawdown.recovery_status] : null,nature]]}
      formats={[undefined,undefined,undefined,f.number,f.visible,f.visible]} filename="pfl-episode" />}
    {drawdown && <div className="mt-4">
      <p className="text-sm font-semibold">{tx.worstRecovery} · {states[drawdown.recovery_status]}</p>
      {drawdown.underwater_periods.filter(period => period.end_date === null && period.trough_date !== drawdown.trough_date).map(period =>
        <p key={period.start_date} className="text-sm">{tx.openUnderwater} · {period.start_date} → {dates.at(-1)} · {f.visiblePct(period.depth)}</p>)}
      <DataTable title={tx.drawdown} columns={[tx.peak,tx.trough,tx.drawdown,tx.recovered,tx.under+" ("+tx.days+")"]} locale={locale}
        rows={[[drawdown.peak_date,drawdown.trough_date,percentage(drawdown.maximum_drawdown),drawdown.recovery_date,drawdown.total_underwater?.calendar_days ?? null]]}
        formats={[undefined,undefined,f.visible,undefined,f.number]} filename={replay ? "pfl-replay-drawdown" : "pfl-drawdown"} />
      {drawdown.total_underwater && <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
        {[[locale === "es" ? "Hasta el mínimo" : "To trough",drawdown.time_to_trough],[tx.recovered,drawdown.recovery_time],[tx.under,drawdown.total_underwater]].map(([label,duration]) => <div key={String(label)}><dt>{String(label)}</dt><dd>{duration && typeof duration !== "string" ? duration.calendar_days + " " + tx.days.toLowerCase() + " · " + duration.observations + " " + tx.observed.toLowerCase() : "—"}</dd></div>)}
      </dl>}
    </div>}
  </Panel>;
}
