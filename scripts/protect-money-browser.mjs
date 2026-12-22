import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const toolDir = process.env.PROTECT_BROWSER_TOOLS;
const origin = process.env.PROTECT_ORIGIN ?? "http://127.0.0.1:4172";
const output = process.env.PROTECT_EVIDENCE ?? "/tmp/protect-evidence";
assert.ok(toolDir, "PROTECT_BROWSER_TOOLS must contain playwright and axe-core");
const require = createRequire(path.join(toolDir, "package.json"));
const playwright = require("playwright");
const browsers = process.env.PROTECT_ENGINE ? [process.env.PROTECT_ENGINE] : ["chromium", "firefox", "webkit"];
const widths = [1920, 1440, 768, 390, 375];
const products = ["broker", "instrument", "crypto", "property", "private", "other"];
const territories = ["es", "eu", "other", "unknown"];
const dimensions = ["identity", "product", "custody", "conduct", "fit"];
const actionIds = ["retained", "extra", "clone", "payee", "remote", "credentials", "recovery"];
const languages = {
  es: { path: "/protege-tu-dinero", h1: "Protege tu dinero", work: "Revisa la propuesta", incident: "Qué hacer ahora", reset: "Restablecer", cancel: "Cancelar", clear: "Borrar revisión", pdf: "Descargar PDF", title: "Informe de diligencia previa", pdfPriority: "Acciones prioritarias", unlock: "Pago adicional para desbloquear retiros", authorize: /Confirmé con el supervisor/, sources: "Centro de fuentes oficiales", fraud: "Modalidades de fraude", framework: "Marco de protección al inversor", related: ["/diagnostico", "/simuladordedecisiones"] },
  en: { path: "/en/protect-your-money", h1: "Protect your money", work: "Review the offer", incident: "What to do now", reset: "Reset", cancel: "Cancel", clear: "Clear review", pdf: "Download PDF", title: "Due diligence report", pdfPriority: "Priority actions", unlock: "Extra payment to unlock withdrawals", authorize: /I confirmed with the authority/, sources: "Official sources", fraud: "Fraud patterns", framework: "Investor protection framework", related: ["/en/diagnostic", "/en/financial-decision-simulator"] },
};
const summaries = [];
await mkdir(output, { recursive: true });

