import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { getGldFlowPressure } from "../../lib/dashboard/adapters/gld-flow-pressure.ts";

test("the public GLD reader uses no UUID method, including on an XLSX with extended formatting", async t => {
  const require = createRequire(import.meta.url);
  const fromExcel = createRequire(require.resolve("exceljs/package.json"));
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
  const sheet = book.addWorksheet("GLD");
  sheet.addRow(["Date", "NAV", "Shares Outstanding", "Total Net Assets"]);
  for (let day = 1; day <= 21; day++) {
    sheet.addRow([new Date(Date.UTC(2026, 9, day)), 100, 1000, 100000]);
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
  assert.deepEqual([...reads], ["v4"]);
  assert.deepEqual(calls, []);
});
