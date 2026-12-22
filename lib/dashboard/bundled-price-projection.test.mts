import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { loadPublishedPage, loadPublishedPageOrProjection, sourceForSnapshot } from "../statistical-levels/published-data.ts";
import { readBundledPriceProjection } from "./read-bundled-price-projection.ts";
import { loadPriceParticipationPublication, pricePublicationAt, PriceParticipationSourceError } from "./price-participation-source.ts";
import { buildPriceParticipation, exportPriceParticipationCsv, PRICE_PARTICIPATION_WINDOWS } from "./price-participation.ts";

test("the admitted projection preserves all prices, gaps, CSVs and current clock evidence", async () => {
  process.env.STAT_LEVELS_LIVE_DATA = "false";
  const evidence = {publishedAt:null,producerCompletedAt:null,producerRunId:null,latestCompletedRun:null,readFailure:null,producerFailureAt:null};
  const compact = await readBundledPriceProjection(evidence);
  assert.ok(compact);
  const old = await loadPriceParticipationPublication({loadPublishedPage, sourceForSnapshot, now:() => new Date(compact.authority.retrievedAt)});
  assert.deepEqual(compact, old);
  assert.equal(compact.series.length, 13);
  for (const window of PRICE_PARTICIPATION_WINDOWS) {
    const view = (prices: typeof old) => buildPriceParticipation({...prices, breadth:null}, window);
    assert.deepEqual(view(compact), view(old));
    assert.equal(exportPriceParticipationCsv(view(compact)), exportPriceParticipationCsv(view(old)));
  }
  for (const clock of ["2026-11-27T18:25:00Z", "2026-12-01T22:00:00Z", "2026-12-15T22:00:00Z"]) {
    assert.deepEqual(pricePublicationAt(old,clock), pricePublicationAt(compact,clock));
  }
  const retained = await readBundledPriceProjection({...evidence, readFailure:"HTTP_503"});
  assert.equal(retained?.refreshStatus, "retained");
  assert.deepEqual(retained?.series, compact.series);
});

test("materialization failure falls back; changed original files reject and may recover", async () => {
  process.env.STAT_LEVELS_LIVE_DATA = "false";
  const original = process.cwd();
  const temp = await mkdtemp(path.join(tmpdir(), "price-projection-"));
  const old = path.join(original,"lib/statistical-levels/web-fallback");
  const clone = path.join(temp,"lib/statistical-levels/web-fallback");
  const dashboard = path.join(temp,"lib/dashboard");
  const artifact = path.join(dashboard,"bundled-price-projection.json");
  const provenance = path.join(clone,"generated-provenance.json");
  const evidence = {publishedAt:null,producerCompletedAt:null,producerRunId:null,latestCompletedRun:null,readFailure:null,producerFailureAt:null};
  try {
    await mkdir(dashboard,{recursive:true});
    await mkdir(path.join(clone,"generated/assets"),{recursive:true});
    await symlink(path.join(old,"generated/seasonality"),path.join(clone,"generated/seasonality"));
    await symlink(path.join(old,"generated/manifest.json"),path.join(clone,"generated/manifest.json"));
    for (const file of await readdir(path.join(old,"generated/assets"))) {
      await symlink(path.join(old,"generated/assets",file),path.join(clone,"generated/assets",file));
    }
    await copyFile(path.join(old,"generated-provenance.json"),provenance);
    process.chdir(temp);
    assert.equal(await readBundledPriceProjection(evidence), null);
    const fallback = await loadPublishedPageOrProjection({asset:"SPY"}, readBundledPriceProjection);
    assert.ok("snapshot" in fallback);
    await writeFile(artifact,"{}");
    assert.equal(await readBundledPriceProjection(evidence), null);
    await copyFile(path.join(original,"lib/dashboard/bundled-price-projection.json"),artifact);
    const spy = path.join(clone,"generated/assets/SPY.json");
    await unlink(spy);
    await writeFile(spy,"{}");
    await assert.rejects(readBundledPriceProjection(evidence), PriceParticipationSourceError);
    await unlink(spy);
    await symlink(path.join(old,"generated/assets/SPY.json"),spy);
    assert.ok(await readBundledPriceProjection(evidence));
    const text = await readFile(provenance, "utf8");
    await writeFile(provenance,text + " ");
    await assert.rejects(readBundledPriceProjection(evidence), PriceParticipationSourceError);
    await writeFile(provenance,JSON.stringify({...JSON.parse(text), BASELINE_ID:"other-edition"}));
    await assert.rejects(readBundledPriceProjection(evidence), PriceParticipationSourceError);
    await writeFile(provenance,text);
    assert.ok(await readBundledPriceProjection(evidence));
  } finally { process.chdir(original); await rm(temp,{recursive:true,force:true}); }
});
