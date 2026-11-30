"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import type { Locale } from "@/lib/portfolio-fragility/format";
import styles from "./LabVisuals.module.css";

export type Cell = string | number | null;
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
    ratio: "Ratio de diversificación", before: "Original", after: "Escenario", annualized: "Volatilidad anualizada (%)",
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
    total: "Total", metrics: "Métrica", historyCount: "N.º de observaciones", target: "Experimento",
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
    ratio: "Diversification ratio", before: "Original", after: "Scenario", annualized: "Annualized volatility (%)",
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
    total: "Total", metrics: "Metric", historyCount: "Observations", target: "Experiment",
  },
} as const;

function csvField(value: Cell) {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  const safe = /^[\s]*[=+\-@\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function DataTable({ title, columns, rows, locale, formats = [], total, filename, note, heat = false }: {
  title: string; columns: string[]; rows: Cell[][]; locale: Locale;
  formats?: (Axis | undefined)[]; total?: Cell[]; filename?: string; note?: string; heat?: boolean;
}) {
  const text = visualText[locale];
  const [sort, setSort] = useState<{ index: number; descending: boolean }>();
  const sorted = rows.map((row, i) => ({ row, i }));
  if (sort) sorted.sort((a, b) => {
    const left = a.row[sort.index], right = b.row[sort.index];
    if (left === null || right === null) return left === right ? a.i - b.i : left === null ? 1 : -1;
    const direction = typeof left === "number" && typeof right === "number"
      ? left - right : String(left).localeCompare(String(right), locale, { numeric: true });
    return direction * (sort.descending ? -1 : 1) || a.i - b.i;
  });
  const stringify = (cell: Cell, i: number) => cell === null ? "—" : typeof cell === "number" ? formats[i]?.(cell) ?? String(cell) : cell;
  function download() {
    const content = [[...columns], ...sorted.map(({ row }) => row), ...(total ? [total] : [])]
      .map(row => row.map(csvField).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = (filename || "pfl-table") + ".csv";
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
          if (j === 0) return <th key={j} scope="row">{stringify(cell, j)}</th>;
          const background = heat && typeof cell === "number" ? cell >= 0
            ? `rgba(34,103,88,${0.1 + 0.86 * cell})`
            : `rgba(151,74,44,${0.1 - 0.86 * cell})` : undefined;
          const label = cell === null ? text.unavailable : stringify(cell, j);
          return <td key={j} style={background ? { background } : undefined} title={label}
            data-negative={typeof cell === "number" && cell < 0 || undefined} data-unavailable={cell === null || undefined}>
            {heat ? <span aria-label={label}>{stringify(cell, j)}</span> : <>{stringify(cell, j)}{cell === null && <span className="sr-only">{text.unavailable}</span>}</>}
          </td>;
        })}</tr>)}</tbody>
        {total && <tfoot><tr>{total.map((cell, i) => i ? <td key={i}>{stringify(cell, i)}</td> : <th key={i} scope="row">{stringify(cell, i)}</th>)}</tr></tfoot>}
      </table>
    </div>
    {note && <p className="mt-2 text-xs text-muted">{note}</p>}
    {filename && <button className={styles.export} type="button" onClick={download}>{text.csv}</button>}
  </div>;
}

