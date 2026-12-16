import { buildOfrFsiSummary, OFR_SERIES_COLUMNS, type OfrFsiSummary, type OfrObservation, type OfrSeriesKey, type OfrFsiDataset, type OfrFsiSnapshot } from './ofr-fsi';

const columns = Object.keys(OFR_SERIES_COLUMNS) as OfrSeriesKey[];
type PackedRow = [string, ...(number | null | '-0')[]];
export type WireSnapshot = Omit<OfrFsiSnapshot, 'dataset'> & {
  dataset: Omit<OfrFsiDataset, 'observations'> & { rows: string }
};
const memo = new WeakMap<OfrFsiDataset, string>();

export function packOfr(snapshot: OfrFsiSnapshot | null): WireSnapshot | null {
  if (!snapshot) return null;
  const { observations, ...metadata } = snapshot.dataset;
  let rows = memo.get(snapshot.dataset);
  if (rows === undefined) {
    rows = JSON.stringify(observations.map(row => [
      row.date, ...columns.map(key => Object.is(row[key], -0) ? '-0' : row[key]),
    ]));
    memo.set(snapshot.dataset, rows);
  }
  return { ...snapshot, dataset: { ...metadata, rows } };
}

export function unpackOfr(snapshot: WireSnapshot | null): OfrFsiSnapshot | null {
  if (!snapshot) return null;
  const { rows, ...metadata } = snapshot.dataset;
  const observations = (JSON.parse(rows) as PackedRow[]).map(([date, ...values]) => {
    const row = { date } as OfrObservation;
    columns.forEach((key, index) => {
      const value = values[index];
      row[key] = value === '-0' ? -0 : value;
    });
    return row;
  });
  return { ...snapshot, dataset: { ...metadata, observations } };
}

// Keep one public edition per runtime. A same-date revision can change even an
// early observation, so compare every packed byte and the reconciliation precision.
let lastEdition: {
  rows: string;
  decimalPlaces: number;
  observations: OfrObservation[];
  summary: OfrFsiSummary;
} | undefined;

export function readOfrPresentation(snapshot: WireSnapshot | null) {
  if (!snapshot) return { snapshot: null, summary: null };
  const { rows, ...metadata } = snapshot.dataset;
  if (!lastEdition || lastEdition.rows !== rows || lastEdition.decimalPlaces !== metadata.decimalPlaces) {
    const dataset = unpackOfr(snapshot)!.dataset;
    const summary = buildOfrFsiSummary(dataset);
    lastEdition = { rows, decimalPlaces: metadata.decimalPlaces, observations: dataset.observations, summary };
  }
  // Refresh status, receipt time and all current source metadata belong to this request.
  return {
    snapshot: { ...snapshot, dataset: { ...metadata, observations: lastEdition.observations } },
    summary: lastEdition.summary,
  };
}
