import { readLimitedBytes } from "./read-limited-bytes.ts";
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

// Only used during the handover from regional Next caches. A cache miss or
// stale entry must preserve the same reviewed minimum cut for every reader.
export function ofrHandover(seed: OfrFsiSnapshot, cached: OfrFsiSnapshot | null, asOf: string) {
  const prior = cached?.dataset?.observations?.at(-1);
  const floor = seed.dataset.observations.at(-1)!.date;
  if (!cached || !prior || !Number.isFinite(prior.fsi) || prior.date < floor ||
      prior.date > asOf.slice(0, 10) || !/^[a-f0-9]{64}$/.test(cached.sourceHash) ||
      !Number.isFinite(Date.parse(cached.retrievedAt)) || cached.retrievedAt > asOf) return seed;
  if (prior.date === floor && (cached.sourceHash === seed.sourceHash || cached.retrievedAt <= seed.retrievedAt)) return seed;
  return compareOfrHistory(seed.dataset, cached.dataset) ? cached : seed;
}

/** A rejected refresh retains the complete previous publication and both dates. */
export async function refreshOfrFsiSnapshot(
  previous: OfrFsiSnapshot,
  fetcher: typeof fetch = fetch,
  now: () => Date = () => new Date(),
  onRejection?: (category: "RATE_LIMIT" | "TRANSPORT" | "TIMEOUT" | "AUTHORIZATION" | "INVALID_DATA" | "STALE" | "PARTIAL_SOURCE", acquired: boolean) => void,
): Promise<OfrFsiSnapshot> {
  const retained = (): OfrFsiSnapshot => ({ ...previous, refreshStatus: "retained", lastRefreshError: "Official source could not be refreshed" });
  function reject(category: Parameters<NonNullable<typeof onRejection>>[0], acquired: boolean) {
    onRejection?.(category, acquired);
    return retained();
  }
  let csv: string;
  try {
    const response = await fetcher(OFR_FSI_SOURCE_URL, {
      cache: "no-store", signal: AbortSignal.timeout(20_000), headers: { Accept: "text/csv" },
    });
    if (!response.ok) return reject(response.status === 429 ? "RATE_LIMIT" :
      [401,403].includes(response.status) ? "AUTHORIZATION" : "TRANSPORT", false);
    if (Number(response.headers.get("content-length")) > 4_000_000) {
      await response.body?.cancel();
      return reject("INVALID_DATA", false);
    }
    const bytes = await readLimitedBytes(response, 4_000_000);
    if (bytes === null) return reject("INVALID_DATA", true);
    csv = new TextDecoder().decode(bytes);
    if (Buffer.byteLength(csv) > 4_000_000) return reject("INVALID_DATA", true);
  } catch (error) {
    // Fetch's network errors and timeouts only; parsing/programming errors below
    // are not mistaken for transport failures.
    if (!(error instanceof TypeError || error instanceof DOMException)) throw error;
    return reject(error instanceof DOMException && error.name === "TimeoutError" ? "TIMEOUT" : "TRANSPORT", false);
  }
  let dataset;
  try {
    dataset = parseOfrFsiCsv(csv);
    if (!dataset.observations.some(row => row.fsi !== null)) throw new OfrFsiDataError("OFR publication has no index values");
  } catch (error) {
    if (!(error instanceof OfrFsiDataError)) throw error;
    return reject("INVALID_DATA", true);
  }
  // The dashboard presents the final row. An incomplete new row must not
  // displace a valid published index or be attributed to an earlier date.
  if (dataset.observations.at(-1)?.fsi == null) return reject("PARTIAL_SOURCE", true);
  const retrievedAt = now().toISOString();
  if (dataset.observations.at(-1)!.date > retrievedAt.slice(0, 10)) return reject("INVALID_DATA", true);
  const changes = compareOfrHistory(previous.dataset, dataset);
  if (changes === null) return reject(dataset.observations.at(-1)!.date < previous.dataset.observations.at(-1)!.date ? "STALE" : "PARTIAL_SOURCE", true);
  const sourceHash = createHash("sha256").update(csv).digest("hex");
  // Missing contributions remain null. They never cause a reconstructed FSI.
  return { dataset, retrievedAt, sourceHash, refreshStatus: "current",
    ...(sourceHash !== previous.sourceHash ? { changes: { ...changes, previousHash: previous.sourceHash } } :
      previous.changes ? { changes: previous.changes } : {}),
  };
}
