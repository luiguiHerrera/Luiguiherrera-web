import { isSession } from "../research/mcclellan-core.mjs";

const MONTH_CODES = "FGHJKMNQUVXZ";
export const VX_DEPTH = 9;

export function isVxDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function monthNumber(date: string) {
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
}

const iso = (day: Date) => day.toISOString().slice(0, 10);

// CFE Rule 1202(b): 30 days before the following month's third Friday.
// The Wednesday moves to the preceding business day if it or that Friday
// is an options holiday. The dashboard's published holiday table covers
// 2024–2028; the exchange supplies the actual expiry in every settlement row.
function expiryForMonth(month: number) {
  const year = Math.floor(month / 12);
  const friday = new Date(Date.UTC(year, month % 12 + 1, 15));
  friday.setUTCDate(15 + (5 - friday.getUTCDay() + 7) % 7);
  const expiry = new Date(friday);
  expiry.setUTCDate(expiry.getUTCDate() - 30);
  const reviewed = year >= 2024 && friday.getUTCFullYear() <= 2028;
  if (reviewed && (!isSession(iso(friday)) || !isSession(iso(expiry)))) {
    do { expiry.setUTCDate(expiry.getUTCDate() - 1); } while (!isSession(iso(expiry)));
  }
  return { date: iso(expiry), reviewed };
}

export function firstVxMonth(date: string): number | null {
  if (!isVxDate(date)) return null;
  const month = monthNumber(date);
  const expiry = expiryForMonth(month);
  return expiry.reviewed ? month + Number(date >= expiry.date) : null;
}

export function vxContractSlot(symbol: string | null, expiry: string | null, firstMonth: number | null) {
  if (firstMonth === null || !isVxDate(expiry)) return null;
  const month = monthNumber(expiry);
  const scheduled = expiryForMonth(month);
  if (!scheduled.reviewed || expiry !== scheduled.date) return null;
  const expected = "VX/" + MONTH_CODES[month % 12] + expiry[3];
  const slot = month - firstMonth;
  return symbol === expected && slot >= 0 && slot < VX_DEPTH ? slot : null;
}
