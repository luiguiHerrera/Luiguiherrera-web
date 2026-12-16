// Pass an isolated Playwright installation, engine, binary, origin and output JSON.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const [tools, engine, executablePath, base, output] = process.argv.slice(2);
assert.equal(new URL(base).hostname, "127.0.0.1");
const browser = await createRequire(path.join(tools, "package.json"))("playwright")[engine]
  .launch({executablePath, timeout:15000});
const results = [];
const zip = "/research/tom-decay/downloads/qtomdecay-0.4.0.zip";
const zipHash = "67032752e6707d0ec9e7bdc071b54284012ad11f34c5ffe0e7ddd4a47cc779cd";

try {
  for (const width of [1440,390]) {
    const ctx = await browser.newContext({viewport:{width,height:900}, acceptDownloads:true,serviceWorkers:"block"});
    await ctx.route("**/*",route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    for (const [locale, home, resources, study, archive, analysis] of [
      ["es","/","/recursos","/investigacion/el-fantasma-de-una-anomalia","/informes/primer-informe-julio-2026","/analisiscuantitativo"],
      ["en","/en","/en/resources","/en/research/the-ghost-of-an-anomaly","/en/reports/first-july-2026","/en/quantitative-analysis"],
    ]) {
      const row = {engine, width, locale, checks:[], errors:[]};
      results.push(row);
      try {
        await page.goto(base+home);
        if (width === 390) {
          const menu = page.getByRole("button",{name:locale==="es"?"Abrir navegación":"Open navigation"});
          await menu.focus();
          await page.keyboard.press("Enter");
          assert.equal(await menu.getAttribute("aria-expanded"),"true");
        }
        await page.locator('header a[href="'+resources+'"]:visible').first().click();
        await page.waitForURL(base+resources);
        row.checks.push("menu, keyboard, resources");
        const tab = page.locator("#resource-tab-stata");
        await tab.click();
        await tab.focus();
        await page.keyboard.press("Home");
        assert.equal(await page.locator("#resource-tab-tradingview").getAttribute("aria-selected"), "true");
        await tab.click();
        const card = page.locator("#stata [data-resource=qtomdecay]");
        const down = page.waitForEvent("download");
        await card.locator("a[download]").click();
        const download = await down;
        assert.equal(createHash("sha256").update(await readFile(await download.path())).digest("hex"),zipHash);
        await card.locator('a[href="'+study+'"]').click();
        await page.waitForURL(base+study);
        assert.ok(await page.locator('a[href="'+zip+'"]').count());
        await page.locator("#explorer summary").click();
        const table = page.locator("#grid table");
        await table.locator("tbody tr").first().waitFor();
        const csvEvent = page.waitForEvent("download");
        await page.locator("#csv").click();
        const csv = await csvEvent;
        const csvText = await readFile(await csv.path(), "utf8");
        const headings = await table.locator("thead th").allTextContents();
        assert.equal(csvText.split(/\r?\n/, 1)[0], headings.join(","));
        assert.ok(csv.suggestedFilename().endsWith(".csv"));
        await page.locator('a[href="'+resources+'#stata"]').click();
        await page.waitForURL(base+resources+'#stata');
        await page.goBack();
        await page.waitForURL(base+study);
        assert.equal(await page.locator("html").getAttribute("lang"),locale);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
        row.checks.push("tabs, ZIP bytes, reciprocal study, history, width");
        await page.goto(base+archive);
        const other = locale==="es"?"en":"es";
        const alternate = await page.locator('link[hreflang="'+other+'"]').getAttribute("href");
        await page.locator('header a[href="'+new URL(alternate).pathname+'"]:visible').first().click();
        await page.waitForURL(base+new URL(alternate).pathname);
        row.checks.push("translated archive edition");
        await page.goto(base+analysis);
        await page.waitForFunction(()=>document.querySelectorAll("h1").length===1);
        assert.equal(await page.locator("main").count(),1);
        row.checks.push("hydrated statistical heading and landmark");
        await page.goto(base+resources+'#stata');
        await page.addScriptTag({path:path.resolve("node_modules/axe-core/axe.min.js")});
        row.axe = await page.evaluate(async () => (await window.axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21aa"]}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})));
        const toolsInLocale = locale === "es"
          ? ["/dashboard", "/diagnostico", "/presupuesto", "/deudas", "/simuladordedecisiones", "/fragilidad-de-portafolio"]
          : ["/en/dashboard", "/en/diagnostic", "/en/budget", "/en/debt", "/en/financial-decision-simulator", "/en/portfolio-fragility"];
        for (const route of toolsInLocale) {
          await page.goto(base + route);
          await page.locator("main h1:visible").first().waitFor();
          assert.equal(await page.locator("html").getAttribute("lang"), locale);
          assert.ok(await page.locator("footer a[href]").count());
          assert.ok(await page.locator("main button, main select, main input, main a[href], main summary").count());
        }
        row.checks.push("dashboard and five financial tools");
      } catch (error) {
        row.errors.push(String(error));
      }
      await writeFile(output,JSON.stringify(results,null,2));
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}
if (results.some(r=>r.errors.length || r.axe?.length)) process.exitCode = 1;
