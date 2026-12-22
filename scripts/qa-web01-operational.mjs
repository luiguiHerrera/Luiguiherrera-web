// Exercise the website build against the checked-out, immutable bundled snapshot.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const [origin, output, engine = 'chromium'] = process.argv.slice(2);
assert.ok(origin && output, 'Usage: node scripts/qa-web01-operational.mjs http://127.0.0.1:PORT evidence [engine]');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname), 'Use the local audited build');
assert.ok(['chromium', 'firefox', 'webkit'].includes(engine));
const requireTool = createRequire(new URL('./statistical-levels-release/qa-dependencies/package.json', import.meta.url));
const readBytes = name => readFile(new URL('../lib/statistical-levels/web-fallback/generated/' + name + '.json', import.meta.url));
const manifestBytes = await readBytes('manifest');
const manifest = JSON.parse(manifestBytes);
const spy = JSON.parse(await readBytes('assets/SPY'));
const btc = JSON.parse(await readBytes('assets/BTCUSD'));
const seasonality = JSON.parse(await readBytes('seasonality/BTCUSD'));
const routes = {es: '/analisiscuantitativo', en: '/en/quantitative-analysis'};
const formatPrice = (n, digits) => n.toLocaleString('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits});
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
await mkdir(output, {recursive: true});
const browser = await requireTool('playwright')[engine].launch();
const samples = [];

async function openDetails(page, selector) {
  const details = page.locator(selector);
  if (await details.getAttribute('open') === null) await details.locator(':scope > summary').press('Enter');
  await page.locator(selector + '[open]').waitFor();
}

async function checkDates(page, asset, frequency) {
  const group = page.locator(`.sl-data-dates[data-sl-ticker="${asset.ticker}"]`);
  await group.waitFor();
  await page.waitForFunction(({ticker, date}) => document.querySelector(`[data-sl-ticker="${ticker}"] [data-sl-statistical-close]`)?.getAttribute('datetime') === date,
    {ticker:asset.ticker, date:asset.frequencies[frequency].lastDate});
  const state = await group.getAttribute('data-sl-freshness');
  const observed = await group.locator('[data-sl-observed-session]').getAttribute('datetime');
  const expected = await group.locator('[data-sl-expected-session]').getAttribute('datetime');
  assert.equal(observed, asset.dataAuthority.lastCompletedObservation.daily);
  assert.equal(await page.locator('.sl-overview-metrics time').getAttribute('datetime'), asset.currentMark.date);
  assert.equal(await group.locator('[data-sl-operational-notice]').count(), state === 'current' ? 0 : 1);
  if (expected && observed < expected) assert.equal(state, 'delayed');
  return {ticker: asset.ticker, state, observed, expected, statisticalClose: asset.frequencies[frequency].lastDate, mark: asset.currentMark.date};
}

async function selectAsset(page, shortName) {
  await openDetails(page, '#sl-asset-picker');
  await page.locator('#sl-asset-picker').getByRole('button', {name: shortName, exact:true}).press('Enter');
}

async function exercise(locale, width) {
  const context = await browser.newContext({viewport:{width, height:width < 700 ? 844 : 960}});
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  let stage = 'server-rendered dates';
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    const response = await page.goto(new URL(routes[locale] + '?asset=SPY&frequency=weekly&window=5Y', origin).href);
    assert.equal(response.status(), 200);
    assert.equal(await page.locator('html').getAttribute('lang'), locale);
    const initial = await checkDates(page, spy, 'weekly');
    stage = 'instrument selection';
    const [runtimeResponse] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/api/statistical-levels/asset?') && r.status() === 200),
      selectAsset(page, 'BTC/USDT'),
    ]);
    const transfer = await runtimeResponse.json();
    assert.equal(transfer.ticker, 'BTCUSD');
    assert.ok(transfer.snapshot && transfer.asset.ticker === 'BTCUSD');
    assert.equal(transfer.asset.dataAuthority.rawSha256, btc.dataAuthority.rawSha256);
    const weekly = await checkDates(page, btc, 'weekly');
    stage = 'frequency and window';
    await page.locator('#sl-frequency select').selectOption('daily');
    await page.locator('[data-window="3Y"]').press('Enter');
    const daily = await checkDates(page, btc, 'daily');
    assert.equal(await page.locator('[data-window="3Y"]').getAttribute('aria-pressed'), 'true');
    assert.deepEqual([weekly.observed, weekly.state], [daily.observed, daily.state]);
    await openDetails(page, '.sl-date-evidence');
    await page.locator('.sl-data-dates').screenshot({path:path.join(output, `${engine}-${locale}-${width}-dates.png`)});

    stage = 'statistical level';
    await openDetails(page, '#sl-levels-disclosure');
    const level = page.locator('#sl-levels p').filter({hasText:/^WSHE$/}).first();
    // The marker's next paragraph is its displayed price, regardless of sorting or locale.
    const price = await level.evaluate(el => el.nextElementSibling?.textContent);
    assert.equal(price, formatPrice(btc.keyStatisticalLevels.weekly.levels.WSHE, 0));

    stage = 'period table';
    await openDetails(page, '#sl-periods-disclosure');
    await page.locator('#sl-periods .sl-explorer-groups').getByRole('button', {name:locale === 'es' ? 'Todos' : 'All', exact:true}).press('Enter');
    const table = page.locator('#sl-periods table');
    const first = table.locator('tbody tr').first();
    assert.equal(await first.locator('time').getAttribute('datetime'), btc.frequencies.daily.recentPeriods[0].periodEnd);
    assert.equal(await first.locator('td').nth(3).innerText(), formatPrice(btc.frequencies.daily.recentPeriods[0].close, 2));
    await table.getByRole('button', {name:locale === 'es' ? 'Ordenar por Cierre' : 'Sort by Close', exact:true}).press('Enter');
    assert.equal(await table.locator('thead th').nth(4).getAttribute('aria-sort'), 'ascending');
    const displayed = await table.locator('tbody tr td:nth-of-type(4)').allTextContents();
    const prices = displayed.map(n => Number(n.replaceAll(',', '')));
    assert.ok(prices.length > 1 && prices.every((n,i) => Number.isFinite(n) && (!i || prices[i-1] <= n)));

    stage = 'drawdown inspection';
    await openDetails(page, '#sl-drawdown-history');
    const chart = page.locator('#sl-drawdown-history [role=slider]');
    await chart.press('End');
    const selected = await chart.getAttribute('data-selected-date');
    assert.equal(selected, btc.frequencies.daily.lastDate);
    assert.ok(await chart.locator('[role=tooltip]').isVisible());
    assert.match(await chart.locator('svg path[stroke]').last().getAttribute('d'), /^M/);
    await chart.press('ArrowLeft');
    assert.ok(await chart.getAttribute('data-selected-date') < selected);
    await chart.press('Escape');
    assert.equal(await chart.locator('[role=tooltip]').count(), 0);

    stage = 'seasonality';
    await openDetails(page, '#sl-seasonality-disclosure');
    const month = Number(btc.lastDate.slice(5,7));
    const firstWeek = seasonality.windows['3Y'].weekly.general.find(c => c.month === month && c.weekOfMonth === 1);
    assert.ok(firstWeek.sampleSize > 0);
    assert.match(await page.locator('.sl-weeks [data-week="1"] small').innerText(), new RegExp(`^N ${firstWeek.sampleSize}\\b`));
    const weekReturn = await page.locator('.sl-weeks [data-week="1"] .sl-week-value').innerText();
    assert.ok(Math.abs(Number(weekReturn.replace('%','')) - firstWeek.averageReturn * 100) <= 0.005001);
    stage = 'correlation matrix';
    await openDetails(page, '#sl-assets');
    const cell = page.locator('[data-correlation-pair="SPY/BTCUSD"]');
    const matrix = manifest.correlation.daily['3Y'];
    assert.equal(await cell.getAttribute('data-effective-through'), matrix.effectiveThroughDate.SPY.BTCUSD);
    assert.equal(await cell.locator('small').first().innerText(), 'N '+matrix.matchedObservations.SPY.BTCUSD);
    assert.equal(await cell.evaluate(el => el.firstChild.textContent), matrix.values.SPY.BTCUSD.toFixed(2));

    // A runtime error must keep every label and figure bound to the committed selection.
    stage = 'failed selection recovery';
    await page.route('**/api/statistical-levels/asset?*', route => route.fulfill({status:503, body:'test-only temporary unavailability'}));
    await selectAsset(page, 'GLD');
    await page.locator('.sl-page [role=alert]').waitFor();
    assert.deepEqual(await checkDates(page, btc, 'daily'), daily);
    assert.equal(new URL(page.url()).searchParams.get('asset'), 'BTCUSD');
    await page.unroute('**/api/statistical-levels/asset?*');
    await selectAsset(page, 'GLD');
    await page.locator('.sl-data-dates[data-sl-ticker="GLD"]').waitFor();
    await selectAsset(page, 'BTC/USDT');
    await checkDates(page, btc, 'daily');

    if (width === 1440) {
      stage = 'language switch';
      const other = locale === 'es' ? 'en' : 'es';
      await page.getByRole('link', {name: other.toUpperCase(), exact:true}).first().click();
      await page.waitForURL(u => u.pathname === routes[other] && u.searchParams.get('asset') === 'BTCUSD');
      assert.deepEqual(await checkDates(page, btc, 'daily'), daily);
      await page.waitForFunction(lang => document.documentElement.lang === lang, other);
    }
    assert.deepEqual(errors, []);
    return {locale, width, initial, weekly, daily, levelWSHE:price, weeklySeasonalityN:firstWeek.sampleSize, correlationN:matrix.matchedObservations.SPY.BTCUSD, runtimeSha256:transfer.snapshot, runtimeErrorRecovered:true, runtimeErrors:errors};
  } catch (error) {
    const stem = `${engine}-${locale}-${width}-failure`;
    await writeFile(path.join(output, stem + '.json'), JSON.stringify({stage, url:page.url(), error:String(error), pageErrors:errors}, null, 2));
    await page.screenshot({path:path.join(output, stem+'.png'), timeout:3000}).catch(() => {});
    throw new Error(`${stem}: ${stage}`, {cause:error});
  } finally { await context.close(); }
}
try {
  for (const width of [1440,768,390]) {
    const spanish = await exercise('es',width);
    const english = await exercise('en',width);
    assert.deepEqual(spanish.daily, english.daily);
    samples.push(spanish,english);
  }
  const receipt = {engine, candidate: process.env.GITHUB_SHA ?? null, manifestFileSha256:sha256(manifestBytes), samples};
  await writeFile(path.join(output, `samples-${engine}.json`), JSON.stringify(receipt, null, 2)+'\n');
  console.log(JSON.stringify(receipt));
} finally { await browser.close(); }
