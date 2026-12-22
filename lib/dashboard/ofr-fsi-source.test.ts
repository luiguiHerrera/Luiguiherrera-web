import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { parseOfrFsiCsv, exportOfrFsiCsv, type OfrFsiSnapshot } from "./ofr-fsi.ts";
import { refreshOfrFsiSnapshot } from "./ofr-fsi-source.ts";

// Keep the original audited test cut and verify its original bytes independently
// of subsequent advances of the application's cold-start fallback.
const published = JSON.parse(readFileSync(new URL("./ofr-fsi-published.json", import.meta.url), "utf8"));
const seed = { csv: (published.csv as string).trimEnd().split("\n").filter((row, i) => !i || row.slice(0, 10) <= "2026-11-20").join("\n") + "\n",
  sourceHash: "14b7a27bfceef7079a4d790dc548ee9295c9000d69cc3e0864330a87fe9800b3", retrievedAt: "2026-11-25T00:03:20.639842Z" };
assert.equal(createHash("sha256").update(seed.csv).digest("hex"), seed.sourceHash);
const previous: OfrFsiSnapshot = { dataset: parseOfrFsiCsv(seed.csv), retrievedAt: seed.retrievedAt, sourceHash: seed.sourceHash, refreshStatus: "current" };
const fixedNow = () => new Date("2026-11-25T12:00:00Z");
const fetchResponse = (body: string, status = 200) => (async () => new Response(body, { status })) as typeof fetch;

test("failed network, HTTP and invalid publication retain complete last-valid history and dates", async () => {
  const failures = [
    (async () => { throw new TypeError("Network unavailable"); }) as typeof fetch,
    fetchResponse("Unavailable", 503), fetchResponse("<html>Maintenance</html>"),
    fetchResponse(seed.csv.replace("2026-11-20,-0.449", "2026-11-20,broken")),
  ];
  for (const fetcher of failures) {
    const retained = await refreshOfrFsiSnapshot(previous, fetcher, fixedNow);
    assert.equal(retained.refreshStatus, "retained");
    assert.equal(retained.dataset, previous.dataset);
    assert.equal(retained.dataset.observations.at(-1)?.date, "2026-11-20");
    assert.equal(retained.retrievedAt, previous.retrievedAt);
    assert.equal(retained.sourceHash, previous.sourceHash);
    assert.ok(retained.lastRefreshError);
  }
});
test("a successful refresh replaces revised history and clears a previous failure", async () => {
  const revised = seed.csv.replace("2000-01-03,", "1999-12-31,");
  const snapshot = await refreshOfrFsiSnapshot({ ...previous, refreshStatus: "retained", lastRefreshError: "error" }, fetchResponse(revised), fixedNow);
  assert.equal(snapshot.refreshStatus, "current");
  assert.equal(snapshot.lastRefreshError, undefined);
  assert.equal(snapshot.dataset.observations[0].date, "1999-12-31");
  assert.equal(snapshot.dataset.observations.at(-1)?.date, "2026-11-20");
  assert.equal(snapshot.retrievedAt, "2026-11-25T12:00:00.000Z");
  assert.notEqual(snapshot.sourceHash, previous.sourceHash);
});
test("a missing contribution is retained as missing without replacing the official index", async () => {
  const last = seed.csv.trimEnd().split("\n").at(-1)!;
  const csv = seed.csv + last.replace("2026-11-20,-0.449,-0.782", "2026-11-23,-0.449,") + "\n";
  const snapshot = await refreshOfrFsiSnapshot(previous, fetchResponse(csv), fixedNow);
  assert.equal(snapshot.refreshStatus, "current");
  assert.equal(snapshot.dataset.observations.at(-1)?.credit, null);
  assert.equal(snapshot.dataset.observations.at(-1)?.fsi, -0.449);
});
test("unexpected programming errors are not disguised as provider failures", async () => {
  await assert.rejects(refreshOfrFsiSnapshot(previous, (async () => { throw new ReferenceError("bug"); }) as typeof fetch), ReferenceError);
  await assert.rejects(refreshOfrFsiSnapshot(previous, fetchResponse(seed.csv), () => { throw new TypeError("clock bug"); }), TypeError);
});