for (const engine of browsers) {
  const browser = await playwright[engine].launch();
  try {
    for (const [locale, copy] of Object.entries(languages)) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true, reducedMotion: "reduce" });
      page.setDefaultTimeout(12000);
      const consoleErrors = [];
      const sitePrefetch = [];
      const network = [];
      const report = { engine, version: browser.version(), locale, contexts: [], layouts: [], privacy: {}, consoleErrors, sitePrefetch, actions: [], dimensions: [], axe: [] };
      const record = (message, source) => {
        if (engine === "webkit" && message.includes("_rsc=") && message.includes("due to access control checks")) sitePrefetch.push({ message, source });
        else consoleErrors.push({ message, source });
      };
      page.on("pageerror", error => record(error.message, "pageerror"));
      page.on("console", message => { if (message.type() === "error") record(message.text(), "console"); });
      page.on("request", request => {
        const url = new URL(request.url());
        if (["data:", "blob:"].includes(url.protocol)) return;
        const knownBrandImage = url.pathname === "/_next/image" &&
          url.searchParams.get("url") === "/brand/luigui-herrera/v1/luigui-herrera-monograma-lh-transparent-lossless.webp" &&
          /^\d+$/.test(url.searchParams.get("w") ?? "") && /^\d+$/.test(url.searchParams.get("q") ?? "") &&
          [...url.searchParams.keys()].every(key => ["url", "w", "q"].includes(key));
        if (url.origin !== origin || request.method() !== "GET" || request.postData() || (!knownBrandImage && [...url.searchParams.keys()].some(key => key !== "_rsc"))) {
          network.push({ url: request.url(), method: request.method() });
        }
      });

      const load = await page.goto(origin + copy.path, { waitUntil: "load" });
      assert.equal(load.status(), 200);
      assert.equal(await page.locator("html").getAttribute("lang"), locale);
      assert.equal(await page.getByRole("heading", { level: 1, name: copy.h1, exact: true }).count(), 1);
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), "https://www.luiguiherrera.com" + copy.path);
      for (const [lang, related] of Object.entries(languages))
        assert.equal(await page.locator(`link[hreflang="${lang}"]`).getAttribute("href"), "https://www.luiguiherrera.com" + related.path);
      assert.equal(await page.locator("[data-report]").count(), 0);
      assert.equal(await page.locator("main input[type=text], main textarea").count(), 0);
      await page.evaluate(() => document.fonts.ready);

      const select = (id, value) => page.locator(id).selectOption(value);
      const row = id => page.locator(`[data-check="${id}"]`);
      const choose = (id, value) => row(id).locator("select").selectOption(value);
      const display = async panel => {
        await page.locator(`[data-path="${panel}"]`).press("Enter");
        await page.waitForFunction(selected =>
          document.querySelector(`[data-path="${selected}"]`)?.getAttribute("aria-pressed") === "true" &&
          document.activeElement?.id === "dd-work-title", panel);
      };
      const readTotal = async name => Number(await page.locator(`[data-report] dl > div[data-tone="${name}"] dd`).innerText());
      const open = async id => {
        const button = page.locator(`[data-dimension="${id}"]`);
        if (await button.getAttribute("aria-current") !== "step") {
          if (await button.isVisible()) await button.press("Enter");
          else await page.locator("#dd-dimension-select").selectOption(id);
        }
        assert.equal(await button.getAttribute("aria-current"), "step");
        assert.equal(await page.locator("[data-dimension][aria-current=step]").count(), 1);
        assert.equal(await page.locator("#dd-dimension-select").inputValue(), id);
        assert.equal(await page.locator("#dd-active-dimension").count(), 1);
      };
      const top = () => page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      const axe = async state => {
        if (engine !== "chromium") return;
        await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
        const violations = await page.evaluate(async () => (await window.axe.run({ include: ["[data-protect-money]"] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] })).violations);
        const results = violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => n.target) }));
        report.axe.push({ state, results });
        assert.deepEqual(results, []);
      };

      // The incident path exposes the response before asking for information.
      await display("act");
      const actionTitle = page.getByRole("heading", { name: copy.incident, exact: true });
      await page.waitForFunction(() => document.activeElement?.id === "dd-work-title");
      assert.equal(await actionTitle.count(), 1);
      assert.equal(await page.locator("#dd-product").count(), 0);
      assert.equal(await page.locator("#dd-workspace ol > li").count(), 6);
      for (const id of actionIds) {
        const entry = page.locator(`[data-situation="${id}"]`);
        await entry.locator("summary").press("Enter");
        assert.equal(await entry.getAttribute("open"), "");
        assert.ok((await entry.locator("p").innerText()).length > 45);
        report.actions.push(id);
      }
      const steps = page.locator("#dd-workspace ol > li");
      for (const index of [0, 1]) {
        assert.ok(await steps.nth(index).locator("h3").isVisible());
        assert.equal(await steps.nth(index).locator("details").count(), 0);
      }
      for (const index of [2, 3, 4, 5]) {
        assert.equal(await steps.nth(index).locator("details").count(), 1);
        const details = steps.nth(index).locator("details");
        if (await details.getAttribute("open") === null) await details.locator("summary").press("Enter");
        assert.ok(await details.locator("p").isVisible());
      }
      const directSources = await steps.nth(4).locator('a[href="#dd-sources"]').isVisible();
      assert.equal(directSources, true);
      await axe("action-desktop");
      await display("review");
      await page.waitForFunction(() => document.activeElement?.id === "dd-work-title");
      assert.equal(await page.getByRole("heading", { name: copy.work, exact: true }).count(), 1);
      assert.equal(await page.locator("[data-report]").count(), 0);

      for (const product of products) {
        await select("#dd-product", product);
        for (const jurisdiction of territories) {
          await select("#dd-jurisdiction", jurisdiction);
          assert.equal(await page.locator("#dd-service").inputValue(), "unknown");
          const pending = await readTotal("pending");
          assert.ok(pending > 25);
          assert.equal(await readTotal("checked"), 0);
          assert.equal(await readTotal("discrepancy"), 0);
          assert.equal(await readTotal("na"), 0);
          assert.equal(await page.locator("[data-priority]").count(), 0);
          assert.equal(await page.locator("[data-check=authorization] option[value=na]").count(), 0);
          report.contexts.push({ product, jurisdiction, pending });
        }
      }

      await select("#dd-product", "broker");
      await select("#dd-jurisdiction", "es");
      await select("#dd-service", "advice");
      await open("identity");
      assert.equal(await page.locator("[data-dimension]").count(), 5);
      const prev = page.locator("[data-dimension-prev]");
      const next = page.locator("[data-dimension-next]");
      assert.ok(await prev.isDisabled());
      for (const dim of dimensions.slice(1)) {
        await next.press("Enter");
        await page.waitForFunction(() => document.activeElement?.id === "dd-dimension-title");
        assert.equal(await page.locator("[data-dimension][aria-current=step]").getAttribute("data-dimension"), dim);
        report.dimensions.push(dim);
      }
      assert.ok(await next.isDisabled());
      await prev.press("Enter");
      await page.waitForFunction(() => document.activeElement?.id === "dd-dimension-title");
      assert.equal(await page.locator("[data-dimension][aria-current=step]").getAttribute("data-dimension"), "conduct");
      await open("identity");
      report.dimensions.unshift("identity");
      assert.equal(await row("register").isVisible(), false);
      await choose("authorization", "discrepancy");
      assert.equal(await row("register").isVisible(), true);
      assert.equal(await page.locator("[data-priority]").count(), 0);
      const confirmed = page.getByRole("checkbox", { name: copy.authorize });
      await confirmed.check();
      const priority = page.locator("[data-priority]");
      assert.equal(await priority.count(), 1);
      assert.equal(await page.locator("[data-report] [data-priority]").count(), 0);
      assert.ok(await page.locator("[data-priority] + [data-review-grid]").count());
      await select("#dd-jurisdiction", "eu");
      assert.equal(await row("authorization").locator("select").inputValue(), "pending");
      assert.equal(await page.locator("[data-priority]").count(), 0);
      await choose("legal", "checked");
      await row("legal").locator("input[type=checkbox]").check();
      await open("conduct");
      await choose("unlock", "discrepancy");
      assert.ok((await page.locator("[data-priority]").innerText()).includes(copy.unlock));
      await open("fit");
      assert.equal(await row("assessment").isVisible(), true);

      await select("#dd-product", "property");
      await select("#dd-service", "direct");
      assert.equal(await row("assessment").count(), 0);
      await open("identity");
      assert.equal(await row("legal").locator("select").inputValue(), "checked");
      assert.ok(await row("legal").locator("input[type=checkbox]").isChecked());
      await open("custody");
      await choose("custodian", "na");
      assert.equal(await readTotal("na"), 1);
      await select("#dd-service", "pooled");
      assert.equal(await readTotal("na"), 0);
      assert.equal(await row("custodian").locator("option[value=na]").count(), 0);
      assert.equal(await readTotal("checked"), 1);
      assert.equal(await readTotal("discrepancy"), 1);
      assert.ok((await priority.innerText()).includes(copy.unlock));
      await priority.locator("button").press("Enter");
      await actionTitle.waitFor();
      await display("review");
      assert.ok((await priority.innerText()).includes(copy.unlock));
      assert.equal(await readTotal("checked"), 1);
      await axe("review-desktop");

      const panel = page.locator("[data-report]");
      const pendingGroup = panel.locator("details").filter({ has: page.locator("summary").filter({ hasText: locale === "es" ? /^Verificaciones pendientes/ : /^Checks still pending/ }) });
      await pendingGroup.locator("summary").press("Enter");
      await page.waitForFunction(() => {
        const report = document.querySelector("[data-report]");
        return report.offsetHeight > innerHeight - 112 && getComputedStyle(report).position !== "sticky";
      });
      await pendingGroup.locator("summary").press("Enter");

      const downloading = page.waitForEvent("download");
      await page.getByRole("button", { name: copy.pdf, exact: true }).press("Enter");
      const download = await downloading;
      const filename = path.join(output, `report-${engine}-${locale}.pdf`);
      await download.saveAs(filename);
      const pdf = await readFile(filename, "ascii");
      assert.match(pdf, /^%PDF-1.4/);
      assert.ok(pdf.includes(copy.title) && pdf.includes(copy.pdfPriority) && pdf.includes(copy.unlock));
      assert.ok(pdf.includes("https://www.esma.europa.eu"));
      assert.equal(await download.failure(), null);
      report.pdf = { bytes: pdf.length, name: download.suggestedFilename() };

      for (const width of widths) {
        await page.setViewportSize({ width, height: 1000 });
        for (const mode of ["act", "review"]) {
          await display(mode);
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          assert.ok(overflow <= 1, `${engine}/${locale}/${width}/${mode} overflows by ${overflow}`);
          assert.equal(await page.locator("main h1").isVisible(), true);
          if (mode === "review") {
            const grid = await page.locator("[data-review-grid]").evaluate(element => {
              const children = Array.from(element.children, child => child.getBoundingClientRect());
              return {
                columns: getComputedStyle(element).gridTemplateColumns.split(" ").length,
                navigationBeforeQuestions: children[0].top < children[1].top,
                reportBelow: children[2].top >= children[1].bottom - 1,
                overlap: children[0].left < children[1].right - 1 && children[0].right > children[1].left + 1 &&
                  children[0].top < children[1].bottom - 1 && children[0].bottom > children[1].top + 1,
              };
            });
            assert.equal(grid.columns, width >= 1440 ? 3 : width === 768 ? 2 : 1);
            assert.equal(grid.navigationBeforeQuestions, width < 768);
            assert.equal(grid.reportBelow, width < 1440);
            assert.equal(grid.overlap, false);
            if (width < 768) {
              await open("identity");
              assert.equal(await row("legal").locator("select").inputValue(), "checked");
              await open("conduct");
              await choose("unlock", "pending");
              assert.equal(await priority.count(), 0);
              await choose("unlock", "discrepancy");
              await page.waitForFunction(() => {
                const bounds = document.querySelector("[data-priority]")?.getBoundingClientRect();
                return bounds && bounds.top >= 45 && bounds.bottom <= innerHeight + 1;
              });
              assert.ok((await priority.innerText()).includes(copy.unlock));
              const toggle = panel.locator('button[aria-controls="dd-report-body"]');
              assert.equal(await toggle.getAttribute("aria-expanded"), "false");
              assert.equal(await page.locator("#dd-report-body").isVisible(), false);
              await toggle.press("Enter");
              assert.equal(await page.locator("#dd-report-body").isVisible(), true);
              assert.equal(await panel.evaluate(element => getComputedStyle(element).position), "static");
              if (width === 390) await axe("review-mobile");
              await toggle.press("Enter");
              await open("custody");
            }
          } else if (width === 390) {
            await axe("action-mobile");
          }
          report.layouts.push({ width, mode, overflow });
          if (engine === "chromium" && ((width === 1440 && mode === "review") || (width === 390 && mode === "act"))) {
            await top();
            await page.screenshot({ path: path.join(output, `protect-${locale}-${mode}-${width}.jpg`), type: "jpeg", quality: 63, animations: "disabled", fullPage: true });
          }
        }
      }

      await page.getByRole("button", { name: copy.reset, exact: true }).press("Enter");
      const dialog = page.getByRole("dialog");
      assert.ok(await dialog.isVisible());
      await page.getByRole("button", { name: copy.cancel, exact: true }).press("Enter");
      assert.equal(await readTotal("discrepancy"), 1);
      await page.getByRole("button", { name: copy.reset, exact: true }).press("Enter");
      await page.getByRole("button", { name: copy.clear, exact: true }).press("Enter");
      assert.equal(await page.locator("#dd-product").inputValue(), "");
      assert.equal(await page.locator("[data-report]").count(), 0);
      assert.equal(await page.evaluate(() => document.activeElement?.id), "dd-product");

      for (const title of [copy.sources, copy.fraud, copy.framework])
        await page.locator("main details > summary").filter({ hasText: new RegExp(`${title}$`) }).press("Enter");
      for (const item of await page.locator("[data-pattern] summary").all()) await item.press("Enter");
      assert.equal(await page.locator("[data-pattern][open]").count(), 6);
      const official = await page.locator("main a[href^=https]").evaluateAll(links => [...new Set(links.map(a => a.href))]);
      assert.equal(official.length, 13);
      for (const url of official) assert.equal(new URL(url).protocol, "https:");
      for (const link of copy.related) assert.ok(await page.locator(`main a[href="${link}"]`).isVisible());

      const storage = await page.evaluate(async () => ({
        local: Object.keys(localStorage), session: Object.keys(sessionStorage), cookies: document.cookie,
        databases: typeof indexedDB.databases === "function" ? (await indexedDB.databases()).map(db => db.name) : [],
      }));
      assert.deepEqual(storage, { local: [], session: [], cookies: "", databases: [] });
      await page.reload({ waitUntil: "load" });
      assert.equal(await page.locator("#dd-product").count(), 0);
      const other = locale === "en" ? "es" : "en";
      const langLink = page.getByRole("link", { name: other.toUpperCase(), exact: true });
      assert.equal(await langLink.getAttribute("href"), languages[other].path);
      await langLink.press("Enter");
      await page.waitForURL(origin + languages[other].path);
      await page.getByRole("heading", { level: 1, name: languages[other].h1, exact: true }).waitFor();
      assert.equal(await page.locator("html").getAttribute("lang"), other);
      assert.deepEqual(consoleErrors, []);
      assert.deepEqual(network, []);
      report.privacy = { storage, network };
      summaries.push(report);
      await writeFile(path.join(output, `browser-${engine}-${locale}.json`), JSON.stringify(report, null, 2));
      console.log(JSON.stringify({ engine, locale, contexts: report.contexts.length, layouts: report.layouts.length, actions: report.actions.length, dimensions: report.dimensions.length, axe: report.axe.length, pdf: report.pdf, sitePrefetch: sitePrefetch.length }));
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
await writeFile(path.join(output, `browser-${process.env.PROTECT_ENGINE ?? "all"}-summary.json`), JSON.stringify(summaries, null, 2));
