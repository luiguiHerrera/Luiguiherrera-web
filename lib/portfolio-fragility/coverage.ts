import type { HistoryObservation } from "./engine.ts";

const dayMs = 86_400_000;
const day = (iso: string) => Date.parse(iso) / dayMs;
const iso = (value: number) => new Date(value * dayMs).toISOString().slice(0, 10);
const weekday = (value: number) => ((value + 3) % 7 + 7) % 7 < 5;

function weekdaysBetween(start: number, end: number) {
  if (end < start) return 0;
  const length = end - start + 1;
  const weeks = Math.floor(length / 7);
  let count = 5 * weeks;
  for (let offset = weeks * 7; offset < length; offset++) {
    if (weekday(start + offset)) count++;
  }
  return count;
}

export type CoverageSpan = { start: string; end: string };

export function coverageForSeries(series: readonly HistoryObservation[]) {
  const dates = [...new Set(series.map(row => row.date))].sort();
  const meta = series[0];
  const intervals: CoverageSpan[] = [], uncovered: CoverageSpan[] = [];
  const missing: string[] = [];
  const start = dates[0], end = dates.at(-1);
  const closed = start && end ? [...new Set(meta?.closedDates ?? [])].filter(date => date >= start && date <= end).sort() : [];
  const closedSet = new Set(closed);
  const declared = meta?.frequency === "DAILY" && meta.calendar === "WEEKDAYS";
  const compatible = declared && dates.every(date => weekday(day(date)) && !closedSet.has(date));
  let expected: number | null = null;
  let largestGap: number | null = null;
  if (compatible && start && end) {
    const closureDays = closed.map(day).filter(weekday);
    expected = weekdaysBetween(day(start), day(end)) - closureDays.length;
    let runStart = start, closureIndex = 0;
    largestGap = 0;
    for (let i = 1; i < dates.length; i++) {
      const previous = day(dates[i - 1]), next = day(dates[i]);
      while (closureIndex < closureDays.length && closureDays[closureIndex] <= previous) closureIndex++;
      let inside = 0;
      while (closureIndex < closureDays.length && closureDays[closureIndex] < next) {
        closureIndex++;
        inside++;
      }
      if (weekdaysBetween(previous + 1, next - 1) === inside) continue;
      intervals.push({ start: runStart, end: dates[i - 1] });
      runStart = dates[i];
      if (next - previous > 7) {
        uncovered.push({ start: iso(previous + 1), end: iso(next - 1) });
        largestGap = Math.max(largestGap, next - previous - 1);
      } else {
        for (let value = previous + 1; value < next; value++) {
          if (weekday(value) && !closedSet.has(iso(value))) missing.push(iso(value));
        }
      }
    }
    intervals.push({ start: runStart, end });
  }
  return {
    dates, start, end, closed, compatible, intervals, uncovered, missing, expected, largestGap,
    absent: expected === null ? null : expected - dates.length,
    fraction: expected ? dates.length / expected : null,
  };
}

export type SeriesCoverage = ReturnType<typeof coverageForSeries>;
