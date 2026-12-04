import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import {getGldFlowPressure} from "./gld-flow-pressure.ts";

async function book(lastNav = 100, aumMultiplier = 1) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("GLD");
  sheet.addRow(["Date", "NAV", "Shares Outstanding", "Total Net Assets"]);
  for (let day = 1; day <= 21; day += 1) {
    const nav = day === 21 ? lastNav : 100;
    const shares = 1000 + day;
    sheet.addRow([new Date(Date.UTC(2026, 9, day)), nav, shares, nav * shares * aumMultiplier]);
  }
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

test("GLD preserves source checks, concurrent reads, same-date corrections and clock expiry", async t => {
  const accepted = await book();
  const revised = await book(102);
  const invalid = await book(102, 3);
  let body: BodyInit = accepted;
  let status = 200;
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(body, {status}));
  const clock = t.mock.method(Date, "now", () => Date.parse("2026-10-26T23:59:59Z"));
  const [first, second] = await Promise.all([getGldFlowPressure(), getGldFlowPressure()]);
  assert.deepEqual(first, second);
  assert.equal(first.dataStatus, "available");
  assert.equal(first.twentyDayImpliedPressureUsd, 2000);
  first.history[0].nav = -1;
  assert.equal(second.history[0].nav, 100);
  clock.mock.mockImplementation(() => Date.parse("2026-10-27T00:00:00Z"));
  const delayed = await getGldFlowPressure();
  assert.equal(delayed.dataStatus, "delayed");
  assert.equal(delayed.history[0].nav, 100);
  body = revised;
  const revision = await getGldFlowPressure();
  assert.equal(revision.asOf, first.asOf);
  assert.equal(revision.twentyDayImpliedPressureUsd, 2040);
  body = invalid;
  const rejected = await getGldFlowPressure();
  assert.equal(rejected.dataStatus, "pending");
  assert.equal(rejected.nav, null);
  body = revised;
  status = 503;
  assert.equal((await getGldFlowPressure()).dataStatus, "pending");
  status = 200;
  assert.deepEqual(await getGldFlowPressure(), revision);
  assert.equal(fetch.mock.callCount(), 7);
});

test("GLD admits a normal workbook through its limited stream reader", async t => {
  const response = new Response(await book());
  // Audit the read mode while returning a normal workbook with its original bytes.
  const aggregate = t.mock.method(response, "arrayBuffer");
  t.mock.method(globalThis, "fetch", async () => response);
  assert.equal((await getGldFlowPressure()).nav, 100);
  assert.equal(aggregate.mock.callCount(), 0);
});
