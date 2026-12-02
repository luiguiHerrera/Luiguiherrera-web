import { calibrationCalendar, flowWindow } from './sp500-etf-flows.mjs';
import { isClosed, isSession, sessionDates } from '../research/mcclellan-core.mjs';

export function metricAt(points, sessions, end = points.length - 1, observations) {
  return metricFromWindow(flowWindow(points, sessions, end), sessions, observations, (start, last) => sessionDates(start, last).length);
}

function metricFromWindow(current, sessions, observations, count) {
  if (!current) return null;
  if (!observations) return current.total;
  // Preserve the existing GLD proxy convention: endpoint share change × final NAV.
  const index = observations.findIndex(row => row.date === current.end);
  const latest = observations[index], base = observations[index - sessions];
  if (!latest || !base || count(base.date, latest.date) !== sessions + 1) return null;
  return (latest.shares - base.shares) * latest.nav;
}

export function compareFlowWindow(points, sessions, observations) {
  const calendar = calibrationCalendar(points);
  const metric = end => metricFromWindow(calendar.window(sessions, end), sessions, observations, calendar.count);
  const current = metric(points.length - 1);
  const samples = [];
  for (let end = points.length - sessions - 1; end >= sessions - 1 && samples.length < 252; end--) {
    const value = metric(end);
    if (value != null) samples.push({ value, start: points[end - sessions + 1].date, end: points[end].date });
  }
  return { current, average: samples.length >= 20 ? samples.reduce((sum, row) => sum + row.value, 0) / samples.length : null,
    samples: samples.length, referenceStart: samples.at(-1)?.start ?? null, referenceEnd: samples[0]?.end ?? null };
}

const calendarMonths = new Map([['1m', 1], ['3m', 3], ['6m', 6], ['1y', 12]]);

// Trailing calendar months exclude the corresponding prior date (clamped at
// month end) and include the effective close. The exchange grid is shared
// with the source admission and excludes weekends and exchange holidays.
export function selectFlowWindow(points, cutoff, selection) {
  const empty = { points: [], expected: 0, valid: 0, complete: false, first: null, last: null };
  if (!cutoff) return empty;
  const latest = new Date(cutoff + 'T12:00:00Z');
  let start;
  if (typeof selection === 'number') {
    if (![5, 20, 60].includes(selection)) throw new Error('Unsupported flow session window');
    start = new Date(latest);
    start.setUTCDate(start.getUTCDate() - 2 * selection - 14);
  } else {
    const months = calendarMonths.get(selection);
    if (!months) throw new Error('Unsupported flow calendar window');
    const y = latest.getUTCFullYear(), m = latest.getUTCMonth() - months;
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    start = new Date(Date.UTC(y, m, Math.min(latest.getUTCDate(), lastDay) + 1));
  }
  const startDate = start.toISOString().slice(0, 10);
  const calendarStart = '2024-01-01';
  const dates = sessionDates(startDate < calendarStart ? calendarStart : startDate, cutoff);
  const grid = typeof selection === 'number' ? dates.slice(-selection) : dates;
  const expected = typeof selection === 'number' ? selection : startDate < calendarStart ? null : grid.length;
  const byDate = new Map(points.map(point => [point.date, point]));
  const within = grid.filter(date => date >= (points[0]?.date ?? '9999-12-31'));
  const visible = within.map(date => byDate.get(date) ?? { date, flow: null, complete: false, funds: [] });
  const valid = visible.filter(point => point.complete && Number.isFinite(point.flow));
  return { points: visible, expected, valid: valid.length, complete: valid.length > 0 && valid.length === expected,
    first: valid[0]?.date ?? null, last: valid.at(-1)?.date ?? null };
}

export function summarizeFlowWindow(points, expected = points.length) {
  const valid = points.filter(point => point.flow != null && point.complete);
  const complete = valid.length === expected && points.length > 0;
  const positive = valid.filter(point => point.flow > 0), negative = valid.filter(point => point.flow < 0);
  const largestInflow = positive.reduce((best, point) => !best || point.flow > best.flow ? point : best, null);
  const largestOutflow = negative.reduce((best, point) => !best || point.flow < best.flow ? point : best, null);
  const last = points.at(-1);
  const sign = last?.flow == null ? 0 : Math.sign(last.flow);
  let streak = 0;
  if (sign) for (let i = points.length - 1; i >= 0; i--) {
    if (!points[i].complete || points[i].flow == null || Math.sign(points[i].flow) !== sign) break;
    streak++;
  }
  return { complete, total: complete ? valid.reduce((sum, point) => sum + point.flow, 0) : null,
    positive: positive.length, negative: negative.length, zero: valid.length - positive.length - negative.length,
    missing: points.length - valid.length, inflows: complete ? positive.reduce((sum, point) => sum + point.flow, 0) : null,
    outflows: complete ? negative.reduce((sum, point) => sum + point.flow, 0) : null,
    largestInflow, largestOutflow, streak, streakSign: sign };
}

function publishedNumber(value) {
  const text = String(value ?? '').replace(/,/g, '').trim();
  if (!text || text === '-' || text === '–' || text === '—' || text.toLowerCase() === 'n/a') return null;
  const valueNumber = Number(/^\([\d.]+\)$/.test(text) ? '-' + text.slice(1, -1) : text);
  return Number.isFinite(valueNumber) ? valueNumber : null;
}

export function parsePublishedBtcRows(rows, asOf) {
  const headers = rows.find(row => row[0] === 'Date' && row.at(-1) === 'Total');
  if (!headers || headers.length < 5) throw new Error('Unexpected published BTC table');
  const months = { Jan:'01',Feb:'02',Mar:'03',Apr:'04',May:'05',Jun:'06',Jul:'07',Aug:'08',Sep:'09',Oct:'10',Nov:'11',Dec:'12' };
  const byDate = new Map(), excluded = [];
  for (const cells of rows) {
    const match = /^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/.exec(cells[0] ?? '');
    if (!match || !months[match[2]]) continue;
    const date = `${match[3]}-${months[match[2]]}-${match[1].padStart(2,'0')}`;
    if (!isSession(date) || !isClosed(date, asOf)) { excluded.push({ date, reason: 'Non-session or not closed' }); continue; }
    const values = cells.slice(1, -1).map(publishedNumber);
    const total = publishedNumber(cells.at(-1));
    const numeric = values.filter(value => value != null);
    // An all-dash fund row with a displayed 0 total is a placeholder, never a zero flow.
    if (cells.length !== headers.length || total == null || !numeric.length) { excluded.push({ date, reason: 'Incomplete published row' }); continue; }
    const discrepancy = Math.abs(total - numeric.reduce((sum, value) => sum + value, 0));
    if (discrepancy > (numeric.length + 1) * 0.05 + 1e-6) { excluded.push({ date, reason: 'Total does not reconcile within displayed rounding' }); continue; }
    const point = { date, flow: total * 1e6, complete: true,
      funds: values.map((value, i) => ({ ticker: headers[i + 1], flow: value == null ? null : value * 1e6 })) };
    if (byDate.has(date) && byDate.get(date).flow !== point.flow) throw new Error('Conflicting published BTC totals');
    byDate.set(date, point);
  }
  const dates = [...byDate.keys()].sort();
  if (!dates.length) return { points: [], excluded, vehicles: headers.slice(1, -1) };
  const points = sessionDates(dates[0], dates.at(-1)).map(date => byDate.get(date) ?? { date, flow: null, complete: false, funds: [] });
  return { points, excluded, vehicles: headers.slice(1, -1) };
}
