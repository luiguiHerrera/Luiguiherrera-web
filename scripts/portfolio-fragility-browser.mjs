import assert from "node:assert/strict";
import { publicFxJourney } from "./portfolio-fragility-browser-public-fx.mjs";
import { activateSource, financialHistoryJourneys, historyCanaries } from "./portfolio-fragility-browser-history.mjs";
import {
  auditPanel, brokerGates, classReconciliation, yenValuations, guidedSource, publicHistory, uniqueHistoryForms, exerciseGeneric, exerciseSimple, exerciseInterrupted, exerciseCatalog, exerciseOpening,
  fillFields, manualLayout, observePrivacy, persistence, verifyPrivacyProbes, privateAccount, privateStatement, privateSourceReference, privateIndexValue, records, statement,
} from "./portfolio-fragility-browser-integrity.mjs";
import { syntheticSourceReceipt } from "../lib/portfolio-fragility/fixtures/synthetic-source-receipt.ts";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const requireTool = createRequire(resolve(process.env.PFL_TOOLS ?? ".", "package.json"));
const playwright = requireTool("playwright");
const axe = requireTool("axe-core");
const origin = process.env.PFL_URL ?? "http://127.0.0.1:3171";
const output = process.env.PFL_REPORT_DIR ?? "pfl-browser-report";
const widths = process.env.PFL_TEST_WIDTH ? [Number(process.env.PFL_TEST_WIDTH)] : [1920, 1440, 768, 390, 375];
const paths = { es: "/fragilidad-de-portafolio", en: "/en/portfolio-fragility" };
const marker = "PFL_PRIVATE_021862";
const results = [];
await mkdir(output, { recursive: true });

async function click(page, name, scope = "[data-pfl-locale]") {
  await page.locator(scope).getByRole("button", { name }).click();
}
async function module(page, id, keyboard = false) {
  const control = page.locator(`[data-pfl-module="${id}"]`);
  if (keyboard) await control.press("Enter");
  else await control.click();
  await page.locator("#" + id).waitFor();
  assert.equal(await page.locator(`[data-pfl-module="${id}"]`).getAttribute("aria-current"), "location");
  assert.equal(await page.evaluate(() => document.activeElement.id), `${id}-title`);
}
async function confirmPortfolio(page, locale, text, mode = "percentages") {
  await page.locator('[data-pfl-entry-mode="weights"]').click();
  await page.locator("#pfl-weight-unit").selectOption(mode);
  await page.locator("#pfl-portfolio").fill(text);
  const preview = page.locator("[data-pfl-locale]").getByRole("button", { name: /Preview portfolio|Vista previa|Previsualizar|Revisar.*cartera|Revisar pesos/i });
  await preview.focus();
  await page.keyboard.press("Enter");
  await page.locator("#pfl-preview").waitFor();
  await click(page, /Analyze shown weights|Analizar.*pesos/i);
  await page.locator("#first-insight").waitFor();
  assert.equal(await page.locator("[data-pfl-locale]").getAttribute("data-pfl-locale"), locale);
}
function csv(kind) {
  const rows = ["date,asset,value,currency,return_basis,frequency,calendar,provenance"];
  const dates = [];
  for (let i = 0; dates.length < 101; i++) {
    const date = new Date(Date.UTC(2024, 0, 1 + i * (kind === "weekly" ? 7 : 1)));
    if (kind !== "weekly" && [0, 6].includes(date.getUTCDay())) continue;
    dates.push(date.toISOString().slice(0, 10));
  }
  for (const asset of [marker, "CASH"]) {
    dates.forEach((date, i) => rows.push([date, asset, asset === "CASH" ? "100" : 100 + i * 0.08 + (i % 2) * 2,
      "USD", "TOTAL_RETURN", kind === "weekly" ? "WEEKLY" : "DAILY", kind === "weekly" ? "" : "WEEKDAYS", marker].join(",")));
  }
  return rows.join("\n");
}
async function upload(page, name, contents) {
  await page.locator("#pfl-history").setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(contents) });
}
async function layout(page) {
  return page.evaluate(() => {
    const root = document.querySelector("[data-pfl-locale]");
    const outside = [...root.querySelectorAll("button,input,select,textarea,svg")].filter((element) => {
      if (element.closest("[data-pfl-table] [role=region], [data-pfl-intake] [role=region]")) return false;
      const r = element.getBoundingClientRect();
      return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1);
    }).map((node) => node.id || node.tagName);
    return { scroll: document.documentElement.scrollWidth, viewport: innerWidth, outside };
  });
}

