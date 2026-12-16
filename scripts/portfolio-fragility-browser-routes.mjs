import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

// A rendered-route smoke check. Statistical Levels and the other tools retain
// their own quantitative protocols. No account data or portfolio files are used.
const tools = createRequire(resolve(process.env.PFL_TOOLS, 'package.json'));
const routes = [
  ['/dashboard','es','Dashboard de régimen de mercado'], ['/en/dashboard','en','Market Regime Dashboard'],
  ['/analisiscuantitativo','es','¿Dónde está este activo frente a su propia historia?'],
  ['/en/quantitative-analysis','en','Where is this asset relative to its own history?'],
  ['/deudas','es','Gestión de deudas'], ['/en/debt','en','Debt management'],
  ['/protege-tu-dinero','es','Protege tu dinero'], ['/en/protect-your-money','en','Protect your money'],
  ['/simuladordedecisiones','es','Simulador de decisiones financieras'], ['/en/financial-decision-simulator','en','Financial decision simulator'],
  ['/diagnostico','es','Antes de mirar el mercado, conviene mirar al inversionista.'], ['/en/diagnostic','en','Before reading the market, read the investor.'],
];
const browser = await tools('playwright').chromium.launch();
const report = [];
async function probe(port, path, locale, heading) {
  const page = await browser.newPage();
  try {
    const origin = `http://127.0.0.1:${port}`;
    const response = await page.goto(origin+path, {waitUntil:'domcontentloaded',timeout:90_000});
    const url = new URL(response.url());
    const data = {status:response.status(), path:url.pathname, language:await page.locator('html').getAttribute('lang')};
    assert.equal(url.origin, origin);
    assert.equal(data.status, 200);
    assert.equal(data.path, path);
    assert.equal(data.language, locale);
    const h1 = page.getByRole('heading', {level:1, name:heading, exact:true}).first();
    await h1.waitFor();
    data.heading = (await h1.innerText()).trim();
    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
    data.canonicalPath = new URL(canonical, origin).pathname;
    assert.equal(data.canonicalPath, path);
    return data;
  } finally { await page.close(); }
}
try {
  for (const [path,locale,heading] of routes) {
    const row = {path, locale};
    report.push(row);
    try {
      [row.current,row.previous] = await Promise.all([probe(3171,path,locale,heading),probe(3172,path,locale,heading)]);
      assert.deepEqual(row.current,row.previous);
      row.status='passed';
    } catch (error) { row.status='failed';row.error=String(error); }
  }
} finally { await browser.close(); }
const results = {candidate:process.env.GITHUB_SHA,previous:process.env.PFL_BEFORE_SHA,results:report};
await writeFile(resolve(process.env.PFL_REPORT_DIR, 'protected-route-smoke.json'), JSON.stringify(results,null,2));
assert.ok(report.length===12 && report.every(row => row.status==='passed'), JSON.stringify(report.filter(row => row.status==='failed')));
