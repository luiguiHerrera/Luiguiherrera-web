import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// Preserve the exact historical input used by the November and December 2
// release tests when advancing the bundled fallback with new official rows.
export function novemberOfrFixture(publication) {
  const csv = publication.csv.trimEnd().split("\n")
    .filter((row, i) => i === 0 || row.slice(0, 10) <= "2026-11-27").join("\n") + "\n";
  const sourceHash = "2492662206cc88882ea5608fe15c2aa2f729e8c9ba56f36014a312dfecb8f6e4";
  assert.equal(createHash("sha256").update(csv).digest("hex"), sourceHash);
  return { csv, sourceHash, retrievedAt: "2026-12-02T08:49:59.989Z" };
}