async function exportCsv(page, table, name, synthetic = false) {
  const downloadEvent = page.waitForEvent("download");
  await table.getByRole("button", { name: /Download CSV|Descargar CSV/i }).click();
  const download = await downloadEvent;
  assert.equal(download.suggestedFilename(), `${name}${synthetic ? "-SYNTHETIC" : ""}.csv`);
  return readFile(await download.path(), "utf8");
}

async function testIntake(page, locale, width, captures, outputPrefix) {
  const reports = [];
  await page.locator('[data-pfl-entry-mode="broker"]').click();
  const scope = page.locator('[data-pfl-intake="broker"]');
  reports.push(await brokerGates(page, marker));
  reports.push(await classReconciliation(page, captures ? outputPrefix : null));
  await yenValuations(page, captures ? outputPrefix : null);
  reports.push(await exerciseGeneric(page, marker));
  const file = statement(marker);
  const synthetic = locale === "es";
  const fileName = synthetic ? "IBKR-audit-SYNTHETIC.csv" : "IBKR-audit.csv";
  await scope.locator('input[type="file"]').setInputFiles({ name: fileName,mimeType:"text/csv",buffer:Buffer.from(file) });
  await scope.getByText(fileName, {exact:false}).waitFor();
  const nav = scope.locator('[data-pfl-reconciliation]');
  assert.equal(await nav.getAttribute("data-status"), "RECONCILED");
  reports.push(await auditPanel(page,"broker-reconciled"));
  await click(page, /Review calculated composition|Revisar composición calculada/i, '[data-pfl-intake="broker"]');
  await page.locator("#pfl-preview").waitFor();
  assert.match(await page.locator("#pfl-preview").innerText(), /250/);
  if (captures) await page.locator('[data-pfl-intake="broker"]').screenshot({path:`${outputPrefix}-broker-intake.png`});
  await click(page, /Analyze shown weights|Analizar.*pesos/i);
  await page.locator("#history-import").waitFor();
  const account = page.locator('[data-pfl-table="pfl-account-performance"]');
  assert.match(await account.innerText(), /-1[.,]25/);
  const accountExport = records(await exportCsv(page,account,"pfl-account-performance",synthetic));
  assert.equal(accountExport[0].pfl_return_basis,"IBKR_TWR");
  assert.ok(Object.values(accountExport[0]).includes("-1.25"));
  assert.equal(accountExport[0].pfl_currency,"USD");
  reports.push(await exerciseCatalog(page));
  reports.push(await guidedSource(page,{marker,locale,capturePrefix:captures ? outputPrefix : null,exportCsv}));
  const source = page.locator('[data-pfl-source-receipt]');
  await source.locator('summary').click();
  const fixture = syntheticSourceReceipt();
  const sourceFile = data=>({name:'SYNTHETIC-source.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await source.locator('input').setInputFiles(sourceFile(fixture));
  const sourceTable = source.locator('[data-pfl-table="pfl-local-source"]');
  await sourceTable.waitFor();
  assert.match(await sourceTable.innerText(),/SPY/);
  assert.match(await source.locator('[data-pfl-receipt-trust]').innerText(),/SYNTHETIC|synthetic|sintético/i);
  assert.match(await exportCsv(page,sourceTable,"pfl-local-source",true), /YAHOO_ADJUSTED_RETURN_LEVEL/);
  // Same internally consistent numbers with a self-declared provider label do
  // not become authenticated market evidence by merely passing hash checks.
  const untrusted={...fixture,data_nature:"USER_LOCAL"};
  await source.locator('input').setInputFiles({name:"local-receipt.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(untrusted))});
  await source.locator('[data-pfl-receipt-trust="USER_DECLARED"]').waitFor();
  const localSourceExport = records(await exportCsv(page,sourceTable,"pfl-local-source"));
  assert.equal(localSourceExport[0].pfl_data_nature,"USER_LOCAL");
  assert.match(localSourceExport[0].pfl_limitations,/SOURCE_INSPECTION_ONLY/);
  fixture.assets[0].levels[0].value += 1;
  await source.locator('input').setInputFiles(sourceFile(fixture));
  await source.getByRole('alert').waitFor();
  assert.equal(await sourceTable.count(),0);
  await source.locator('summary').click();
  await module(page, "first-insight");
  const table = page.locator('[data-pfl-table="pfl-composition"]');
  assert.equal(await table.locator("tbody tr").first().locator("td").first().getAttribute("data-pfl-raw"), "80");
  const fileResult = await exportCsv(page, table, "pfl-composition", synthetic);
  assert.ok(records(fileResult).every(row=>row.pfl_module==="COMPOSITION" && row.pfl_data_nature===(synthetic?"SYNTHETIC":"USER_LOCAL")));
  assert.match(fileResult, /IBKR/);
  assert.match(fileResult, /2026-11-27/);
  assert.match(fileResult, /19283746/, "broker identifier absent from composition export");
  await module(page,"history-import");
  const compatible = csv("daily").replaceAll(",CASH,", ",CASH.USD,") + "\n" +
    [marker, "CASH.USD"].map(asset => ["2026-11-30",asset,"999999","USD","TOTAL_RETURN","DAILY","WEEKDAYS",marker].join(",")).join("\n");
  await page.locator("#pfl-history").setInputFiles({name:"local-audit.json",mimeType:"application/json",
    buffer: Buffer.from(JSON.stringify({format:"pfl-web-history-bundle/0.1",csv:compatible}))});
  // The guided series remains visible while the replacement file is read and hashed.
  await page.locator('#history-import').getByText(/^(Loaded file|Archivo cargado): local-audit\.json$/).waitFor();
  const assetLink=page.locator(`[data-pfl-history-map="${marker}"]`);
  const cashLink=page.locator('[data-pfl-history-map="CASH.USD"]');
  const applyLinks=page.locator("#pfl-accept-history-mapping");
  // Adding the advanced file retains the previous instrument source and nominal cash assumption.
  assert.equal(await assetLink.inputValue(),marker);
  assert.equal(await cashLink.inputValue(),"__NOMINAL__");
  await activateSource(page,marker,"local-audit.json");
  await assetLink.selectOption("");
  await cashLink.selectOption("");
  assert.equal(await applyLinks.isEnabled(),false);
  await assetLink.selectOption(marker);
  await cashLink.selectOption(marker);
  assert.equal(await applyLinks.isEnabled(),false,"one historical series ambiguously matched two assets");
  await cashLink.selectOption("CASH.USD");
  await applyLinks.click();
  const cutoff = page.locator("#pfl-analysis-date");
  assert.equal(await cutoff.inputValue(),"2026-11-27");
  assert.equal(await cutoff.getAttribute("max"),"2026-11-27");
  await cutoff.fill("2026-11-30");
  assert.equal(await cutoff.inputValue(),"2026-11-27","dated snapshot advanced with no new valuations");
  await cutoff.fill("2024-05-01");
  await module(page,"risk");
  const contributions = page.locator('[data-pfl-table="pfl-risk-contributions"]');
  await contributions.waitFor();
  const riskRows = records(await exportCsv(page,contributions,"pfl-risk-contributions",synthetic));
  assert.ok(riskRows.every(row=>row.pfl_analysis_date === "2024-05-01"));
  assert.ok(riskRows.every(row=>row.pfl_history_origin && row.pfl_series_evidence));
  const dates = riskRows[0].pfl_estimation.match(/\d{4}-\d{2}-\d{2}/g);
  assert.ok(dates?.length >= 2 && dates.every(date=>date <= "2024-05-01"),"future observations entered the sample: " + JSON.stringify(dates));
  await page.locator('[data-pfl-entry-mode="manual"]').click();
  const manual = page.locator('[data-pfl-intake="manual"]');
  reports.push(await exerciseSimple(page,manual,marker,width));
  await manual.locator('[data-pfl-manual-mode="complete"]').click();
  await manual.locator('[data-pfl-opening-mode="zero"]').click();
  const operationRows = manual.locator('[data-pfl-op-row]');
  await fillFields(operationRows.first(),{kind:"deposit",date:"2026-11-01",amount:"1000",currency:"USD",fee:"0"});
  await manual.locator('[data-pfl-add-operation]').click();
  await fillFields(operationRows.nth(1),{asset:marker,date:"2026-11-03",price:"100",quantity:"2",currency:"USD",fee:"2"});
  await manual.locator('[data-pfl-as-of]').fill("2026-11-27");
  await manual.locator('[data-pfl-reporting]').fill("USD");
  await manual.locator('[data-pfl-ledger-complete]').check();
  await manual.locator('[data-pfl-mark-row]').first().locator('[data-field=price]').fill("150");
  await manualLayout(manual,width);
  await manual.locator('[data-pfl-review]').click();
  await page.locator("#pfl-preview").waitFor();
  assert.match(await page.locator("#pfl-preview").innerText(), /1098/);
  await click(page, /Analyze shown weights|Analizar.*pesos/i);
  await page.locator("#history-import").waitFor();
  const computed = page.locator('[data-pfl-table="pfl-account-performance"]');
  assert.match(await computed.innerText(),/9[.,]80/);
  assert.match(await exportCsv(page,computed,"pfl-account-performance"), /COMPLETE_LEDGER/);
  if (captures) await computed.screenshot({path:`${outputPrefix}-account-performance.png`});
  if (captures) await manual.screenshot({path:`${outputPrefix}-manual-intake.png`});
  reports.push(await auditPanel(page,"manual-complete"));
  reports.push(await exerciseInterrupted(page, manual, exportCsv));
  page.once("dialog", dialog => dialog.accept());
  await click(page,/End session and erase data|Finalizar sesión y borrar datos/i);
  assert.equal(await page.locator('[data-pfl-intake]').count(),0);
  reports.push(await exerciseOpening(page,marker,exportCsv));
  page.once("dialog", dialog => dialog.accept());
  await click(page,/End session and erase data|Finalizar sesión y borrar datos/i);
  assert.equal(await page.locator('[data-pfl-intake]').count(),0);
  assert.equal(await page.locator('[data-pfl-account-performance]').count(),0);
  return reports;
}

async function run(page, engine, width, locale) {
  const captures = engine === "chromium" && [1440, 768, 390].includes(width);
  const runtime = [];
  const privacy = await observePrivacy(page,[marker,privateAccount,privateStatement,privateSourceReference,privateIndexValue,...historyCanaries],origin);
  page.on("pageerror", (error) => runtime.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource:")) runtime.push(message.text());
  });
  const response = await page.goto(origin + paths[locale], { waitUntil: "networkidle" });
  assert.equal(response?.status(), 200);
  const root = page.locator("[data-pfl-locale]");
  await root.waitFor();
  assert.equal(await page.locator("html").getAttribute("lang"), locale);
  assert.equal(await page.locator("#pfl-portfolio").count(),0);
  assert.equal(await page.locator('[data-pfl-entry-mode][aria-pressed="true"]').count(),0);
  if (width <= 640 && engine === "chromium") assert.match(await root.locator('header img').evaluate(img=>img.currentSrc),/lab-hero-mobile\.avif$/);
  const metadata = await page.title();
  const baselineStorage = await persistence(page.context(),page);
  const decimal = locale === "es" ? "," : ".";
  await confirmPortfolio(page, locale, `${marker} 0${decimal}6\nCASH 0${decimal}4`, "fractions");
  if (captures) await page.locator("#pfl-preview").screenshot({ path: `${output}/${locale}-${width}-normalization.png` });
  const composition = page.locator('[data-pfl-table="pfl-composition"]');
  assert.match(await composition.locator("tbody tr").first().innerText(), new RegExp(marker));
  const sort = composition.getByRole("button", { name: /Sort by Weight \(%\)|Ordenar por Peso \(%\)/i });
  await sort.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  assert.match(await composition.locator("tbody tr").first().innerText(), /CASH/);
  assert.equal(await sort.locator("..").getAttribute("aria-sort"), "ascending");
  const track = page.locator('#first-insight [data-pfl-chart="bars"] [data-pfl-value="0.6"]').first();
  await track.hover();
  assert.match(await track.getByRole("tooltip").innerText(), /60/);
  const localCsv = await exportCsv(page, composition, "pfl-composition");
  assert.ok(records(localCsv).every(row=>row.pfl_data_nature==="WEIGHTS_ONLY" && row.pfl_module==="COMPOSITION"));
  assert.match(localCsv, new RegExp(`"CASH",40,[^\\r\\n]+\\r?\\n"${marker}",60,`));

  await module(page, "history-import");
  await uniqueHistoryForms(page, 1);
  await upload(page, "previous.csv", csv("daily"));
  await page.locator("#history-import").getByText(/^(Loaded file|Archivo cargado): previous\.csv$/).waitFor();
  await page.locator("#observed-path").waitFor();
  assert.equal(await page.locator('[data-pfl-table="pfl-correlation"] td[data-unavailable]').count(), 3);
  await module(page, "risk");
  const contributionTable = page.locator('[data-pfl-table="pfl-risk-contributions"]');
  const cash = contributionTable.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "CASH", exact: true }) });
  assert.equal(Number((await cash.getByRole("cell").last().innerText()).replace(",", ".")), 0);
  const riskBars = await page.locator('#risk [data-pfl-chart="bars"] [data-pfl-value]').evaluateAll(
    elements => elements.map(node => Number(node.getAttribute("data-pfl-value"))));
  assert.equal(riskBars.filter(value => Math.abs(value - 1) < 1e-12).length, 1);

  await module(page, "what-if");
  const target = page.locator('#what-if input[type="range"]');
  assert.ok([40, 60].includes(Number(await target.inputValue())));
  await target.fill("100");
  assert.equal(await page.locator("#what-if").getByRole("heading", { name: /Pesos resultantes|Resulting weights/i }).count(), 0);
  await click(page, /Apply experiment|Aplicar experimento/i, "#what-if");
  await page.locator("#what-if").getByRole("heading", { name: /Pesos resultantes|Resulting weights/i }).waitFor();
  await target.fill("0");
  assert.match(await page.locator("#what-if").innerText(), /pending|pendientes/i);
  await click(page, /Reset experiment|Restablecer experimento/i, "#what-if");
  await module(page, "stress");
  await page.locator(`#stress input[data-shock="${marker}"]`).fill("-20");
  await click(page, /Apply these assumptions|Aplicar estos supuestos/i, "#stress");
  assert.match(await page.locator("#stress").innerText(), /Direct shock|Shock directo/i);
  const waterfall = page.locator('[data-pfl-chart="waterfall"] [data-pfl-value]');
  const capital = Number(await waterfall.last().getAttribute("data-pfl-value"));
  assert.ok(Math.abs(capital - 88) < 1e-12);
  const stressCapital = page.locator('[data-pfl-table="pfl-stress-capital"]');
  const cells = await stressCapital.locator("tbody td").allTextContents();
  assert.deepEqual(cells.map(text => Number(text.replace(",", "."))), [100, 88, -12]);
  const stressCsv = await exportCsv(page, stressCapital, "pfl-stress-capital");
  assert.match(stressCsv, /"HYPOTHETICAL"/);
  assert.match(stressCsv, /"pfl_stress"/);
  const [, start, end, delta] = stressCsv.split(/\r?\n/)[1].split(",");
  assert.equal(Number(start), 100);
  assert.equal(Number(end), capital);
  assert.ok(Math.abs(Number(delta) + 12) < 1e-12);
  await module(page, "premortem");
  const note = page.locator("#premortem textarea").first();
  await note.pressSequentially(`${marker}_NOTE`);
  assert.equal(await note.inputValue(), `${marker}_NOTE`);
  assert.ok(await note.evaluate((field) => document.activeElement === field));
  await module(page, "history-import");
  await upload(page, "invalid.csv", "date,asset,value,currency,return_basis\n2024-01-01,SPY,0x64,USD,TOTAL_RETURN");
  await page.locator("#history-import [role=alert]").waitFor();
  assert.match(await page.locator("#history-import").innerText(), /previous\.csv/);
  await upload(page, "weekly.csv", csv("weekly"));
  await page.locator("#history-import").getByText(/^(Loaded file|Archivo cargado): weekly\.csv$/).waitFor();
  // Importing an alternative retains every previously active daily series until explicit selection.
  for(const ticker of [marker,"CASH"]) await activateSource(page,ticker,"weekly.csv");
  await page.locator("#pfl-accept-history-mapping").press("Enter");
  assert.equal(await page.locator("[data-pfl-covered]").count(), 0);
  assert.equal(await page.locator("[data-pfl-observed-points]").count(), 2);
  await module(page, "risk");
  assert.match(await page.locator("#risk").innerText(), /daily weekday calendar|calendario diario común/i);
  assert.equal(await page.locator("#observed-path").count(), 1);
  await module(page, "replay");
  await page.locator("#replay select").selectOption("INFLATION_RATES_2022");
  await click(page, /Run historical replay|Ejecutar reproducción histórica/i, "#replay");
  assert.match(await page.locator("#replay").innerText(), /inception|lanzamiento/i);

  const destinations = Object.keys(paths);
  const next = destinations.find((key) => key !== locale);
  await root.locator("footer a").focus();
  await page.keyboard.press("Enter");
  await page.waitForURL((url) => url.pathname === paths[next]);
  await page.waitForFunction((lang) => document.documentElement.lang === lang, next);
  assert.notEqual(await page.title(), metadata);
  assert.match(await page.locator('link[rel="canonical"]').getAttribute("href"), new RegExp(paths[next] + "$"));
  assert.equal(await note.inputValue(), marker + "_NOTE");
  assert.match(await page.locator("#history-import").innerText(), /weekly\.csv/);
  await uniqueHistoryForms(page, 1);
  await page.goBack();
  await page.waitForURL(url => url.pathname === paths[locale]);
  await page.waitForFunction((lang) => document.documentElement.lang === lang, locale);
  // Browser history can restore the scroll position after the locale has rendered.
  // Activate by keyboard so this check also covers navigation after Back.
  await module(page, "premortem", true);
  assert.equal(await note.inputValue(), `${marker}_NOTE`);

  await click(page, /Try the synthetic example|Probar el ejemplo sintético|Cargar.*sintético/i);
  await page.locator("#first-insight").getByText(/generated demonstration data|datos.*demostración/i).first().waitFor();
  if (captures) {
    await page.locator("[data-pfl-locale] header").screenshot({ path: `${output}/${locale}-${width}-hero.png` });
    await page.locator("#first-insight").screenshot({ path: `${output}/${locale}-${width}-composition.png` });
  }
  assert.equal(await page.locator('[data-pfl-chart="pie"] li[data-pfl-value]').count(), 4);
  await module(page, "history-import");
  await uniqueHistoryForms(page, 0);
  const timeline = page.locator('[data-pfl-chart="coverage"]');
  const gold = timeline.locator('[data-pfl-coverage-asset="GLD"]');
  assert.deepEqual(await gold.locator("[data-pfl-covered]").evaluateAll(nodes => nodes.map(el => el.getAttribute("data-pfl-covered"))), [
    "2007-10-09/2009-03-09", "2020-02-19/2020-03-23", "2022-01-03/2022-12-30", "2025-01-02/2026-02-20",
  ]);
  assert.equal(await gold.locator("[data-pfl-uncovered]").count(), 3);
  assert.equal(await gold.locator("[data-pfl-sample]").count(), 1);
  assert.match(await page.locator("[data-pfl-sample-counts]").textContent(), /253 \/ 252 \/ 252 \/ 0/);
  if (captures) {
    const evidenceCsv = await exportCsv(page, page.locator('[data-pfl-table="pfl-data-evidence"]'), "pfl-data-evidence", true);
    await writeFile(`${output}/${locale}-${width}-coverage-SYNTHETIC.csv`, evidenceCsv);
    await timeline.screenshot({
      path: `${output}/${locale}-${width}-coverage.png`,
      style: "header:not([data-pfl-locale] header), [data-pfl-locale] > nav { visibility: hidden !important; }",
    });
    await page.locator("#history-import").screenshot({ path: `${output}/${locale}-${width}-evidence.png` });
    const observed = page.locator('[data-pfl-series="pfl-history-dates"]');
    await observed.locator("summary").click();
    await observed.getByRole("table").waitFor();
    await page.locator("#observed-path").screenshot({ path: `${output}/${locale}-${width}-history.png` });
    await observed.locator("summary").click();
  }
  await module(page, "risk");
  const divergent = page.locator('#risk [data-pfl-chart="bars"]').filter({has: page.locator('[data-pfl-value^="-"]')}).first();
  const geometry = await divergent.evaluate(figure => {
    const zeroTick = figure.querySelector('[data-pfl-tick="0"]').getBoundingClientRect().left;
    return [...figure.querySelectorAll('[data-pfl-value]')].map(track => {
      const origin = track.querySelector("[data-pfl-origin]").getBoundingClientRect().left;
      const bar = track.querySelector("[data-pfl-bar]").getBoundingClientRect();
      const value = Number(track.getAttribute("data-pfl-value"));
      return { origin, zeroTick, edge: value < 0 ? bar.right : bar.left, value };
    });
  });
  assert.ok(geometry.some(item => item.value < 0));
  for (const item of geometry) {
    assert.ok(Math.abs(item.origin - item.zeroTick) < 1.25, JSON.stringify(item));
    assert.ok(Math.abs(item.edge - item.origin) < 1.25, JSON.stringify(item));
  }
  const demoRisk = page.locator('[data-pfl-table="pfl-risk-contributions"]');
  const negativeCell = demoRisk.locator("tbody td:last-child[data-negative]").first();
  const rawRisk = await negativeCell.getAttribute("data-pfl-raw");
  assert.notEqual((await negativeCell.innerText()).replace(",", "."), rawRisk);
  const auditCsv = await exportCsv(page, demoRisk, "pfl-risk-contributions", true);
  assert.ok(auditCsv.includes(rawRisk));
  assert.match(auditCsv, /"SYNTHETIC","RISK"/);
  if (captures) {
    await writeFile(`${output}/${locale}-${width}-risk-SYNTHETIC.csv`, auditCsv);
    await divergent.screenshot({ path: `${output}/${locale}-${width}-diverging.png` });
    await page.locator("#risk").screenshot({ path: `${output}/${locale}-${width}-risk.png` });
  }
  await module(page, "stress");
  await page.locator('#stress input[type="range"]').nth(1).fill("0.35");
  await page.locator("#stress details").first().locator("summary").click();
  await page.locator("#stress details").first().locator("input").first().fill("0");
  await click(page, /Apply these assumptions|Aplicar estos supuestos/i, "#stress");
  assert.match(await page.locator("#stress").innerText(), /Diversification ratio|Ratio de diversificación/i);
  const stressed = page.locator('[data-pfl-table="pfl-stress-correlation"]');
  await stressed.waitFor();
  assert.ok(await stressed.locator("td[data-unavailable]").count() > 0);
  if (captures) {
    await writeFile(`${output}/${locale}-${width}-stress-SYNTHETIC.csv`, await exportCsv(page, stressed, "pfl-stress-correlation", true));
    await page.locator("#stress").screenshot({ path: `${output}/${locale}-${width}-stress.png` });
  }
  await module(page, "what-if");
  await target.fill("35");
  await click(page, /Apply experiment|Aplicar experimento/i, "#what-if");
  await page.locator('[data-pfl-table="pfl-experiment-comparison"]').waitFor();
  if (captures) await page.locator("#what-if").screenshot({ path: `${output}/${locale}-${width}-experiment.png` });
  await module(page, "replay");
  await page.locator("#replay select").selectOption("INFLATION_RATES_2022");
  await click(page, /Run historical replay|Ejecutar reproducción histórica/i, "#replay");
  const replay = page.locator('[data-pfl-series="pfl-replay-dates"]');
  await replay.waitFor();
  const readout = replay.locator("output");
  const terminal = await readout.getAttribute("data-pfl-date");
  await replay.getByRole("slider").fill("0");
  assert.notEqual(await readout.getAttribute("data-pfl-date"), terminal);
  const indexed = Number(await readout.getAttribute("data-pfl-wealth"));
  assert.ok(Math.abs(indexed - 100) < 1e-10);
  await replay.locator("summary").click();
  const displayed = Number((await replay.locator("tbody tr").first().getByRole("cell").first().innerText()).replace(",", "."));
  assert.equal(displayed, indexed);
  const replaySummary = page.locator('[data-pfl-table="pfl-episode"]');
  assert.equal(await replaySummary.locator("th[scope=col]").count(), 8);
  assert.match(await replaySummary.locator("tbody").innerText(), /2022-01-03.*2022-12-30/s);
  if (captures) {
    await writeFile(`${output}/${locale}-${width}-replay-SYNTHETIC.csv`, await exportCsv(page, replaySummary, "pfl-episode", true));
    await page.locator("#replay").screenshot({ path: `${output}/${locale}-${width}-replay.png` });
  }
  await page.evaluate(axe.source);
  const reports = [];
  for (const id of ["first-insight", "history-import", "risk", "stress", "what-if", "replay", "premortem"]) {
    await module(page, id);
    const measured = await layout(page);
    assert.ok(measured.scroll <= measured.viewport + 1 && measured.outside.length === 0, id + " " + JSON.stringify(measured));
    reports.push(await page.evaluate(async id => {
      const audit = await window.axe.run("[data-pfl-locale]", { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] });
      return { id, passed: audit.passes.length,
        violations: audit.violations.map(v => ({ id: v.id, impact: v.impact, targets: v.nodes.map(n => n.target) })) };
    }, id));
  }
  await module(page, "history-import");
  await click(page, /Clear history|Limpiar histórico/i, "#history-import");
  await confirmPortfolio(page, locale, `${marker} 6\nCASH 4`, "relative");
  assert.match(await page.locator("#history-import").innerText(), /weekly\.csv/);
  const measured = await layout(page);
  assert.ok(measured.scroll <= measured.viewport + 1 && measured.outside.length === 0, JSON.stringify(measured));

  if (engine === "chromium" && [1440, 390].includes(width)) await page.screenshot({ path: `${output}/${locale}-${width}.png`, fullPage: true });
  assert.deepEqual(await persistence(page.context(),page),baselineStorage);
  page.once("dialog", (dialog) => dialog.dismiss());
  await click(page, /End session and erase data|Finalizar sesión y borrar datos/i);
  assert.match(await page.locator("#pfl-portfolio").inputValue(), new RegExp(marker));
  page.once("dialog", (dialog) => dialog.accept());
  await click(page, /End session and erase data|Finalizar sesión y borrar datos/i);
  assert.equal(await page.locator("#pfl-portfolio").count(),0);
  await page.locator('[data-pfl-entry-mode="weights"]').click();
  assert.equal(await page.locator("#pfl-portfolio").inputValue(), "");
  await page.locator("#first-insight").waitFor({ state: "detached" });
  reports.push(...await testIntake(page,locale,width,captures,`${output}/${locale}-${width}`));
  await confirmPortfolio(page, locale, 'GLD 57\nTLT 43');
  const published = await publicHistory(page, {origin, capturePrefix:captures ? `${output}/${locale}-${width}` : null, exportCsv});
  reports.push(published.audit);
  page.once('dialog', dialog => dialog.accept());
  await click(page, /End session and erase data|Finalizar sesión y borrar datos/i);
  assert.equal(await page.locator('[data-pfl-public-vintage]').count(), 0);
  reports.push(...await financialHistoryJourneys(page,{locale,exportCsv,capturePrefix:captures ? `${output}/${locale}-${width}` : null}));
  if(width===390) reports.push(await publicFxJourney(page,{exportCsv,capturePrefix:captures ? `${output}/${locale}-${width}` : null}));
  assert.deepEqual(await persistence(page.context(),page),baselineStorage, "portfolio state persisted during financial input");
  assert.deepEqual(privacy, []);
  assert.deepEqual(runtime, []);
  assert.deepEqual(reports.flatMap(report => report.violations.map(violation => ({...violation, module: report.id}))), []);
  return { engine, width, locale, publicPack:published.receipt, axe: reports, consoleErrors: runtime.length, privacyRequests: privacy.length };
}

const engines = process.env.PFL_BROWSER ? [process.env.PFL_BROWSER] : ["chromium", "firefox", "webkit"];
for (const engine of engines) {
  const browser = await playwright[engine].launch();
  try {
    const canaries = await verifyPrivacyProbes(browser, origin);
    await writeFile(`${output}/privacy-probes-${engine}.json`, JSON.stringify({engine, detectedDeliberateWrites:canaries}, null, 2));
    for (const width of widths) for (const locale of Object.keys(paths)) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      page.setDefaultTimeout(12_000);
      try {
        const result = await run(page, engine, width, locale);
        results.push({ ...result, status: "passed" });
      } catch (error) {
        results.push({ engine, width, locale, status: "failed", error: error instanceof Error ? error.stack ?? error.message : String(error) });
        console.error(`PFL ${engine} ${locale} ${width}: ${String(error)}`);
        if (results.filter((row) => row.status === "failed").length <= 2) {
          await page.screenshot({ path: `${output}/failure-${engine}-${locale}-${width}.png`, fullPage: true }).catch(() => {});
        }
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}
await writeFile(`${output}/${engines.join("-")}.json`, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results));
assert.ok(results.length > 0 && results.every((result) => result.status === "passed"), "PFL browser matrix failed");
