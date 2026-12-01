"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { Locale } from "@/lib/portfolio-fragility/format";
import { chartScale } from "@/lib/portfolio-fragility/chart-scale";
import { contextualCsv, type Cell, type ExportContext } from "@/lib/portfolio-fragility/export-csv";
import type { CoverageSpan, SeriesCoverage } from "@/lib/portfolio-fragility/coverage";
import styles from "./LabVisuals.module.css";

export type { Cell };
export const ExportScope = createContext<ExportContext | null>(null);
type Axis = (value: number) => string;
export const visualText = {
  es: {
    csv: "Descargar CSV", unavailable: "No disponible", sort: "Ordenar por", date: "Fecha", index: "Capital indexado (base 100)",
    drawdown: "Drawdown (%)", dateControl: "Inspeccionar fecha", capital: "Composición y concentración",
    behavior: "Comportamiento histórico", risk: "Contribuciones al riesgo", stress: "Estrés hipotético",
    experiment: "Experimentos de cartera", replay: "Replay histórico", coverage: "Evidencia por activo",
    weight: "Peso (%)", cumulative: "Peso acumulado (%)", hhiPart: "Contribución al HHI",
    allocation: "Distribución de capital", ranked: "Peso por posición", nominalVsEffective: "Posiciones nominales y efectivas",
    nominal: "Nominales", effective: "Efectivas", correlation: "Correlaciones observadas", stressedCorrelation: "Correlaciones estresadas",
    undefinedPair: "Correlación indefinida para pares con volatilidad cero.", riskShares: "Capital y contribución a la volatilidad (%)",
    diverging: "Contribución componente (pp de volatilidad)", weightedVol: "Volatilidad ponderada y conjunta (%)",
    individual: "Suma ponderada", combined: "Conjunta", synthetic: "Datos sintéticos", historical: "Histórico local",
    peak: "Máximo", trough: "Mínimo", recovered: "Recuperación", days: "Días", delta: "Diferencia",
    ratio: "Ratio de diversificación", before: "Original", after: "Escenario", annualized: "Volatilidad anualizada (%) · 252",
    dates: "Ventana efectiva", calendar: "Calendario", reporting: "Moneda", frequency: "Frecuencia declarada", status: "Estado",
    compatible: "Serie activa", inactive: "Serie no utilizada", incomplete: "Sin cobertura", points: "pp",
    estimated: "Período de estimación", noRisk: "Una volatilidad observada de cero no mide el riesgo económico.",
    unavailableRatio: "Las contribuciones y el ratio quedan indefinidos en el umbral metodológico de volatilidad.",
    historyPending: "Carga un histórico para consultar la cobertura.", methodology: "Contrato candidato de métricas observadas",
    signedShock: "Shock (%)", contribution: "Contribución (pp)", waterfall: "Puente del capital por contribuciones",
    from: "Inicio", to: "Fin", relative: "Variación relativa (%)", gross: "Capital resultante (base 100)",
    observed: "Observaciones", under: "Tiempo total bajo máximo", episode: "Episodio", return: "Retorno (%)",
    latest: "Valores declarados", groupWeight: "Capital por grupo", membership: "Activos", conditions: "Identidad, calendario y procedencia",
    basis: "Base", noObserved: "Sin drawdown fuera de la tolerancia numérica", allDates: "Serie numérica", evidenceData: "Cobertura temporal",
    exact: "Precisión completa", valuations: "Valoraciones", expected: "Sesiones esperadas", absent: "Sesiones ausentes",
    coverageShare: "Cobertura (%)", intervals: "Intervalos", longestGap: "Mayor periodo sin cobertura (días)",
    missingSessions: "Sesiones sin valoración", declaredClosures: "Cierres declarados", noSeries: "Sin histórico",
    pointsOnly: "Fechas observadas, sin inferir continuidad", usedSample: "Muestra utilizada",
    requested: "Ventana solicitada", worstRecovery: "Recuperación del drawdown máximo", dataNature: "Naturaleza de los datos",
    openUnderwater: "Periodo abierto al cierre", total: "Total", metrics: "Métrica", historyCount: "N.º de observaciones", target: "Experimento",
  },
  en: {
    csv: "Download CSV", unavailable: "Unavailable", sort: "Sort by", date: "Date", index: "Indexed wealth (base 100)",
    drawdown: "Drawdown (%)", dateControl: "Inspect date", capital: "Composition and concentration",
    behavior: "Historical behaviour", risk: "Risk contributions", stress: "Hypothetical stress",
    experiment: "Portfolio experiments", replay: "Historical replay", coverage: "Evidence by asset",
    weight: "Weight (%)", cumulative: "Cumulative weight (%)", hhiPart: "HHI contribution",
    allocation: "Capital allocation", ranked: "Weight by holding", nominalVsEffective: "Nominal and effective holdings",
    nominal: "Nominal", effective: "Effective", correlation: "Observed correlations", stressedCorrelation: "Stressed correlations",
    undefinedPair: "Correlation is undefined for pairs with zero volatility.", riskShares: "Capital and share of volatility (%)",
    diverging: "Component contribution (volatility pp)", weightedVol: "Weighted and portfolio volatility (%)",
    individual: "Weighted sum", combined: "Portfolio", synthetic: "Synthetic data", historical: "Local history",
    peak: "Peak", trough: "Trough", recovered: "Recovery", days: "Days", delta: "Difference",
    ratio: "Diversification ratio", before: "Original", after: "Scenario", annualized: "Annualized volatility (%) · 252",
    dates: "Effective window", calendar: "Calendar", reporting: "Currency", frequency: "Declared frequency", status: "Status",
    compatible: "Active series", inactive: "Unused series", incomplete: "Missing coverage", points: "pp",
    estimated: "Estimation window", noRisk: "Zero observed volatility does not measure economic risk.",
    unavailableRatio: "Contributions and the ratio are undefined at the methodological volatility threshold.",
    historyPending: "Import history to inspect coverage.", methodology: "Observed-metrics candidate contract",
    signedShock: "Shock (%)", contribution: "Contribution (pp)", waterfall: "Capital bridge by contribution",
    from: "Start", to: "End", relative: "Relative change (%)", gross: "Resulting capital (base 100)",
    observed: "Observations", under: "Total time under peak", episode: "Episode", return: "Return (%)",
    latest: "Declared values", groupWeight: "Capital by group", membership: "Assets", conditions: "Identity, calendar and provenance",
    basis: "Basis", noObserved: "No drawdown outside the numeric tolerance", allDates: "Numeric series", evidenceData: "Observation coverage",
    exact: "Full precision", valuations: "Valuations", expected: "Expected sessions", absent: "Missing sessions",
    coverageShare: "Coverage (%)", intervals: "Intervals", longestGap: "Longest uncovered period (days)",
    missingSessions: "Sessions without a valuation", declaredClosures: "Declared closures", noSeries: "No history",
    pointsOnly: "Observed dates, with no inferred continuity", usedSample: "Sample used",
    requested: "Requested window", worstRecovery: "Maximum drawdown recovery", dataNature: "Data nature",
    openUnderwater: "Underwater period open at close", total: "Total", metrics: "Metric", historyCount: "Observations", target: "Experiment",
  },
} as const;

