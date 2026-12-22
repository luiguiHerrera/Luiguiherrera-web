import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { firstDecember2026Report, decemberEnglishEdition } from "./first-december-2026.ts";
import { activeMarketReport, getAdjacentReports } from "./market-reports.ts";
import { englishReportPath } from "./english-report-paths.ts";

const figures = JSON.parse(readFileSync("public/reports/primer-informe-diciembre-2026-chart-data.json", "utf8"));

test("the December edition has a market cutoff, a separate edition date and a matching English route", () => {
  assert.equal(firstDecember2026Report.editionAt, "2026-12-07");
  assert.equal(firstDecember2026Report.automaticDataCutoffAt, "2026-12-04");
  assert.equal(englishReportPath("/informes/" + firstDecember2026Report.id), decemberEnglishEdition.href);
  assert.equal(getAdjacentReports(firstDecember2026Report.id).previousReport?.id, "segundo-informe-noviembre-2026");
  if (firstDecember2026Report.publishedAt === null) {
    assert.equal(firstDecember2026Report.status, "borrador");
    assert.equal(activeMarketReport.id, "segundo-informe-noviembre-2026");
  }
});

for (const language of ["es", "en"] as const) {
  test(language + ": charts, historical levels, source links and watchlist survived editing", () => {
    const html = readFileSync("lib/reports/editions/december-2026/" + language + ".html", "utf8");
    assert.doesNotMatch(html, /<script\b|\son\w+=|contenteditable|localStorage|revision-baseline|data-revision-id|127\.0\.0\.1|file:\/\//i);
    assert.equal((html.match(/<figure\b/g) ?? []).length, 18);
    assert.equal((html.match(/<table\b/g) ?? []).length, 19);
    assert.equal((html.match(/data-weekly-levels=/g) ?? []).length, 6);
    for (const asset of Object.keys(figures.weekly_levels.assets)) {
      assert.ok(html.includes('id="' + asset.toLowerCase() + '"'));
    }
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length);
    for (const anchor of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(anchor[1]), anchor[1]);
    const stocks = figures.stockpicking_seguimiento;
    assert.equal(stocks.universo, 29);
    const rows = [...html.matchAll(/<li[^>]*class="sp-row [^"]+"[^>]*>(.*?)<\/li>/gs)];
    assert.equal(rows.length, 11);
    stocks.seleccion_grafico.forEach((entry: { ticker: string; variacion_semanal_pct: number }, i: number) => {
      const row = rows[i][1];
      assert.ok(row.includes(">" + entry.ticker + "<"));
      const value = Number(row.match(/<strong>([^<]+)<\/strong>/)?.[1].replace(/[%\s]/g, "").replace("−", "-").replace(",", "."));
      assert.equal(value, entry.variacion_semanal_pct);
    });
  });
}

test("the legacy exporter cannot overwrite either frozen December PDF", async () => {
  const { buildAllReportExportModels } = await import("./report-export-model.ts");
  const { secondDecember2026Report } = await import("./second-december-2026.ts");
  const generated = new Set(buildAllReportExportModels().map(report => report.id));
  for (const edition of [firstDecember2026Report, secondDecember2026Report]) {
    assert.equal(generated.has(edition.id), false);
    assert.ok(edition.pdfHref);
    assert.ok(readFileSync("public" + edition.pdfHref).subarray(0, 5).equals(Buffer.from("%PDF-")));
  }
});