export function Panel({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return <div data-pfl-panel={id} className={styles.panel}><h3>{title}</h3>{children}</div>;
}

export type ChartRow = { label: string; values: (number | null)[] };
export function Bars({ rows, title, labels, format, axisFormat = format, locale, scale }: {
  rows: ChartRow[]; title: string; labels: string[]; format: Axis; axisFormat?: Axis; locale: Locale; scale?: [number, number];
}) {
  const values = rows.flatMap(row => row.values).filter((value): value is number => value !== null);
  const min = scale?.[0] ?? Math.min(0, ...values), max = scale?.[1] ?? Math.max(0, ...values);
  const position = (value: number) => 100 * ((value - min) / (max - min || 1));
  const zero = position(0);
  return <figure aria-label={title} data-pfl-chart="bars">
    {labels.length > 1 && <div className={styles.legend}>{labels.map((label, i) => <span key={label}><i className={i ? styles.secondary : styles.positive} />{label}</span>)}</div>}
    <div className={styles.bars}>{rows.map(row => <div className={styles.barRow} key={row.label}>
      <strong>{row.label}</strong><div className={styles.tracks}>{row.values.map((value, i) => {
        const description = `${row.label} · ${labels[i] ?? title} · ${value === null ? visualText[locale].unavailable : format(value)}`;
        const left = value === null ? zero : position(Math.min(0, value));
        const width = value === null ? 0 : Math.abs(position(value) - zero);
        return <div key={i} className={styles.track} role="group" tabIndex={0} style={{ "--zero": zero + "%" } as CSSProperties} aria-label={description} title={description} data-pfl-value={value ?? undefined}>
          {value !== null ? <i className={value < 0 ? styles.negative : i ? styles.secondary : styles.positive} style={{ left: left + "%", width: width + "%" }} /> : <span className="text-xs text-muted">—</span>}
          <span className={styles.hoverValue} role="tooltip">{description}</span>
        </div>;
      })}</div>
    </div>)}</div>
    <div className={styles.axis}><span>{axisFormat(min)}</span>{min < 0 && max > 0 && <span>{axisFormat(0)}</span>}<span>{axisFormat(max)}</span></div>
  </figure>;
}

export function CapitalStrip({ rows, format, title }: { rows: { label: string; value: number }[]; format: Axis; title: string }) {
  const colors = ["#194b41", "#487364", "#88704c", "#779386", "#ba9b71", "#a4b1a2"];
  return <figure aria-label={title} data-pfl-chart="capital-strip"><div className={styles.stack}>{rows.filter(row => row.value > 0).map((row, i) =>
    <span key={row.label} role="img" tabIndex={0} aria-label={row.label + " " + format(row.value)} title={row.label + " " + format(row.value)} data-pfl-value={row.value} style={{ flex: row.value, background: colors[i % colors.length] }} />
  )}</div></figure>;
}

export function Curve({ values, title, format }: { values: { label: string; value: number }[]; title: string; format: Axis }) {
  if (!values.length) return null;
  const points = [{ label: "0", value: 0 }, ...values];
  return <figure aria-label={title} data-pfl-chart="curve">
    <svg className={styles.chart} viewBox="0 0 440 102" aria-hidden="true">
      <path d="M 14,8 H 426 M 14,49 H 426 M 14,90 H 426" fill="none" stroke="#c1ccc1" />
      <polyline points={points.map(({value}, i) => `${14 + i * 412 / values.length},${90 - value * 82}`).join(" ")} fill="none" stroke="#225b4f" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {points.slice(1).map(({ label, value }, i) => <circle key={label} cx={14 + (i + 1) * 412 / values.length} cy={90 - value * 82} r="2.8" fill="#225b4f"><title>{label} · {format(value)}</title></circle>)}
    </svg>
    <div className={styles.axis}><span>0 · {format(0)}</span><span>{values.length} · {format(values.at(-1)!.value)}</span></div>
  </figure>;
}

export function CapitalWaterfall({ rows, final, locale, format, from, to, title }: {
  rows: { label: string; value: number }[]; final: number; locale: Locale; format: Axis; from: string; to: string; title: string;
}) {
  let current = 100;
  const steps = [{ label: from, start: 0, end: 100 }];
  for (const row of rows) {
    const next = current + row.value;
    steps.push({ label: row.label, start: current, end: next });
    current = next;
  }
  steps.push({ label: to, start: 0, end: final });
  const min = Math.min(...steps.map(row => Math.min(row.start, row.end)));
  const max = Math.max(...steps.map(row => Math.max(row.start, row.end)));
  const at = (n: number) => (n - min) / (max - min || 1) * 100;
  return <figure aria-label={title} data-pfl-chart="waterfall">
    <div className={styles.bars}>{steps.map((row, i) => {
      const terminal = i === 0 || i === steps.length - 1;
      const value = terminal ? row.end : rows[i - 1].value;
      const description = `${row.label} · ${format(value)} · ${format(row.start)} → ${format(row.end)}`;
      return <div key={i} className={styles.barRow}><strong>{row.label}</strong>
        <div className={styles.track} role="group" tabIndex={0} aria-label={description} title={description} data-pfl-value={value}>
          <i className={value < 0 ? styles.negative : terminal ? styles.positive : styles.secondary} style={{left: at(Math.min(row.start,row.end))+"%", width: Math.abs(at(row.end)-at(row.start))+"%"}} />
          <span className={styles.hoverValue} role="tooltip">{description}</span>
        </div></div>;
    })}</div>
    <div className={styles.axis}><span>{format(min)}</span><span>{visualText[locale].index}</span><span>{format(max)}</span></div>
  </figure>;
}

export type PathMarkers = { peak_date: string | null; trough_date: string | null; recovery_date: string | null;
  underwater_periods: { start_date: string; end_date: string | null }[]; drawdown: number[] };
export function TimeSeries({ dates, series, markers, locale, format, synthetic, name }: {
  dates: string[]; series: number[]; markers?: PathMarkers; locale: Locale; format: { precise: Axis; precisePct: Axis; number: Axis; pct: Axis }; synthetic: boolean; name: string;
}) {
  const tx = visualText[locale];
  const [inspect, setInspect] = useState(dates.length - 1);
  const [showRows, setShowRows] = useState(false);
  const selected = Math.max(0, Math.min(inspect, dates.length - 1));
  const epoch = dates.map(day => Date.parse(day));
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
  const rows: Cell[][] = dates.map((date, i) => [date, wealth[i], drawdown?.[i] == null ? null : drawdown[i] * 100]);
  return <div data-pfl-series={name}>
    <p className="text-xs text-muted">{synthetic ? tx.synthetic : tx.historical}</p>
    {line(wealth, wealthLabel, format.number, false)}{drawdown && line(drawdown, tx.drawdown, format.pct, true)}
    <label className="block text-sm">{tx.dateControl}<input aria-valuetext={dates[selected]} type="range" className={styles.timeControl} min={0} max={dates.length - 1} step={1} value={selected} onChange={event => setInspect(Number(event.target.value))} /></label>
    <output className={styles.timeReadout} data-pfl-date={dates[selected]} data-pfl-wealth={wealth[selected]} data-pfl-drawdown={drawdown?.[selected] ?? undefined}>{dates[selected]} · {format.precise(wealth[selected])}{drawdown && " · " + format.precisePct(drawdown[selected])}</output>
    {points.length > 0 && <p className={styles.legend}>{points.map(point => <span key={point.label}>{point.label} · {point.date}</span>)}</p>}
    <details className="mt-3 text-sm" onToggle={e => setShowRows(e.currentTarget.open)}><summary className="min-h-11 cursor-pointer pt-2">{tx.allDates}</summary>
      {showRows && <DataTable title={tx.allDates} columns={[tx.date, wealthLabel, tx.drawdown]} rows={rows} formats={[undefined, format.precise, format.precise]} locale={locale} filename={name} />}
    </details>
  </div>;
}

export type Coverage = { id: string; dates: string[]; gaps: string[] };
export function CoverageTimeline({ series, locale }: { series: Coverage[]; locale: Locale }) {
  const tx = visualText[locale];
  const days = series.flatMap(record => record.dates).sort();
  if (!days.length) return null;
  const first = Date.parse(days[0]), last = Date.parse(days.at(-1)!);
  const coordinate = (day: string) => (Date.parse(day) - first) / (last - first || 1) * 100;
  return <figure aria-label={tx.evidenceData} data-pfl-chart="coverage" className={styles.bars}>
    {series.map(({id, dates, gaps}) => <div key={id} className={styles.barRow}><strong>{id}</strong>
      <div className={styles.coverageTrack} role="group" tabIndex={0} aria-label={dates.length ? `${id} · ${dates[0]} → ${dates.at(-1)}${gaps.length ? " · " + gaps.join(", ") : ""}` : id + " · " + tx.incomplete}>
        {!!dates.length && <span style={{ left: coordinate(dates[0]) + "%", width: Math.max(.4, coordinate(dates.at(-1)!) - coordinate(dates[0])) + "%" }} />}
        {gaps.map(day => <b key={day} title={day} style={{ left: coordinate(day) + "%" }} />)}
      </div></div>)}
    <div className={styles.axis}><span>{days[0]}</span><span>{days.at(-1)}</span></div>
  </figure>;
}
