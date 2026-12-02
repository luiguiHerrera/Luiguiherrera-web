// Run with node --import ./scripts/trends-test-register.mjs and the original Actions ZIP.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadPublishedPage, sourceForSnapshot } from "../lib/statistical-levels/published-data.ts";
import { loadPriceParticipationPublication } from "../lib/dashboard/price-participation-source.ts";
import { checkedBundledSource, priceBytesDigest, type BundledPriceProjection } from "../lib/dashboard/read-bundled-price-projection.ts";
import admission from "../lib/dashboard/price-projection-admission.json" with { type: "json" };

const archivePath = process.argv[2];
assert.ok(archivePath, "Supply the original producer receipt ZIP");
assert.equal(priceBytesDigest(await readFile(archivePath)), admission.artifactSha256);
const receiptBytes = execFileSync("unzip", ["-p", path.resolve(archivePath), "publication-receipt.json"]);
assert.equal(priceBytesDigest(receiptBytes), admission.receiptSha256);
const receipt = JSON.parse(receiptBytes.toString());
assert.equal(receipt.schema, "statistical-levels.hosted-publication-receipt.v1");
assert.equal(receipt.repository_id, 1263772150);
assert.equal(receipt.workflow_id, 306145344);
assert.equal(receipt.run_id, admission.runId);
assert.equal(receipt.run_attempt, admission.attempt);
assert.equal(receipt.published_sha, admission.revision);
assert.equal(receipt.provenance_sha256, admission.provenanceSha256);
const provenance = await checkedBundledSource("lib/statistical-levels");
assert.ok(provenance);
assert.equal(provenance.snapshots.length, 81);
process.env.STAT_LEVELS_LIVE_DATA = "false";
const page = await loadPublishedPage({asset: "SPY", frequency: "daily", window: "Full"});
assert.equal(page.data.manifest.baseline?.id, receipt.s3.baseline);
assert.equal(page.snapshot.id, admission.runtimeSnapshot);
const publication = await loadPriceParticipationPublication({loadPublishedPage: async () => page, sourceForSnapshot});
assert.equal(publication.series.length, 13);
const {id, sourceUrl} = publication.authority;
const document: BundledPriceProjection = {
  revision: receipt.published_sha, artifactSha256: admission.artifactSha256, receiptSha256: admission.receiptSha256,
  provenanceSha256: receipt.provenance_sha256, manifestSha256: provenance.snapshots.find(file => file.FILE === "manifest.json")!.SNAPSHOT_SHA256,
  runtimeSnapshot: page.snapshot.id, priceThrough: publication.priceThrough, authority: {id, sourceUrl},
  series: publication.series.map(({ticker, points}) => [ticker, points.map(({date, close}) => [date, close])]),
};
const bytes = Buffer.from(JSON.stringify(document) + "\n");
if (process.argv.includes("--write")) {
  await writeFile("lib/dashboard/bundled-price-projection.json", bytes);
  await writeFile("lib/dashboard/price-projection-admission.json", JSON.stringify({...admission, projectionSha256: priceBytesDigest(bytes)}, null, 2) + "\n");
} else {
  assert.equal(priceBytesDigest(bytes), admission.projectionSha256);
  assert.deepEqual(bytes, await readFile("lib/dashboard/bundled-price-projection.json"));
}
