import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { getGldFlowPressure } from "../../lib/dashboard/adapters/gld-flow-pressure.ts";
import { fetchCapitalFlowSource } from "../../lib/dashboard/capital-flows-source.mjs";
import { sessionDates } from "../../lib/research/mcclellan-core.mjs";

test("the GLD readers use neither UUID generation nor filesystem globbing for XLSX input", async t => {
  const require = createRequire(import.meta.url);
  const fromExcel = createRequire(require.resolve("exceljs/package.json"));
  const fromArchiver = createRequire(fromExcel.resolve("archiver/package.json"));
  const fromZipStream = createRequire(fromArchiver.resolve("zip-stream/package.json"));
  const globCalls = [];
  const glob = fromArchiver("glob");
  t.mock.method(glob, "sync", pattern => { globCalls.push(pattern); return [pattern]; });
  // Both archiver-utils copies use glob.sync for filesystem expansion. The
  // positive controls exercise their actual API with a harmless local stand-in.
  for (const consumer of [fromArchiver, fromZipStream]) {
    const fromUtils = createRequire(consumer.resolve("archiver-utils/package.json"));
    assert.equal(fromUtils("glob"), glob);
    assert.deepEqual(consumer("archiver-utils").file.expand("fixture.xlsx"), ["fixture.xlsx"]);
  }
  assert.deepEqual(globCalls, ["fixture.xlsx", "fixture.xlsx"]);
  globCalls.length = 0;
  const uuid = fromExcel("uuid");
  const entry = require.cache[fromExcel.resolve("uuid")];
  const reads = new Set();
  const calls = [];
  entry.exports = new Proxy(uuid, {
    get(target, key) {
      const value = Reflect.get(target, key);
      if (!["v3", "v4", "v5", "v6"].includes(key)) return value;
      reads.add(key);
      return (...args) => { calls.push([key, args.length]); return value(...args); };
    },
  });
  t.after(() => { entry.exports = uuid; });
  const { Workbook } = require("exceljs");
  const book = new Workbook();
  const sheet = book.addWorksheet("navhist");
  sheet.getCell("B2").value = "GLD";
  sheet.getRow(4).values = ["Date", "NAV", "Shares Outstanding", "Total Net Assets"];
  for (const day of sessionDates("2024-01-03", "2026-10-21")) {
    sheet.addRow([new Date(day + "T12:00Z"), 100, 1000, 100000]);
  }
  // An ExcelJS writer genuinely needs a UUID for this format. It is the positive control for the probe.
  sheet.addConditionalFormatting({ ref: "B2:B22", rules: [{
    type: "iconSet", iconSet: "3Stars", priority: 1,
    cfvo: [{ type: "min" }, { type: "percent", value: 33 }, { type: "percent", value: 67 }],
  }] });
  const bytes = await book.xlsx.writeBuffer();
  assert.deepEqual(calls, [["v4", 0]]);
  calls.length = 0;
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url, "https://www.ssga.com/library-content/products/fund-data/etfs/us/navhist-us-en-gld.xlsx");
    return new Response(bytes);
  });
  assert.equal((await getGldFlowPressure()).nav, 100);
  const flows = await fetchCapitalFlowSource("gold", { asOf: "2026-10-21T23:00:00Z" });
  assert.equal(flows.cutoffDate, "2026-10-21");
  assert.equal(flows.points.length, 400);
  assert.deepEqual([...reads], ["v4"]);
  assert.deepEqual(calls, []);
  assert.deepEqual(globCalls, []);
});
