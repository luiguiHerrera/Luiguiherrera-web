import { OFR_SERIES_COLUMNS, type OfrObservation, type OfrSeriesKey, type OfrFsiDataset, type OfrFsiSnapshot } from './ofr-fsi';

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
