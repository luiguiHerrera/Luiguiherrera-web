import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { statement } from './portfolio-fragility-browser-integrity.mjs';

// The workflow starts the audited production SHA in isolation, using only synthetic account fixtures.
const pinned = '37c82588e5b9858005136c0564623a23bf21f197';
assert.equal(process.env.PFL_HISTORY_BEFORE_SHA, pinned);
const origin = process.env.PFL_HISTORY_BEFORE_URL || 'http://127.0.0.1:3173';
const out = resolve(process.env.PFL_REPORT_DIR, 'before-37c8258');
await mkdir(out, { recursive: true });
const browser = await createRequire(resolve(process.env.PFL_TOOLS, 'package.json'))('playwright').chromium.launch();
const results = [];
try {
  for (const [locale, path] of [['es','/fragilidad-de-portafolio'],['en','/en/portfolio-fragility']]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(12_000);
    try {
      assert.equal((await page.goto(origin + path)).status(), 200);
      await page.locator('[data-pfl-entry-mode="broker"]').click();
      const broker = page.locator('[data-pfl-intake="broker"]');
      const fixture = statement('SPY', ['Base Currency Exchange Rate,Header,Currency,Rate', 'Base Currency Exchange Rate,Data,USD,0.9'], '230', '180')
        .replace('Base Currency,USD','Base Currency,EUR').replace('Ending Cash,USD','Ending Cash,EUR').replace(',NYSE', ',ARCA');
      await broker.locator('input[type="file"]').setInputFiles({name:'SYNTHETIC-EUR.csv', mimeType:'text/csv', buffer:Buffer.from(fixture)});
      await broker.locator('[data-pfl-reconciliation][data-status="RECONCILED"]').waitFor();
      await broker.locator('[data-pfl-review]').click();
      await page.locator('#pfl-preview').waitFor();
      const analyze = page.getByRole('button', {name:/Analyze shown weights|Analizar.*pesos/i});
      await analyze.click();
      const form = page.locator('[data-pfl-guided-history]');
      await form.locator(':scope > summary').click();
      const levels = ['Date,Total Return Index'];
      for (let d=0; levels.length<102; d++) {
        const day = new Date(Date.UTC(2026,0,2+d));
        if (![0,6].includes(day.getUTCDay())) levels.push(`${day.toISOString().slice(0,10)},${100+d+(d%3)}`);
      }
      for (const [selector, value] of [['paste',levels.join('\n')],['source','QA reference'],['reference','QA recomputed EUR levels'],['provider-id','SPY-TR-QA'],['currency','EUR']]) {
        await form.locator('#pfl-series-'+selector).fill(value);
      }
      await form.locator('#pfl-series-calendar').selectOption('WEEKDAYS');
      await form.locator('#pfl-series-confirm').check();
      await form.locator('#pfl-series-apply').press('Enter');
      await form.locator('[data-pfl-guided-status="currency"]').waitFor();
      await form.screenshot({path:`${out}/${locale}-converted-rejected.png`});
      await form.locator('#pfl-series-currency').fill('USD');
      await form.locator('#pfl-series-apply').press('Enter');
      await form.locator('[data-pfl-guided-status="saved"]').waitFor();
      await page.locator('[data-pfl-history-map="CASH.EUR"]').selectOption('__NOMINAL__');
      await page.locator('#pfl-accept-history-mapping').click();
      await page.locator('[data-pfl-module="risk"]').click();
      const risk = page.locator('#risk');
      await risk.waitFor();
      assert.equal(await page.locator('[data-pfl-table="pfl-risk-contributions"]').count(),0);
      const riskMessage = await risk.innerText();
      await risk.screenshot({path:`${out}/${locale}-native-unavailable.png`});

      await page.reload();
      await page.locator('[data-pfl-entry-mode="weights"]').click();
      await page.locator('#pfl-weight-unit').selectOption('percentages');
      await page.locator('#pfl-portfolio').fill('SPY 50\nGLD 30\nAAPL 20');
      await page.getByRole('button',{name:/Preview portfolio|Vista previa|Previsualizar|Revisar.*cartera|Revisar pesos/i}).click();
      await page.locator('#pfl-preview').waitFor();
      await analyze.click();
      await page.locator('[data-pfl-module="history-import"]').click();
      await page.locator('#pfl-analysis-date').fill('2026-12-01');
      assert.equal(await form.count(),1);
      await page.locator('[data-pfl-public-history-load]').click();
      await page.locator('[data-pfl-public-vintage="eligible"]').waitFor();
      assert.equal(await form.count(),0);
      for (const ticker of ['GLD','SPY']) await page.locator(`[data-pfl-history-map="${ticker}"]`).selectOption(ticker);
      await page.locator('#pfl-accept-history-mapping').click();
      await page.locator('#history-import').screenshot({path:`${out}/${locale}-public-excludes-private.png`});
      results.push({locale,fixtureSHA256:createHash('sha256').update(fixture).digest('hex'),reconciliation:'RECONCILED',
        guidedEUR:'currency',guidedUSD:'saved',fullRisk:false,riskMessage,privateImporterBeforePack:1,privateImporterAfterPack:0});
    } catch (error) {
      await page.screenshot({path:`${out}/${locale}-failure.png`,fullPage:true}).catch(()=>{});
      throw error;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
assert.equal(results.length,2);
await writeFile(`${out}/proof.json`,JSON.stringify({baseline:pinned,runnerRevision:process.env.GITHUB_SHA,runs:results},null,2));
