import { isSession } from "../research/mcclellan-core.mjs";
const nyDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

// OFR describes a two-business-day lag, without an intraday SLA. Count only days
// when both US equities and federal offices are open. This conservative operational
// floor does not remove any observation from the official series.
function ofrBusinessDay(date: string) {
  if (!isSession(date)) return false;
  const day = new Date(date + "T12:00Z");
  const weekday = day.getUTCDay(), month = day.getUTCMonth() + 1, n = day.getUTCDate();
  const veterans = new Date(Date.UTC(day.getUTCFullYear(), 10, 11));
  const observed = 11 + (veterans.getUTCDay() === 0 ? 1 : veterans.getUTCDay() === 6 ? -1 : 0);
  return !(month === 10 && weekday === 1 && n >= 8 && n <= 14) && !(month === 11 && n === observed);
}
function previousBusinessDay(day: Date) {
  do { day.setUTCDate(day.getUTCDate() - 1); } while (!ofrBusinessDay(day.toISOString().slice(0, 10)));
  return day.toISOString().slice(0, 10);
}
export function expectedOfrObservation(asOf: string = new Date().toISOString()) {
  const localDay = nyDate.format(new Date(asOf));
  const day = new Date(localDay + "T12:00Z");
  if (!ofrBusinessDay(localDay)) previousBusinessDay(day);
  previousBusinessDay(day);
  return previousBusinessDay(day);
}
export function ofrWithinReleaseWindow(cut: string, asOf: string) {
  const day = new Date(expectedOfrObservation(asOf) + "T12:00Z");
  return cut >= previousBusinessDay(day);
}

export function ofrObservationStatus(cut: string, asOf = new Date().toISOString()) {
  if (cut >= expectedOfrObservation(asOf)) return 'current';
  return ofrWithinReleaseWindow(cut, asOf) ? 'pending' : 'delayed';
}
