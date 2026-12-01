import type { HistoryObservation } from './engine.ts';

/** Explicit model for a nominal unremunerated balance in its own reporting currency. */
export function addNominalCash(
  rows: readonly HistoryObservation[], activeNonCashIds: readonly string[], cashAssetId: string,
  reportingCurrency: string, consent: boolean,
): HistoryObservation[] {
  const output = [...rows];
  const active = new Set(activeNonCashIds);
  if (!consent || !/^[A-Z]{3}$/.test(reportingCurrency) || cashAssetId !== 'CASH.' + reportingCurrency ||
      !active.size || active.size !== activeNonCashIds.length || [...active].some(id => id.startsWith('CASH.')) ||
      rows.some(row => row.assetId === cashAssetId)) return output;
  const byAsset = new Map<string, HistoryObservation[]>();
  for (const row of rows) {
    if (!active.has(row.assetId)) continue;
    if (row.currency !== reportingCurrency || row.returnBasis !== 'TOTAL_RETURN' ||
        row.calendar !== 'WEEKDAYS' || row.frequency !== 'DAILY' ||
        !Number.isFinite(row.value) || row.value <= 0) return output;
    const series = byAsset.get(row.assetId);
    if (series) series.push(row);
    else byAsset.set(row.assetId, [row]);
  }
  if (byAsset.size !== active.size) return output;
  const reference = byAsset.get(activeNonCashIds[0])!;
  const closures = (reference[0].closedDates ?? []).join('|');
  for (const series of byAsset.values()) {
    if (series.length !== reference.length || series.some((row, i) =>
      row.date !== reference[i].date || (i > 0 && row.date <= series[i - 1].date) ||
      (row.closedDates ?? []).join('|') !== closures)) return output;
  }
  for (const { date, frequency, calendar, closedDates } of reference) {
    output.push({ assetId: cashAssetId, date, value: 1, currency: reportingCurrency, returnBasis: 'TOTAL_RETURN',
      frequency, calendar, closedDates, source: 'EXPLICIT_NOMINAL_CASH_ASSUMPTION',
      provenance: 'User declared unremunerated nominal cash in ' + reportingCurrency + '; model level 1 on the active noncash valuation grid.' });
  }
  return output;
}
