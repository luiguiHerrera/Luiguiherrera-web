import { createHash } from "node:crypto";
import { OFR_SERIES_COLUMNS, OfrFsiDataError, parseOfrFsiCsv, type OfrFsiDataset, type OfrFsiSnapshot, type OfrObservation, type OfrSeriesKey } from "./ofr-fsi.ts";

export const OFR_FSI_SOURCE_URL = "https://www.financialresearch.gov/financial-stress-index/data/fsi.csv";

const seriesKeys = Object.keys(OFR_SERIES_COLUMNS) as OfrSeriesKey[];

// A revision may change values or correct the date of an otherwise identical row.
// A successful HTTP transfer alone cannot establish that the full history arrived.
export function compareOfrHistory(previous: OfrFsiDataset, next: OfrFsiDataset) {
  const before = previous.observations;
  const after = next.observations;
  if (after.length < before.length || (before.length &&
      (after[0].date > before[0].date || after.at(-1)!.date < before.at(-1)!.date))) return null;
  const current = new Map(after.map(row => [row.date, row]));
  if (before.length && !current.has(before.at(-1)!.date)) return null;
  const missing: OfrObservation[] = [];
  let revised = 0;
  for (const row of before) {
    const replacement = current.get(row.date);
    if (!replacement) missing.push(row);
    else {
      // The public CSV supplies no withdrawal notices. A blank may extend a
      // series, but cannot silently revoke a finite value already published.
      if (seriesKeys.some(key => row[key] !== null && replacement[key] === null)) return null;
      if (seriesKeys.some(key => replacement[key] !== row[key])) revised++;
    }
    current.delete(row.date);
  }
  if (missing.length) {
    // Match date corrections one-to-one. New dates with different data cannot
    // compensate for missing observations, including when the row count grows.
    const signature = (row: OfrObservation) => JSON.stringify(seriesKeys.map(key => row[key]));
    const newByValue = new Map<string, number>();
    for (const row of current.values()) {
      if (row.date >= before.at(-1)!.date) continue;
      const key = signature(row);
      newByValue.set(key, (newByValue.get(key) ?? 0) + 1);
    }
    for (const row of missing) {
      const key = signature(row);
      if (row.fsi === null || newByValue.get(key) !== 1) return null;
      newByValue.delete(key);
    }
  }
  return { added: current.size - missing.length, revised, redated: missing.length };
}

/** A rejected refresh retains the complete previous publication and both dates. */
export async function refreshOfrFsiSnapshot(
  previous: OfrFsiSnapshot,
  fetcher: typeof fetch = fetch,
  now: () => Date = () => new Date(),
): Promise<OfrFsiSnapshot> {
  const retained = (): OfrFsiSnapshot => ({ ...previous, refreshStatus: "retained", lastRefreshError: "Official source could not be refreshed" });
  let csv: string;
  try {
    const response = await fetcher(OFR_FSI_SOURCE_URL, {
      cache: "no-store", signal: AbortSignal.timeout(20_000), headers: { Accept: "text/csv" },
    });
    if (!response.ok) return retained();
    csv = await response.text();
  } catch (error) {
    // Fetch's network errors and timeouts only; parsing/programming errors below
    // are not mistaken for transport failures.
    if (!(error instanceof TypeError || error instanceof DOMException)) throw error;
    return retained();
  }
  let dataset;
  try {
    dataset = parseOfrFsiCsv(csv);
    if (!dataset.observations.some(row => row.fsi !== null)) throw new OfrFsiDataError("OFR publication has no index values");
  } catch (error) {
    if (!(error instanceof OfrFsiDataError)) throw error;
    return retained();
  }
  const retrievedAt = now().toISOString();
  if (dataset.observations.at(-1)!.date > retrievedAt.slice(0, 10)) return retained();
  const changes = compareOfrHistory(previous.dataset, dataset);
  if (changes === null) return retained();
  const sourceHash = createHash("sha256").update(csv).digest("hex");
  // Missing contributions remain null. They never cause a reconstructed FSI.
  return { dataset, retrievedAt, sourceHash, refreshStatus: "current",
    ...(sourceHash !== previous.sourceHash ? { changes: { ...changes, previousHash: previous.sourceHash } } :
      previous.changes ? { changes: previous.changes } : {}),
  };
}
