import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { auditPanel, privateAccount, privateSourceReference, records, statement } from './portfolio-fragility-browser-integrity.mjs';

// Synthetic IBKR statements and source declarations exercise the private browser workflow.
// Generated AAPL levels here are a fixture, never evidence of AAPL coverage or market performance.
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const file = (name, contents) => ({name, mimeType:'text/csv', buffer:Buffer.from(contents)});
// Distinct values instrument the full private history filename and FX rows, even in a lone GET query.
export const historyCanaries = ['private-history-6d3caf', '0.871234567893', String(1/0.871234567893)];
const riskTable = '[data-pfl-table="pfl-risk-contributions"]';
const moduleControl = (page, id) => page.locator(`[data-pfl-module="${id}"]`).press('Enter');
function closeTo(value, expected, label) {
  assert.ok(Number.isFinite(value) && Math.abs(value-expected)<1e-8, `${label}: ${value} versus ${expected}`);
}
function volatility(levels) {
  const sample = levels.slice(-253);
  const returns = sample.slice(1).map((value,i)=>value/sample[i]-1);
  const mean = returns.reduce((a,b)=>a+b)/returns.length;
  return 100 * Math.sqrt(252*returns.reduce((sum,r)=>sum+(r-mean)**2,0)/(returns.length-1));
}
export async function snapshot(page, text, name) {
  await page.locator('[data-pfl-entry-mode="broker"]').click();
  const intake = page.locator('[data-pfl-intake="broker"]');
  await intake.locator('input[type="file"]').setInputFiles(file(name,text));
  await intake.locator('[data-pfl-reconciliation][data-status="RECONCILED"]').waitFor();
  await intake.locator('[data-pfl-review]').press('Enter');
  await page.locator('#pfl-preview').waitFor();
  await page.getByRole('button',{name:/Analyze shown weights|Analizar.*pesos/i}).press('Enter');
  await page.locator('#history-import').waitFor();
}
export async function end(page) {
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:/End session and erase data|Finalizar sesión y borrar datos/i}).click();
  assert.equal(await page.locator('[data-pfl-intake], [data-pfl-registry-row], [data-pfl-guided-history]').count(),0);
}
async function guided(page, ticker, assetLevels, source, acquired, closures) {
  const panel=page.locator('[data-pfl-guided-history]');
  if (await panel.getAttribute('open') === null) await panel.locator(':scope > summary').press('Enter');
  await panel.locator('#pfl-series-position').selectOption(ticker);
  await panel.locator('#pfl-series-source').fill(source);
  await panel.locator('#pfl-series-reference').fill(privateSourceReference);
  await panel.locator('#pfl-series-provider-id').fill(ticker + '-QA-' + source);
  await panel.locator('#pfl-series-calendar').selectOption('WEEKDAYS');
  if (closures) await panel.locator('#pfl-series-closures').fill(closures.join(','));
  await panel.locator('#pfl-series-confirm').check();
  const contents = ['Date,Total Return Index',...assetLevels.map(([d,v])=>d+','+v)].join('\n');
  await panel.locator('#pfl-series-file').setInputFiles(file(historyCanaries[0]+'.csv', contents));
  if (acquired) {
    const date=panel.locator('#pfl-series-acquired');
    if (!await date.isVisible()) await date.locator('xpath=ancestor::details[1]/summary').press('Enter');
    await date.fill(acquired);
  }
  return {panel,apply:panel.locator('#pfl-series-apply'),hash:sha(contents)};
}
export async function activateSource(page, ticker, label) {
  const library=page.locator('[data-pfl-source-library]');
  if(await library.getAttribute('open')===null) await library.locator(':scope > summary').press('Enter');
  const control=page.locator(`[data-pfl-source-select="${ticker}"]`);
  const option=control.locator('option').filter({hasText:label});
  assert.equal(await option.count(),1,`${ticker} source ${label}`);
  const value=await option.getAttribute('value');
  await control.selectOption(value);
  return value;
}
export async function applyMap(page, pairs) {
  for(const [ticker,series] of pairs) await page.locator(`[data-pfl-history-map="${ticker}"]`).selectOption(series);
  const apply=page.locator('#pfl-accept-history-mapping');
  if(await apply.isEnabled()) await apply.press('Enter');
}
export async function covered(page, expected) {
  const el=page.locator('[data-pfl-covered-capital]');
  await el.waitFor();
  closeTo(Number(await el.getAttribute('data-pfl-covered-capital')),expected,'covered capital');
  closeTo(Number(await page.locator('[data-pfl-pending-capital]').getAttribute('data-pfl-pending-capital')),1-expected,'pending capital');
}
export async function financialHistoryJourneys(page,{locale,exportCsv,capturePrefix}) {
  const audits=[];
  const original=statement('SPY', ['Base Currency Exchange Rate,Header,Currency,Rate', 'Base Currency Exchange Rate,Data,USD,0.9'], '230', '180')
    .replace('Base Currency,USD','Base Currency,EUR').replace('Ending Cash,USD','Ending Cash,EUR').replace(',NYSE', ',ARCA');
  await snapshot(page,original,'SYNTHETIC-EUR.csv');
  const days=[];
  for(let i=0;days.length<102;i++) {
    const dt=new Date(Date.UTC(2026,0,2+i));
    if(![0,6].includes(dt.getUTCDay())) days.push(dt.toISOString().slice(0,10));
  }
  const native=days.map((d,i)=>[d, 100+i/7+(i%3)*0.4]);
  const fx=days.map((d,i)=>i===0?Number(historyCanaries[1]):0.87+(i%6)/1000);
  const sample=await guided(page,'SPY',native,'Local-FX-QA',null);
  await sample.panel.locator('#pfl-series-fx-mode').selectOption('rates');
  await sample.panel.locator('#pfl-series-acquired').fill('2026-11-25');
  await sample.panel.locator('#pfl-series-fx-acquired').fill('2026-11-26');
  await sample.panel.locator('#pfl-series-fx-source').fill('FX-QA-' + privateSourceReference);
  await sample.panel.locator('#pfl-series-fx-reference').fill('Synchronous close for synthetic browser acceptance');
  await sample.panel.locator('#pfl-series-fx-confirm').check();
  await sample.panel.locator('#pfl-series-synthetic').check();
  const direct=locale==='es';
  const fxTable=[`Date,Valuation UTC,FX UTC,${direct?'EUR_per_USD':'USD_per_EUR'}`, ...days.map((d,i)=>[d,d+'T21:00:00Z',d+'T21:00:00Z',direct?fx[i]:1/fx[i]].join(','))].join('\n');
  await sample.panel.locator('#pfl-series-fx-paste').fill(fxTable.split('\n').slice(0,-1).join('\n'));
  await sample.apply.press('Enter');
  await sample.panel.locator('[data-pfl-guided-status="fx_grid"]').waitFor();
  await sample.panel.locator('#pfl-series-fx-paste').fill(fxTable);
  await sample.apply.press('Enter');
  await sample.panel.locator('[data-pfl-guided-status="saved"]').waitFor();
  await applyMap(page,[['SPY','SPY'],['CASH.EUR','__NOMINAL__']]);
  await covered(page,1);
  await moduleControl(page,'risk');
  const risk=page.locator(riskTable);
  const translatedCsv=await exportCsv(page,risk,'pfl-risk-contributions',true);
  const translated=records(translatedCsv).find(row=>Object.values(row)[0]==='SPY');
  assert.equal(translated.pfl_currency,'EUR');
  closeTo(Number(Object.values(translated)[2]),volatility(native.map(([,v],i)=>v*fx[i])),'translated EUR annual volatility');
  assert.match(translated.pfl_series_evidence,new RegExp(sha(fxTable)));
  assert.match(translated.pfl_series_evidence,new RegExp(direct?'MULTIPLY':'DIVIDE'));
  audits.push(await auditPanel(page,'historical-fx-risk'));
  if(capturePrefix) {await page.locator('#risk').screenshot({path:capturePrefix+'-historical-fx-risk.png'});await writeFile(capturePrefix+'-historical-fx-SYNTHETIC.csv',translatedCsv);}
  await moduleControl(page,'history-import');
  const converted=native.map(([d,v],i)=>[d,v*fx[i]]);
  const provider=await guided(page,'SPY',converted,'Already in EUR',null);
  await provider.panel.locator('#pfl-series-fx-mode').selectOption('provider');
  assert.equal(await provider.panel.locator('#pfl-series-quote-currency').inputValue(),'USD');
  assert.equal(await provider.panel.locator('#pfl-series-currency').inputValue(),'EUR');
  await provider.panel.locator('#pfl-series-fx-source').fill('Provider conversion QA');
  await provider.panel.locator('#pfl-series-fx-reference').fill('Provider documentation: unhedged SPY translated using simultaneous closes');
  await provider.panel.locator('#pfl-series-fx-acquired').fill('2026-11-26');
  await provider.panel.locator('#pfl-series-fx-confirm').check();
  await provider.panel.locator('#pfl-series-synthetic').check();
  await provider.apply.press('Enter');
  await provider.panel.locator('[data-pfl-guided-status="saved"]').waitFor();
  await activateSource(page,'SPY','Already in EUR');
  await applyMap(page,[['SPY','SPY']]);
  await moduleControl(page,'risk');
  const supplied=records(await exportCsv(page,risk,'pfl-risk-contributions',true)).find(row=>Object.values(row)[0]==='SPY');
  closeTo(Number(Object.values(supplied)[2]),volatility(converted.map(([,v])=>v)),'provider-translated EUR annual volatility');
  assert.match(supplied.pfl_series_evidence,/Provider conversion QA/);
  await moduleControl(page,'history-import');
  await page.locator('#pfl-analysis-date').fill('2026-11-25');
  await moduleControl(page,'risk');
  assert.equal(await risk.count(),0,'later FX vintage remained active after a retrospective cutoff');
  await end(page);

  const pack=JSON.parse(await readFile(new URL('../public/pfl/etfiq-tri-2026-11-30.json',import.meta.url)));
  const statementRows=statement('SPY',[],'1000','1000').replace('November 27, 2026','December 1, 2026')
    .replace('Cash,50,50','Cash,0,0').replace('Ending Cash,USD,50','Ending Cash,USD,0').replace('SPY,2,1,10,100,200,19283746,NYSE',
      ['SPY,5,1,10,100,500,19283746,ARCA','Open Positions,Data,Summary,Stocks,USD,GLD,3,1,10,100,300,19283747,ARCA',
        'Open Positions,Data,Summary,Stocks,USD,AAPL,2,1,10,100,200,19283748,NASDAQ'].join('\r\n'));
  assert.ok(statementRows.includes(privateAccount));
  await snapshot(page,statementRows,'local-acceptance.csv');
  await page.locator('[data-pfl-public-history-load]').press('Enter');
  await page.locator('[data-pfl-public-vintage="eligible"]').waitFor();
  await applyMap(page,[['SPY','SPY'],['GLD','GLD']]);
  await covered(page,0.8);
  await moduleControl(page,'risk');
  assert.equal(await risk.count(),0,'the two ETFs were renormalized into a complete portfolio');
  await moduleControl(page,'history-import');
  const levels=pack.dates.map((day,i)=>[day,100+i/9+(i%7)*0.61]);
  const first=await guided(page,'AAPL',levels,'Fixture A', '2026-11-30',pack.closedDates);
  await first.apply.press('Enter');
  await first.panel.locator('[data-pfl-guided-status="saved"]').waitFor();
  await applyMap(page,[['AAPL','AAPL']]);
  await covered(page,1);
  const registry=page.locator('[data-pfl-registry-summary]');
  const registryCsv=await exportCsv(page,registry,'pfl-history-registry');
  const coverageRows=records(registryCsv);
  assert.deepEqual(coverageRows.map(row=>row.position).sort(),['AAPL','GLD','SPY']);
  const weights={AAPL:0.2,GLD:0.3,SPY:0.5};
  for(const row of coverageRows) {
    assert.equal(Number(row.weight_fraction),weights[row.position]);
    assert.equal(Number(row.admitted_valuations),pack.dates.length);
    assert.equal(row.first_admitted,pack.dates[0]);
    assert.equal(row.last_admitted,pack.dates.at(-1));
    const visible=await registry.locator(`[data-pfl-registry-row="${row.position}"]`).innerText();
    assert.ok(visible.includes(row.first_admitted) && visible.includes(row.last_admitted) && visible.includes(row.state));
  }
  if(capturePrefix) {
    await registry.screenshot({path:capturePrefix+'-mixed-source-coverage.png'});
    await writeFile(capturePrefix+'-mixed-source-coverage-TEST-FIXTURE.csv',registryCsv);
  }
  audits.push(await auditPanel(page,'public-and-private-coverage'));
  await moduleControl(page,'risk');
  const mixed=await exportCsv(page,risk,'pfl-risk-contributions');
  const data=records(mixed);
  const aapl=data.find(row=>Object.values(row)[0]==='AAPL');
  assert.equal(aapl.pfl_history_origin,'PUBLIC_AND_USER_LOCAL');
  closeTo(Number(Object.values(aapl)[2]),volatility(levels.map(([,v])=>v)),'first private source');
  for(const ticker of ['GLD','SPY']) {
    const row=data.find(r=>Object.values(r)[0]===ticker);
    closeTo(Number(Object.values(row)[2]),volatility(pack.series.find(series=>series.ticker===ticker).tri),ticker+' public source');
  }
  const evidence=JSON.parse(aapl.pfl_series_evidence);
  assert.deepEqual(evidence.position_sources.map(s=>s.position).sort(),['AAPL','GLD','SPY']);
  assert.equal(evidence.position_sources.find(s=>s.position==='AAPL').sha256,first.hash);
  assert.deepEqual(evidence.public_listings.sort(),['GLD','SPY']);
  await moduleControl(page,'stress');
  await page.locator('#stress input[data-shock="AAPL"]').fill('-10');
  await page.locator('#stress').getByRole('button',{name:/Apply these assumptions|Aplicar estos supuestos/i}).press('Enter');
  await page.locator('[data-pfl-table="pfl-stress-capital"]').waitFor();
  await moduleControl(page,'what-if');
  await page.locator('#what-if').getByRole('button',{name:/Apply experiment|Aplicar experimento/i}).press('Enter');
  await page.locator('#what-if').getByRole('heading',{name:/Pesos resultantes|Resulting weights/i}).waitFor();
  await moduleControl(page,'replay');
  await page.locator('#replay select').selectOption('INFLATION_RATES_2022');
  await page.locator('#replay').getByRole('button',{name:/Run historical replay|Ejecutar reproducción histórica/i}).press('Enter');
  assert.equal(await page.locator('[data-pfl-series="pfl-replay-dates"]').count(),0,'2024-onward series supplied a 2022 replay');
  await moduleControl(page,'history-import');
  const newer=levels.slice(-320).map(([day,v],i)=>[day,v+(i%5)*0.71]);
  const second=await guided(page,'AAPL',newer,'Fixture B','2026-12-01',pack.closedDates);
  await second.apply.press('Enter');
  await second.panel.locator('[data-pfl-guided-status="saved"]').waitFor();
  const select=page.locator('[data-pfl-source-select="AAPL"]');
  assert.match(await select.evaluate(node=>node.selectedOptions[0].textContent),/Fixture A/,'a newly added alternative silently replaced the first series');
  await moduleControl(page,'risk');
  const retained=records(await exportCsv(page,risk,'pfl-risk-contributions')).find(row=>Object.values(row)[0]==='AAPL');
  closeTo(Number(Object.values(retained)[2]),volatility(levels.map(([,v])=>v)),'older source retained after import');
  assert.equal(JSON.parse(retained.pfl_series_evidence).position_sources.find(row=>row.position==='AAPL').sha256,first.hash);
  await moduleControl(page,'history-import');
  await activateSource(page,'AAPL','Fixture B');
  await covered(page,0.8);
  await applyMap(page,[['AAPL','AAPL']]);
  const common=page.locator('[data-pfl-common-window]');
  assert.equal(await common.isChecked(),false,'different source horizons were clipped without consent');
  await moduleControl(page,'risk');
  assert.equal(await risk.count(),0,'different native date grids produced full risk without a confirmed horizon');
  await moduleControl(page,'history-import');
  await common.check();
  await moduleControl(page,'risk');
  const replacement=records(await exportCsv(page,risk,'pfl-risk-contributions')).find(row=>Object.values(row)[0]==='AAPL');
  const horizon=JSON.parse(replacement.pfl_series_evidence).selected_history_window;
  assert.equal(horizon.start,newer[0][0]);
  assert.equal(horizon.end,newer.at(-1)[0]);
  assert.equal(horizon.removed_boundary_valuations.SPY,pack.dates.length-newer.length);
  closeTo(Number(Object.values(replacement)[2]),volatility(newer.map(([,v])=>v)),'second source as a whole');
  assert.equal(JSON.parse(replacement.pfl_series_evidence).position_sources.find(s=>s.position==='AAPL').sha256,second.hash);
  await moduleControl(page,'history-import');
  const fake=await guided(page,'AAPL',levels.map(([d,v])=>[d,v+3]),'Fixture C','2026-12-01',pack.closedDates);
  await fake.panel.locator('#pfl-series-synthetic').check();
  await fake.apply.press('Enter');
  await fake.panel.locator('[data-pfl-guided-status="saved"]').waitFor();
  await activateSource(page,'AAPL','Fixture C');
  await applyMap(page,[['AAPL','AAPL']]);
  await moduleControl(page,'risk');
  assert.equal(await risk.count(),0,'a synthetic source contributed to a real-market portfolio');
  await moduleControl(page,'history-import');
  await page.locator('[data-pfl-source-remove="AAPL"]').press('Enter');
  await covered(page,0.8);
  assert.ok((await select.locator('option').allTextContents()).some(label=>label.includes('Fixture A')));
  await moduleControl(page,'risk');
  assert.equal(await risk.count(),0,'removed series produced stale risk');
  await end(page);
  return audits;
}
