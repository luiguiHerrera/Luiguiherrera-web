import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { PublishedOperationalEvidence } from "../statistical-levels/published-data";
import { pricePublicationOnRead, PriceParticipationSourceError, type PriceProjection } from "./price-participation-source";
import admission from "./price-projection-admission.json";

export const priceBytesDigest = (bytes: Buffer) => createHash("sha256").update(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)).digest("hex");

export type BundledPriceProjection = {
  revision: string;
  artifactSha256: string;
  receiptSha256: string;
  provenanceSha256: string;
  manifestSha256: string;
  runtimeSnapshot: string;
  priceThrough: string;
  authority: PriceProjection["authority"];
  series: [string, [string, number | null][]][];
};

type Provenance = { BASELINE_ID: string; snapshots: { FILE: string; SNAPSHOT_SHA256: string }[] };

export async function checkedBundledSource() {
  const generated = path.join(process.cwd(), "lib/statistical-levels/web-fallback/generated");
  const bytes = await readFile(path.join(process.cwd(), "lib/statistical-levels/web-fallback/generated-provenance.json"));
  // The admitted provenance commits to the complete 81-file source inventory.
  // New editions always go through normal Statistical Levels resolution.
  const provenance = JSON.parse(bytes.toString()) as Provenance;
  if (priceBytesDigest(bytes) !== admission.provenanceSha256) {
    const manifest = JSON.parse(await readFile(path.join(generated, "manifest.json"), "utf8"));
    if (manifest.baseline?.id === admission.baseline || provenance.BASELINE_ID === admission.baseline ||
        manifest.baseline?.id !== provenance.BASELINE_ID) {
      throw new PriceParticipationSourceError("Changed original price provenance");
    }
    return null;
  }
  for (const { FILE, SNAPSHOT_SHA256 } of provenance.snapshots) {
    if (priceBytesDigest(await readFile(path.join(generated, FILE))) !== SNAPSHOT_SHA256) {
      throw new PriceParticipationSourceError("Changed immutable price source");
    }
  }
  return provenance;
}

async function verifyBundledProjection() {
  const provenance = await checkedBundledSource();
  if (!provenance) return null;
  let bytes: Buffer;
  try { bytes = await readFile(path.join(process.cwd(), "lib/dashboard/bundled-price-projection.json")); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  if (priceBytesDigest(bytes) !== admission.projectionSha256) return null;
  const document = JSON.parse(bytes.toString()) as BundledPriceProjection;
  const manifest = provenance.snapshots.find(entry => entry.FILE === "manifest.json");
  if (document.runtimeSnapshot !== admission.runtimeSnapshot || document.revision !== admission.revision || document.receiptSha256 !== admission.receiptSha256 ||
      document.artifactSha256 !== admission.artifactSha256 || document.provenanceSha256 !== admission.provenanceSha256 ||
      document.manifestSha256 !== manifest?.SNAPSHOT_SHA256) return null;
  return { authority: document.authority, priceThrough: document.priceThrough,
    series: document.series.map(([ticker, rows]) => ({ ticker, points: rows.map(([date, close]) => ({date, close})) })),
  } satisfies PriceProjection;
}

export async function readBundledPriceProjection(evidence: PublishedOperationalEvidence) {
  // Runs only on a strict publication-cache miss. Reread all original digests
  // on revalidation so corrupted financial sources reject the cache refresh.
  const projection = await verifyBundledProjection();
  return projection ? pricePublicationOnRead(projection, evidence, new Date()) : null;
}
