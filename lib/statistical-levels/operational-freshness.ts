import { statisticalAssetUniverse } from './asset-universe.ts';

// Operational dates only. This module never selects observations for the analytical engine.
const usEquities = new Set(statisticalAssetUniverse.filter(asset => asset.stooqSymbol.endsWith('.us')).map(asset => asset.ticker));
const utcSpot = new Set(['BTCUSD', 'ETHUSD']);
const holidays = new Set((
  '2024-01-01 2024-01-15 2024-02-19 2024-03-29 2024-05-27 2024-06-19 2024-07-04 2024-09-02 2024-11-28 2024-12-25 ' +
  '2025-01-01 2025-01-09 2025-01-20 2025-02-17 2025-04-18 2025-05-26 2025-06-19 2025-07-04 2025-09-01 2025-11-27 2025-12-25 ' +
  '2026-01-01 2026-01-19 2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26 2026-12-25 ' +
  '2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-11-25 2027-12-24'
).split(' '));
const earlyCloses = new Set((
  '2024-07-03 2024-11-29 2024-12-24 2025-07-03 2025-11-28 2025-12-24 ' +
  '2026-11-27 2026-12-24 2027-11-26'
).split(' '));
const firstReviewed = '2024-01-01', lastReviewed = '2027-12-31';
const newYork = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
});
const dayMs = 86_400_000;
// See docs/statistical-levels-operational-calendar.md for the measured delivery window.
const deliveryDeadline = 'T20:30:00.000Z';
const dayOf = (instant: number) => new Date(instant).toISOString().slice(0, 10);
const shiftDay = (day: string, count: number) => dayOf(Date.parse(day + 'T00:00:00Z') + count * dayMs);
const weekday = (day: string) => new Date(day + 'T00:00:00Z').getUTCDay();

function isSessionDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && dayOf(time) === value;
}

function isReviewed(day: string) {
  return day >= firstReviewed && day <= lastReviewed;
}

function isEquitySession(day: string) {
  const d = weekday(day);
  return d !== 0 && d !== 6 && !holidays.has(day);
}

function previousEquitySession(day: string): string | null {
  let candidate = shiftDay(day, -1);
  while (isReviewed(candidate) && !isEquitySession(candidate)) candidate = shiftDay(candidate, -1);
  return isReviewed(candidate) ? candidate : null;
}

function latestEquityClose(time: number) {
  const fields = Object.fromEntries(newYork.formatToParts(time).map(part => [part.type, part.value]));
  const day = [fields.year, fields.month, fields.day].join('-');
  if (!isReviewed(day)) return null;
  const closeHour = earlyCloses.has(day) ? 13 : 16;
  return isEquitySession(day) && Number(fields.hour) >= closeHour ? day : previousEquitySession(day);
}

// The hosted producer is scheduled on UTC Tuesdays through Saturdays, even on exchange holidays.
function isProducerDay(day: string) {
  const d = weekday(day);
  return d >= 2 && d <= 6;
}

/** Last scheduled UTC run day whose delivery allowance has elapsed. */
export function lastDueProducerDay(nowUtc: string): string | null {
  const now = Date.parse(nowUtc);
  if (!Number.isFinite(now) || !nowUtc.endsWith('Z')) return null;
  const day = dayOf(now);
  let slot = now < Date.parse(day + deliveryDeadline) ? shiftDay(day, -1) : day;
  while (!isProducerDay(slot)) slot = shiftDay(slot, -1);
  return slot;
}

function deadlineForSession(day: string) {
  let slot = shiftDay(day, 1);
  while (!isProducerDay(slot)) slot = shiftDay(slot, 1);
  return slot + deliveryDeadline;
}

export type OperationalStatus = 'current' | 'pending' | 'delayed' | 'retained' | 'unavailable' | 'unassessed';
export type OperationalFreshness = {
  status: OperationalStatus;
  observedSession: string | null;
  latestClosedSession: string | null;
  expectedSession: string | null;
  publicationDueAt: string | null;
};

export function evaluateFreshness({ticker, observedSession, nowUtc, retained = false}: {
  ticker: string;
  /** Last completed daily observation from the selected, validated snapshot. */
  observedSession: string | null;
  nowUtc: string;
  /** Positive evidence of an unsuccessful read/acquisition and an older valid snapshot. */
  retained?: boolean;
}): OperationalFreshness {
  const result: OperationalFreshness = {status:'unassessed', observedSession, latestClosedSession:null, expectedSession:null, publicationDueAt:null};
  const now = Date.parse(nowUtc);
  const isSpot = utcSpot.has(ticker);
  const matureSlot = lastDueProducerDay(nowUtc);
  if (!matureSlot || (!isSpot && !usEquities.has(ticker))) return result;

  const day = dayOf(now);
  const latestClosed = isSpot ? shiftDay(day, -1) : latestEquityClose(now);
  const expected = isSpot ? shiftDay(matureSlot, -1) : previousEquitySession(matureSlot);
  result.latestClosedSession = latestClosed;
  result.expectedSession = expected;
  if (!observedSession || !isSessionDate(observedSession)) return {...result, status:'unavailable'};
  if (!latestClosed || !expected) return result;
  if (observedSession > latestClosed ||
      (!isSpot && isReviewed(observedSession) && !isEquitySession(observedSession))) {
    return {...result, status:'unavailable'};
  }

  // Comparing against the matured slot first prevents a more recent, still-open delivery
  // window from masking an older missing publication. An early valid delivery is current.
  const behindDeadline = observedSession < expected;
  result.publicationDueAt = deadlineForSession(behindDeadline ? expected : latestClosed);
  if (retained) result.status = 'retained';
  else if (behindDeadline) result.status = 'delayed';
  else if (observedSession < latestClosed) result.status = 'pending';
  else result.status = 'current';
  return result;
}
