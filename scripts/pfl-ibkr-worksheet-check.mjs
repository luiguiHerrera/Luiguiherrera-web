import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const requireTool = createRequire(resolve(process.env.PFL_TOOLS ?? ".", "package.json"));
const engine = process.env.PFL_BROWSER ?? "chromium";
const browser = await requireTool("playwright")[engine].launch();
const url = pathToFileURL(resolve("public/pfl/ibkr-private-check.html")).href;
const output = process.env.PFL_REPORT_DIR;
const controls = ["import", "rows", "positions", "values", "trades", "cash", "fx", "nav", "classes",
  "fees", "income", "flows", "performance", "coverage", "scope", "repeat", "clear"];
const states = ["UNTESTED", "MATCH", "DISCREPANCY", "NOT_IN_STATEMENT", "UNSUPPORTED"];
try {
  // WebKit's network emulation can reject even the initial file:// navigation when offline.
  // Deny HTTP(S) before opening the actual file, then exercise every control in offline mode.
  const context = await browser.newContext({ offline: engine !== "webkit", viewport: { width: 375, height: 812 } });
  await context.route(/^https?:\/\//, route => route.abort());
  const page = await context.newPage();
  const externalRequests = [];
  page.on("request", req => { if (!req.url().startsWith("blob:") && req.url() !== url) externalRequests.push(req.resourceType()); });
  const errors = [];
  page.on("pageerror", err => errors.push(err.name));
  await page.goto(url);
  await context.setOffline(true);
  assert.equal(page.url(), url);
  const report = async () => JSON.parse(await page.locator("#preview").textContent());
  assert.equal((await report()).result, "UNCHECKED");
  assert.equal(await page.locator("input,textarea,form").count(), 0);
  assert.deepEqual(Object.keys((await report()).checks), controls);
  await page.locator("#check-import").selectOption("MATCH");
  await page.locator("#language").selectOption("en");
  assert.equal(await page.locator("html").getAttribute("lang"), "en");
  assert.equal((await report()).checks.import, "MATCH");
  assert.equal((await report()).result, "INCOMPLETE");
  for (const id of controls) await page.locator("#check-" + id).selectOption("MATCH");
  assert.equal((await report()).result, "CHECKED");
  await page.locator("#check-income").selectOption("NOT_IN_STATEMENT");
  assert.equal((await report()).result, "LIMITED");
  await page.locator("#check-fx").selectOption("DISCREPANCY");
  assert.equal((await report()).result, "DIFFERENCES");
  await page.locator("#language").selectOption("es");
  await page.locator("#download").focus();
  const downloadEvent = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  const download = await downloadEvent;
  assert.equal(download.suggestedFilename(), "PFL-IBKR-private-review.json");
  const downloaded = JSON.parse(await readFile(await download.path(), "utf8"));
  assert.deepEqual(downloaded, await report());
  assert.deepEqual(Object.keys(downloaded), ["schema", "evidence", "format", "result", "checks"]);
  assert.ok(Object.values(downloaded.checks).every(state => states.includes(state)));
  await page.locator("#format").selectOption("FLEX_POSITIONS");
  assert.equal((await report()).result, "UNCHECKED");
  assert.equal((await report()).format, "FLEX_POSITIONS");
  await page.locator("#check-rows").selectOption("MATCH");
  await page.locator("#clear").click();
  assert.ok(Object.values((await report()).checks).every(state => state === "UNTESTED"));
  const accessibility = [];
  for (const locale of ["es", "en"]) {
    await page.locator("#language").selectOption(locale);
    await page.evaluate(requireTool("axe-core").source);
    const violations = await page.evaluate(async () => (await window.axe.run(document)).violations.map(v => v.id));
    assert.deepEqual(violations, []);
    accessibility.push({ locale, violations });
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(externalRequests, []);
  assert.deepEqual(errors, []);
  const result = { engine, offline: true, controls: controls.length, accessibility, externalRequests, errors, authenticStatementUsed: false };
  if (output) {
    await mkdir(output, { recursive: true });
    await writeFile(resolve(output, "ibkr-private-worksheet-" + engine + ".json"), JSON.stringify(result, null, 2));
  }
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