export function useHistoryNature(locale:Locale,synthetic:boolean) {
  const scope=useContext(ExportScope);
  if (scope?.historyOrigin==="PUBLIC_PROVIDER") return locale==="es"?"Índices públicos de ETFIQ":"ETFIQ public indices";
  return synthetic?visualText[locale].synthetic:visualText[locale].historical;
}

export function DataTable({ title, columns, rows, locale, formats = [], total, filename, note, heat = false, weightsOnly = false }: {
  title: string; columns: string[]; rows: Cell[][]; locale: Locale;
  formats?: (((value: number, row: readonly Cell[]) => string) | undefined)[]; total?: Cell[]; filename?: string; note?: string; heat?: boolean; weightsOnly?: boolean;
}) {
  const text = visualText[locale];
  const [sort, setSort] = useState<{ index: number; descending: boolean }>();
  const scope = useContext(ExportScope);
  const [exact, setExact] = useState(false);
  const sorted = useMemo(() => {
    const indexed = rows.map((row, i) => ({ row, i }));
    if (!sort) return indexed;
    return indexed.sort((a, b) => {
      const left = a.row[sort.index], right = b.row[sort.index];
      if (left === null || right === null) return left === right ? a.i - b.i : left === null ? 1 : -1;
      const direction = typeof left === "number" && typeof right === "number"
        ? left - right : String(left).localeCompare(String(right), locale, { numeric: true });
      return direction * (sort.descending ? -1 : 1) || a.i - b.i;
    });
  }, [rows, sort, locale]);
  const stringify = (cell: Cell, i: number, row: readonly Cell[]) => cell === null ? "—" : typeof cell === "number" ? exact ? String(cell) : formats[i]?.(cell, row) ?? String(cell) : cell;
  function download() {
    if (!scope || !filename) return;
    const context = weightsOnly ? {
      module: scope.module, nature: scope.portfolioNature ?? "WEIGHTS_ONLY", composition: scope.composition, currency: scope.valuation ? scope.currency : undefined, valuation: scope.valuation,
      analysisDate: scope.analysisDate, historyOrigin: "WEIGHTS_ONLY",
      hypothetical: scope.hypothetical, stress: scope.stress, experiment: scope.experiment,
      limitations: ["WEIGHTS_BASED", ...(Array.isArray(scope.limitations) ? scope.limitations.filter(s=>typeof s==="string" && /PARTIAL|NAV|EXPOSURE|AMENDED|USER_EDIT/.test(s)) : [])],
    } : scope;
    const file = contextualCsv(filename, columns, sorted.map(({ row }) => row), total, context, new Date().toISOString());
    const url = URL.createObjectURL(new Blob([file.content], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = file.filename;
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div data-pfl-table={filename || undefined}>
    <div className={styles.tableWrap} tabIndex={0} role="region" aria-label={title}>
      <table className={styles.table + (heat ? " " + styles.heat : "")}>
        <caption className="sr-only">{title}</caption>
        <thead><tr>{columns.map((label, index) =>
          <th key={label} scope="col" aria-sort={sort?.index === index ? sort.descending ? "descending" : "ascending" : undefined}>
            {heat ? label : <button type="button" aria-label={text.sort + " " + label} onClick={() => setSort({ index, descending: sort?.index === index ? !sort.descending : typeof rows[0]?.[index] === "number" })}>{label} {sort?.index === index && <span aria-hidden>{sort.descending ? "↓" : "↑"}</span>}</button>}
          </th>)}</tr></thead>
        <tbody>{sorted.map(({ row, i }) => <tr key={i}>{row.map((cell, j) => {
          if (j === 0) return <th key={j} scope="row">{stringify(cell, j, row)}</th>;
          const background = heat && typeof cell === "number" ? cell >= 0
            ? `rgba(34,103,88,${0.1 + 0.86 * cell})`
            : `rgba(151,74,44,${0.1 - 0.86 * cell})` : undefined;
          const label = cell === null ? text.unavailable : stringify(cell, j, row);
          return <td key={j} style={background ? { background } : undefined} title={typeof cell === "number" ? String(cell) : label} data-pfl-raw={typeof cell === "number" ? cell : undefined}
            data-negative={typeof cell === "number" && cell < 0 || undefined} data-unavailable={cell === null || undefined}>
            {heat ? <span aria-label={label}>{stringify(cell, j, row)}</span> : <>{stringify(cell, j, row)}{cell === null && <span className="sr-only">{text.unavailable}</span>}</>}
          </td>;
        })}</tr>)}</tbody>
        {total && <tfoot><tr>{total.map((cell, i) => i ? <td key={i}>{stringify(cell, i, total)}</td> : <th key={i} scope="row">{stringify(cell, i, total)}</th>)}</tr></tfoot>}
      </table>
    </div>
    {note && <p className="mt-2 text-xs text-muted">{note}</p>}
    {filename && scope && <div className={styles.tableActions}>
      <button className={styles.export} type="button" onClick={download}>{text.csv}</button>
      <button className={styles.export} type="button" aria-pressed={exact} onClick={() => setExact(current => !current)}>{text.exact}</button>
    </div>}
  </div>;
}

export function Panel({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return <div data-pfl-panel={id} className={styles.panel}><h3>{title}</h3>{children}</div>;
}

export type ChartRow = { label: string; values: (number | null)[] };

function NumericAxis({ scale, format }: { scale: ReturnType<typeof chartScale>; format: Axis }) {
  return <div className={styles.numericAxis} data-pfl-axis>
    {scale.ticks.map(({ value, position }) => <span key={value} data-pfl-tick={value} data-pfl-side={position === 0 ? "start" : position === 100 ? "end" : undefined} style={{ left: position + "%" }}>
      <i /><span>{format(value)}</span>
    </span>)}
  </div>;
}

function BarTrack({ description, value, track, secondary, origin }: {
  description: string; value: number | null; track: { left: number; width: number }; secondary?: boolean; origin: number;
}) {
  return <div className={styles.track} role="group" tabIndex={0} aria-label={description} title={description} data-pfl-value={value ?? undefined}>
    <span className={styles.origin} aria-hidden data-pfl-origin style={{left: origin + "%"}} />
    {value !== null ? <i data-pfl-bar className={value < 0 ? styles.negative : secondary ? styles.secondary : styles.positive}
      style={{ left: track.left + "%", width: track.width + "%" }} /> : <span className="text-xs text-muted">—</span>}
    <span className={styles.hoverValue} role="tooltip">{description}</span>
  </div>;
}

export function Bars({ rows, title, labels, format, axisFormat = format, locale, scale }: {
  rows: ChartRow[]; title: string; labels: string[]; format: Axis; axisFormat?: Axis; locale: Locale; scale?: [number, number];
}) {
  const geometry = chartScale(rows.flatMap(row => row.values), scale);
  return <figure aria-label={title} data-pfl-chart="bars">
    {labels.length > 1 && <div className={styles.legend}>{labels.map((label, i) => <span key={label}><i className={i ? styles.secondary : styles.positive} />{label}</span>)}</div>}
    <div className={styles.bars}>{rows.map(row => <div className={styles.barRow} key={row.label}>
      <strong>{row.label}</strong><div className={styles.tracks}>{row.values.map((value, i) => {
        const description = `${row.label} · ${labels[i] ?? title} · ${value === null ? visualText[locale].unavailable : format(value)}`;
        return <BarTrack key={i} description={description} value={value} track={geometry.range(0, value ?? 0)} origin={geometry.zero} secondary={i > 0} />;
      })}</div>
    </div>)}</div>
    <NumericAxis scale={geometry} format={axisFormat} />
  </figure>;
}

const colors = ["#194b41", "#487364", "#88704c", "#779386", "#ba9b71", "#a4b1a2"];

export function CapitalStrip({ rows, format, title }: { rows: { label: string; value: number }[]; format: Axis; title: string }) {
  return <figure aria-label={title} data-pfl-chart="capital-strip"><div className={styles.stack}>{rows.filter(row => row.value > 0).map((row, i) =>
    <span key={row.label} role="img" tabIndex={0} aria-label={row.label + " " + format(row.value)} title={row.label + " " + format(row.value)} data-pfl-value={row.value} style={{ flex: row.value, background: colors[i % colors.length] }} />
  )}</div></figure>;
}

export function CapitalPie({ rows, title, format }: { rows: { label: string; value: number }[]; title: string; format: Axis }) {
  const positive = rows.filter(row => row.value > 0);
  if (!positive.length) return null;
  const sum = positive.reduce((total, row) => total + row.value, 0);
  let cursor = 0;
  const slices: { label: string; value: number; start: number; end: number; color: string }[] = [];
  for (const [index, row] of positive.entries()) {
    const start = cursor;
    cursor = index === positive.length - 1 ? 100 : Math.min(100, cursor + 100 * (row.value / sum));
    slices.push({ ...row, start, end: cursor, color: colors[index % colors.length] });
  }
  return <figure className={styles.pieLayout} aria-label={title} data-pfl-chart="pie">
    <div className={styles.pie} aria-hidden style={{background: `conic-gradient(${slices.map(slice => `${slice.color} ${slice.start}% ${slice.end}%`).join(",")})`}} />
    <ul className={styles.pieLegend}>{slices.map(slice => <li key={slice.label} data-pfl-value={slice.value} title={String(slice.value)}>
      <i aria-hidden style={{background: slice.color}} /><span>{slice.label}</span><strong>{format(slice.value)}</strong>
    </li>)}</ul>
  </figure>;
}

export function CapitalWaterfall({ rows, final, format, from, to, title }: {
  rows: { label: string; value: number }[]; final: number; format: Axis; from: string; to: string; title: string;
}) {
  let current = 100;
  const steps = [{ label: from, start: 0, end: 100 }];
  for (const row of rows) {
    const next = current + row.value;
    steps.push({ label: row.label, start: current, end: next });
    current = next;
  }
  steps.push({ label: to, start: 0, end: final });
  const geometry = chartScale(steps.flatMap(row => [row.start, row.end]));
  return <figure aria-label={title} data-pfl-chart="waterfall">
    <div className={styles.bars}>{steps.map((row, i) => {
      const terminal = i === 0 || i === steps.length - 1;
      const value = terminal ? row.end : rows[i - 1].value;
      const description = `${row.label} · ${format(value)} · ${format(row.start)} → ${format(row.end)}`;
      return <div key={i} className={styles.barRow}><strong>{row.label}</strong>
        <BarTrack description={description} value={value} track={geometry.range(row.start, row.end)} origin={geometry.zero} secondary={!terminal} />
      </div>;
    })}</div>
    <NumericAxis scale={geometry} format={format} />
  </figure>;
}

export type PathMarkers = { peak_date: string | null; trough_date: string | null; recovery_date: string | null;
  underwater_periods: { start_date: string; end_date: string | null; trough_date: string; depth: number }[]; drawdown: number[] };
export function TimeSeries({ dates, series, markers, locale, format, synthetic, name }: {
  dates: string[]; series: number[]; markers?: PathMarkers; locale: Locale; format: { visible: Axis; visiblePct: Axis }; synthetic: boolean; name: string;
}) {
  const nature=useHistoryNature(locale,synthetic);
  const tx = visualText[locale];
  const [inspect, setInspect] = useState(dates.length - 1);
  const [showRows, setShowRows] = useState(false);
  const selected = Math.max(0, Math.min(inspect, dates.length - 1));
  const epoch = useMemo(() => dates.map(day => Date.parse(day)), [dates]);
  const first = epoch[0], last = epoch.at(-1)!;
  // Extreme finite engine levels can exceed the visual base-100 range. Keep the
  // original per-unit values in that case instead of rendering Infinity.
  const canIndex = series.every(value => Number.isFinite(value * 100));
  const wealth = canIndex ? series.map(value => value * 100) : series;
  const wealthLabel = canIndex ? tx.index : locale === "es" ? "Capital por unidad inicial (base 1)" : "Wealth per initial unit (base 1)";
  const drawdown = markers?.drawdown;
  const x = (time: number) => 24 + 512 * ((time - first) / (last - first || 1));
  const pointValue = (label: string, value?: string | null) => value
    ? { label, date: value, index: dates.indexOf(value) }
    : null;
  const points = [pointValue(tx.peak, markers?.peak_date), pointValue(tx.trough, markers?.trough_date), pointValue(tx.recovered, markers?.recovery_date)].filter((item): item is NonNullable<typeof item> => item !== null && item.index >= 0);
  function line(values: number[], label: string, axis: Axis, isDrawdown: boolean) {
    const max = isDrawdown ? 0 : Math.max(...values);
    const min = Math.min(...values);
    const y = (value: number) => max === min ? isDrawdown ? 10 : 73 : 139 - 129 * ((value - min) / (max - min));
    const d = values.map((value, i) => `${i && epoch[i] - epoch[i - 1] <= 604_800_000 ? "L" : "M"}${x(epoch[i])},${y(value)}`).join(" ");
    return <figure aria-label={label} data-pfl-chart={isDrawdown ? "drawdown" : "path"}>
      <div className={styles.axis}><strong>{label}</strong><span>{axis(min)} – {axis(max)}</span></div>
      <svg className={styles.chart} viewBox="0 0 560 149" aria-hidden="true" onPointerMove={event => {
        const box = event.currentTarget.getBoundingClientRect();
        const ratio = ((event.clientX - box.left) * 560 / box.width - 24) / 512;
        const time = first + (last - first) * ratio;
        let below = 0, above = epoch.length - 1;
        while (below + 1 < above) {
          const middle = Math.floor((below + above) / 2);
          if (epoch[middle] < time) below = middle; else above = middle;
        }
        setInspect(time - epoch[below] <= epoch[above] - time ? below : above);
      }}>
        {markers?.underwater_periods.map(period => <rect key={period.start_date} x={x(Date.parse(period.start_date))} y={10}
          width={Math.max(0, x(period.end_date ? Date.parse(period.end_date) : last) - x(Date.parse(period.start_date)))} height={129} fill="#dac4a3" opacity=".26" />)}
        {[10,73,139].map(lineY => <line key={lineY} x1={24} y1={lineY} x2={536} y2={lineY} stroke={lineY === 10 && isDrawdown ? "#9e4a30" : "#cccec1"} />)}
        <path d={d} stroke={isDrawdown ? "#92412e" : "#245c50"} strokeWidth={2} fill="none" />
        <line x1={x(epoch[selected])} y1={10} x2={x(epoch[selected])} y2={139} stroke="#7d785e" strokeDasharray="3 3" />
        {points.map(point => <circle key={point.label} cx={x(epoch[point.index])} cy={y(values[point.index])} r={4} fill="#683f24"><title>{point.label} · {point.date} · {axis(values[point.index])}</title></circle>)}
        <circle cx={x(epoch[selected])} cy={y(values[selected])} r={3.5} fill="#183b31" />
      </svg>
      <div className={styles.axis}><span>{dates[0]}</span><span>{dates.at(-1)}</span></div>
    </figure>;
  }
  if (!dates.length || dates.length !== series.length) return null;
  return <div data-pfl-series={name}>
    <p className="text-xs text-muted">{nature}</p>
    {line(wealth, wealthLabel, format.visible, false)}{drawdown && line(drawdown, tx.drawdown, format.visiblePct, true)}
    <label className="block text-sm">{tx.dateControl}<input aria-valuetext={dates[selected]} type="range" className={styles.timeControl} min={0} max={dates.length - 1} step={1} value={selected} onChange={event => setInspect(Number(event.target.value))} /></label>
    <output className={styles.timeReadout} data-pfl-date={dates[selected]} title={String(wealth[selected])} data-pfl-wealth={wealth[selected]} data-pfl-drawdown={drawdown?.[selected] ?? undefined}>{dates[selected]} · {format.visible(wealth[selected])}{drawdown && " · " + format.visiblePct(drawdown[selected])}</output>
    {points.length > 0 && <p className={styles.legend}>{points.map(point => <span key={point.label}>{point.label} · {point.date}</span>)}</p>}
    <details className="mt-3 text-sm" onToggle={e => setShowRows(e.currentTarget.open)}><summary className="min-h-11 cursor-pointer pt-2">{tx.allDates}</summary>
      {showRows && <DataTable title={tx.allDates} columns={[tx.date, wealthLabel, tx.drawdown]} rows={dates.map((date, i) => [date, wealth[i], drawdown?.[i] == null ? null : drawdown[i] * 100])} formats={[undefined, format.visible, format.visible]} locale={locale} filename={name} />}
    </details>
  </div>;
}

export type Coverage = SeriesCoverage & { id: string; active: boolean };

export function CoverageTimeline({ series, locale, sample }: { series: Coverage[]; locale: Locale; sample: readonly CoverageSpan[] }) {
  const tx = visualText[locale];
  const starts = series.flatMap(row => row.start ? [row.start] : []).sort();
  const ends = series.flatMap(row => row.end ? [row.end] : []).sort();
  const first = starts[0], last = ends.at(-1);
  if (!first || !last) return null;
  const start = Date.parse(first), range = Date.parse(last) - start;
  const coordinate = (date: string) => range === 0 ? 50 : 100 * (Date.parse(date) - start) / range;
  const span = (interval: CoverageSpan) => ({ left: coordinate(interval.start) + "%", width: (coordinate(interval.end) - coordinate(interval.start)) + "%" });
  const markerPath = (dates: readonly string[], y: number) => dates.map(date => `M${coordinate(date)},${y}v4`).join("");
  const labels = [tx.valuations, tx.missingSessions, tx.incomplete, tx.declaredClosures, tx.usedSample];
  return <figure aria-label={tx.evidenceData} data-pfl-chart="coverage" className={styles.bars}>
    <div className={styles.legend}>{labels.map((label, i) => <span key={label}><i className={styles.coverageKey} data-coverage-key={i} />{label}</span>)}</div>
    {series.map(row => <div key={row.id} className={styles.barRow} data-pfl-coverage-asset={row.id}><strong>{row.id}</strong>
      {row.dates.length ? <div className={styles.coverageTrack} role="group" tabIndex={0}
        aria-label={`${row.id} · ${row.start} → ${row.end} · ${row.dates.length} ${tx.valuations} · ${row.compatible ? `${row.intervals.length} ${tx.intervals} · ${row.absent} ${tx.absent}` : tx.pointsOnly}`}>
        {row.uncovered.map(interval => <span key={interval.start} data-pfl-uncovered={`${interval.start}/${interval.end}`} style={span(interval)} />)}
        {row.intervals.map(interval => <span key={interval.start} data-pfl-covered={`${interval.start}/${interval.end}`} style={span(interval)} title={`${interval.start} → ${interval.end}`} />)}
        {row.active && sample.map(interval => <span key={interval.start} data-pfl-sample={`${interval.start}/${interval.end}`} style={span(interval)} />)}
        <svg viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true">
          {!row.compatible && <path d={markerPath(row.dates, 4)} data-pfl-observed-points stroke="#235548" />}
          {!!row.missing.length && <path d={markerPath(row.missing, 4)} data-pfl-missing-points stroke="#9d3e27" />}
          {!!row.closed.length && <path d={markerPath(row.closed, 0)} data-pfl-closed-points stroke="#765325" />}
        </svg>
      </div> : <span className="text-xs text-muted">{tx.noSeries}</span>}
    </div>)}
    <div className={styles.axis}><span>{first}</span><span>{last}</span></div>
  </figure>;
}