test("HTTP 200 cannot roll back the cutoff, erase dated history or introduce a future observation", async () => {
  const lines = seed.csv.trimEnd().split("\n");
  const last = lines.at(-1)!;
  const largerWithGap = lines.filter((_, index) => index !== 500).concat(last.replace("2026-11-20", "2026-11-23"));
  for (const body of [[lines[0], last], lines.slice(0, -1), largerWithGap,
    lines.concat(last.replace("2026-11-20", "2026-11-26"))]) {
    const result = await refreshOfrFsiSnapshot(previous, fetchResponse(body.join("\n")), fixedNow);
    assert.equal(result.refreshStatus, "retained");
    assert.equal(result.sourceHash, seed.sourceHash);
    assert.equal(result.dataset, previous.dataset);
    assert.equal(result.retrievedAt, seed.retrievedAt);
  }
});

test("a complete revised source reports the change and keeps fine historical precision in exported differences", async () => {
  const revised = seed.csv.replace("2000-01-03,2.14,", "2000-01-03,2.15,");
  const result = await refreshOfrFsiSnapshot(previous, fetchResponse(revised), fixedNow);
  assert.deepEqual(result.changes, { previousHash: seed.sourceHash, added: 0, revised: 1, redated: 0 });
  const point = result.dataset.observations.find(row => row.date === "2022-01-03")!;
  const csv = exportOfrFsiCsv(result.dataset, [point]).trimEnd().split("\r\n");
  assert.equal(csv[1].split(",")[10], "2021-12-03");
  assert.ok(Math.abs(Number(csv[1].split(",")[11]) - (-1.729443708510041)) < 1e-14);
});

test("a full date grid cannot erase published values; existing gaps and numeric revisions are admissible", async () => {
  const lines = seed.csv.trimEnd().split("\n");
  const blank = (line: string, field: number) => {
    const cells = line.split(",");
    cells[field] = "";
    return cells.join(",");
  };
  for (const body of [
    lines.map((row, i) => i > 0 && i < lines.length - 1 ? blank(row, 1) : row),
    lines.map((row, i) => i === 1 ? blank(row, 2) : row),
  ]) {
    const retained = await refreshOfrFsiSnapshot(previous, fetchResponse(body.join("\n")), fixedNow);
    assert.equal(retained.refreshStatus, "retained");
    assert.equal(retained.dataset, previous.dataset);
    assert.equal(retained.sourceHash, previous.sourceHash);
    assert.equal(retained.retrievedAt, previous.retrievedAt);
  }
  const withGap = lines.map((row, i) => i === 1 ? blank(row, 2) : row).join("\n");
  const previousWithGap = { ...previous, dataset: parseOfrFsiCsv(withGap),
    sourceHash: createHash("sha256").update(withGap).digest("hex") };
  const stillMissing = await refreshOfrFsiSnapshot(previousWithGap, fetchResponse(withGap), fixedNow);
  assert.equal(stillMissing.refreshStatus, "current");
  assert.equal(stillMissing.dataset.observations[0].credit, null);
  const completed = await refreshOfrFsiSnapshot(previousWithGap, fetchResponse(seed.csv), fixedNow);
  assert.equal(completed.refreshStatus, "current");
  assert.equal(completed.changes?.revised, 1);
});

test("the 17 December handover preserves the full reviewed history and official source bytes", async () => {
  const snapshot = await refreshOfrFsiSnapshot(previous, fetchResponse(published.csv), () => new Date(published.retrievedAt));
  assert.equal(snapshot.refreshStatus, "current");
  assert.equal(snapshot.sourceHash, published.sourceHash);
  assert.equal(snapshot.sourceHash, "43056fa5af7e5e5c3f46d393f8042f8245413d6f6f59c5e40b92432821664a55");
  assert.equal(snapshot.dataset.observations.at(-1)?.date, "2026-12-17");
  assert.equal(snapshot.dataset.observations.at(-1)?.fsi, -1.755);
  assert.equal(snapshot.changes?.revised, 0);
  assert.equal(snapshot.changes?.redated, 0);
});
