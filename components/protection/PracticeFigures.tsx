import { useId, type ReactNode } from "react";
import styles from "./Practice.module.css";

export type Datum = { id?: string; label: string; display: string; value?: number; tone?: number };

export function Metrics({ items }: { items: Datum[] }) {
  return <dl className={styles.metrics}>{items.map(item => (
    <div key={item.id ?? item.label}><dt>{item.label}</dt><dd data-metric={item.id} data-value={item.value}>{item.display}</dd></div>
  ))}</dl>;
}

export function Bars({ title, items, limit }: { title: string; items: Datum[]; limit?: number }) {
  const scale = Math.max(limit ?? 0, ...items.map(item => Math.abs(item.value ?? 0)), 1);
  return (
    <figure className={styles.figure}>
      <figcaption>{title}</figcaption>
      <ul className={styles.bars}>{items.map(item => (
        <li key={item.id ?? item.label}>
          <div><span>{item.label}</span><strong data-metric={item.id} data-value={item.value}>{item.display}</strong></div>
          <div className={styles.track} aria-hidden="true"><i data-tone={item.tone ?? 0} style={{ width: `${Math.abs(item.value ?? 0) / scale * 100}%` }} /></div>
        </li>
      ))}</ul>
    </figure>
  );
}

export function Stack({ title, items }: { title: string; items: Datum[] }) {
  const total = items.reduce((sum, item) => sum + (item.value ?? 0), 0);
  return (
    <figure className={styles.figure}>
      <figcaption>{title}</figcaption>
      <div className={styles.stacked} aria-hidden="true">{items.map((item, index) => (
        <i key={item.label} data-tone={item.tone ?? index} style={{ flexGrow: total ? (item.value ?? 0) / total : 0 }} />
      ))}</div>
      <ul className={styles.legend}>{items.map((item, index) => (
        <li key={item.id ?? item.label}><i aria-hidden="true" data-tone={item.tone ?? index} /><span>{item.label}</span><strong data-metric={item.id} data-value={item.value}>{item.display}</strong></li>
      ))}</ul>
    </figure>
  );
}

type WaterfallDatum = Datum & { value: number };
type WaterfallSegment = WaterfallDatum & { start: number; end: number };

function buildWaterfallSegments(items: readonly WaterfallDatum[], total: WaterfallDatum): WaterfallSegment[] {
  const segments: WaterfallSegment[] = [];
  let start = 0;
  for (const item of items) {
    const end = start + item.value;
    segments.push({ ...item, start, end });
    start = end;
  }
  return [...segments, { ...total, start: 0, end: total.value }];
}

export function Waterfall({ title, items, total }: { title: string; items: readonly WaterfallDatum[]; total: WaterfallDatum }) {
  const spans = buildWaterfallSegments(items, total);
  const lower = Math.min(0, ...spans.map(item => item.end));
  const width = Math.max(0, ...spans.map(item => item.end)) - lower;
  const scale = width || 1;
  return (
    <figure className={styles.figure}>
      <figcaption>{title}</figcaption>
      <ul className={styles.bars}>{spans.map(item => (
        <li key={item.id ?? item.label}>
          <div><span>{item.label}</span><strong data-metric={item.id} data-value={item.value}>{item.display}</strong></div>
          <div className={styles.track} aria-hidden="true">
            <b className={styles.origin} style={{ left: `${-lower / scale * 100}%` }} />
            <i data-tone={item.tone ?? (item.value < 0 ? 5 : 0)} style={{ left: `${(Math.min(item.start, item.end) - lower) / scale * 100}%`, width: `${Math.abs(item.end - item.start) / scale * 100}%` }} />
          </div>
        </li>
      ))}</ul>
    </figure>
  );
}

export function Slider({ label, min = 0, max, step = 1, value, display, onChange }: {
  label: string; min?: number; max: number; step?: number; value: number; display: string; onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <label className={styles.slider} htmlFor={id}>
      <span>{label}</span><span className={styles.sliderValue} aria-hidden="true">{display}</span>
      <input id={id} autoComplete="off" type="range" min={min} max={max} step={step} value={value} aria-valuetext={display} onChange={event => onChange(Number(event.currentTarget.value))} />
    </label>
  );
}

export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  return <details className={styles.disclosure}><summary>{title}</summary><div>{children}</div></details>;
}
