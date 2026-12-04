import assert from "node:assert/strict";
import test from "node:test";
import { readLimitedBytes } from "./read-limited-bytes.ts";

test("provider admission preserves original bytes at the limit and an empty response", async () => {
  const bytes = Uint8Array.of(0, 7, 128, 255);
  assert.deepEqual(await readLimitedBytes(new Response(bytes), 4), bytes);
  assert.deepEqual(await readLimitedBytes(new Response(null), 4), new Uint8Array(0));
});

test("a small synthetic stream is cancelled at its configured four-byte limit", async () => {
  let chunks = 0;
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(Uint8Array.of(1, 2, 3));
      chunks++;
    },
    cancel() { cancelled = true; },
  }, { highWaterMark: 0 });
  assert.equal(await readLimitedBytes(new Response(body), 4), null);
  assert.equal(chunks, 2);
  assert.equal(cancelled, true);
});
