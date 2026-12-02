// Exercise the installed application through public DOM and downloads only.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [origin, output, engine, scope] = process.argv.slice(2);
assert.ok(['http://127.0.0.1:31902', 'https://www.luiguiherrera.com'].includes(origin));
assert.ok(['chromium', 'firefox', 'webkit'].includes(engine));
const requireTool = createRequire(path.join(process.env.WEB02_TOOLS, 'package.json'));
const browser = await requireTool('playwright')[engine].launch();
const axe = requireTool('axe-core');
const allSectors = 'XLB XLC XLE XLF XLI XLK XLP XLRE XLU XLV XLY'.split(' ').sort();
const reports = [];
await mkdir(output, {recursive:true});

function number(text, language) {
  const match = text.replaceAll('−', '-').match(/[+-]?\d[\d.,]*/);
  if (!match) return null;
  return Number(language === 'es' ? match[0].replaceAll('.', '').replace(',', '.') : match[0].replaceAll(',', ''));
}

async function checkAxe(page, area, stage, report) {
  await page.evaluate(axe.source);
  const result = await page.evaluate(async selector => {
    const result = await window.axe.run(selector, {runOnly:{type:'tag', values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
    return {passRules:result.passes.map(x=>x.id), violations:result.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,reason:n.failureSummary}))})), incompleteRules:result.incomplete.map(x=>x.id)};
  }, area);
  report.axe.push({stage, area, ...result});
}

async function capture(page, file) {
  await page.screenshot({path:path.join(output,file), animations:'disabled',timeout:45000});
}

async function openDisclosure(scope, selector) {
  const details = scope.locator(selector);
  if (!await details.evaluate(el => el.open)) await details.locator(':scope > summary').press('Enter');
  assert.equal(await details.evaluate(el=>el.open),true);
  return details;
}

async function selectRadio(scope, value) {
  const input = scope.locator(`input[type="radio"][value="${value}"]`);
  await input.locator('..').click();
  assert.equal(await input.isChecked(),true);
}

async function inspectOfr(section, language) {
  const help = section.locator('button[aria-label]').first();
  await help.press('Enter');
  assert.equal(await help.getAttribute('aria-expanded'), 'true');
  await help.press('Escape');
  assert.equal(await help.getAttribute('aria-expanded'), 'false');
  const openButton=section.locator('button[aria-controls$="-details"]');
  await openButton.click();
  const slider=section.locator('[data-ofr-history-inspection]');
  const counts=[];
  for(const window of ['all','1y','3m']) {
    await selectRadio(section,window);
    counts.push(Number(await slider.getAttribute('aria-valuemax'))+1);
  }
  assert.ok(counts[0]>counts[1] && counts[1]>counts[2] && counts[2]>20, 'OFR history window coverage');
  await selectRadio(section,'regions');
  await selectRadio(section,'change');
  const table=section.locator('table');
  await openDisclosure(section,'details:has(table)');
  const latest=table.locator('tbody tr').first();
  const date=await latest.locator('time').getAttribute('datetime');
  const value=number(await latest.locator('td').first().innerText(),language);
  await slider.press('End');
  assert.equal(await slider.getAttribute('data-selected-date'),date);
  assert.ok(Math.abs(Number(await slider.getAttribute('data-selected-value'))-value)<0.00051,'OFR table and chart rounding');
  await slider.press('ArrowLeft');
  assert.equal(await slider.getAttribute('data-selected-date'),await table.locator('tbody tr').nth(1).locator('time').getAttribute('datetime'));
  await slider.press('Home');
  assert.equal(await slider.getAttribute('aria-valuenow'),'0');
  await openButton.click();
  return {date,value,observations:counts};
}

async function inspectPrices(page, section, language) {
  await openDisclosure(section,'details[data-dashboard-section="price-participation"]');
  const measurements=[];
  for(const sessions of [5,20,60]) {
    await selectRadio(section,String(sessions));
    const slider=section.locator('[data-price-participation-chart]').first();
    const dates=Number(await slider.getAttribute('aria-valuemax'))+1;
    assert.equal(dates,sessions+1,'Session returns use both endpoint valuations');
    await openDisclosure(section,'details:not([data-dashboard-section]):has(table)');
    const table=section.locator('table');
    const latest=table.locator('tbody tr').first();
    const uiDate = await latest.locator('time').getAttribute('datetime');
    const uiCloses=await latest.locator('td').allTextContents();
    await slider.press('End');
    assert.equal(await slider.getAttribute('data-selected-date'),uiDate);
    await slider.press('ArrowLeft');
    assert.equal(await slider.getAttribute('data-selected-date'),await table.locator('tbody tr').nth(1).locator('time').getAttribute('datetime'));
    const tableBox = table.locator('xpath=ancestor::details[1]');
    const downloadPromise=page.waitForEvent('download');
    await tableBox.locator('button').first().click();
    const download=await downloadPromise;
    assert.ok(download.suggestedFilename().endsWith('.csv'));
    const csv=await readFile(await download.path(),'utf8');
    // The exported date and numeric fields precede all free-text provenance.
    const rows=csv.trim().split(/\r?\n/).slice(1).map(line=>line.split(',').slice(0,15));
    assert.equal(rows.length,dates);
    assert.equal(rows.at(-1)[0],uiDate);
    assert.ok(rows.every((r,i)=>i===0 || rows[i-1][0]<r[0]));
    for (let i=1;i<=4;i++) {
      const val=rows.at(-1)[i];
      if(val==='') assert.equal(number(uiCloses[i-1],language),null);
      else assert.ok(Math.abs(Number(val)-number(uiCloses[i-1],language))<=0.005001,'Full precision CSV agrees with table');
    }
    const start=rows[0],end=rows.at(-1);
    if ([start[1],start[2],end[1],end[2]].every(x=>x!=='')) {
      const relative=100*(Number(end[2])/Number(start[2])-Number(end[1])/Number(start[1]));
      assert.ok(Math.abs(relative-Number(end[11]))<1e-10,'Independent endpoint return');
      assert.ok(Math.abs(relative-number(await section.locator('[data-price-relative-readout] dd').first().innerText(),language))<=0.005001,'Relative return display');
    }
    const buttons=section.locator('button[aria-controls$="-selected-sector"]');
    const sectors=await buttons.evaluateAll(els=>els.map(el=>({ticker:el.querySelector('strong').textContent,value:el.lastElementChild.textContent})));
    assert.deepEqual(sectors.map(s=>s.ticker).sort(),allSectors);
    const values=sectors.map(s=>number(s.value,language)??-Infinity);
    assert.ok(values.every((v,i)=>!i || values[i-1]>=v),'Sector return order');
    await buttons.filter({hasText:'XLK'}).press('Enter');
    assert.ok(await section.locator('[data-selected-sector-movement="XLK"]').isVisible());
    measurements.push({sessions,dates,uiDate,uiCloses,sectors,csvSha256:createHash('sha256').update(csv).digest('hex')});
  }
  return measurements;
}

async function inspectFlows(page, language) {
  const section=await openDisclosure(page,'details[data-dashboard-section="flows"]');
  const cards=section.locator('[data-flow-preview]');
  const assets=await cards.evaluateAll(els=>els.map(el=>el.dataset.flowPreview));
  assert.deepEqual([...assets].sort(),['btc','eth','ewj','gold','sp500']);
  const results=[];
  for(const asset of assets) {
    const card=section.locator(`[data-flow-preview="${asset}"]`);
    const choices=card.locator('[role="group"] button[aria-pressed]');
    const labels=await choices.allTextContents();
    assert.ok(labels.length>=3,`Missing flow selectors for ${asset}`);
    const observationDate=await card.locator('[data-flow-observation] time').getAttribute('datetime');
    const windowCounts=[];
    for(let i=0;i<labels.length;i++) {
      await choices.nth(i).click();
      assert.equal(await choices.nth(i).getAttribute('aria-pressed'),'true');
      assert.equal(await card.locator('[role="group"] button[aria-pressed="true"]').count(),1);
      const points=card.locator('[data-flow-chart-point]');
      const dates=await points.evaluateAll(els=>els.map(el=>el.dataset.flowChartPoint));
      assert.ok(dates.every((d,i)=>!i || dates[i-1]<d));
      assert.ok(dates.every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d) && ![0,6].includes(new Date(d+'T12:00:00Z').getUTCDay())),`Weekend ETF session on ${asset}`);
      windowCounts.push({label:labels[i],observations:dates.length,first:dates[0],last:dates.at(-1)});
    }
    const points=card.locator('[data-flow-chart-point]');
    if(await points.count()) {
      const trigger=card.locator('button[aria-controls$="-sessions"]');
      await trigger.press('Enter');
      const rows=card.locator('table tbody tr');
      assert.equal(await rows.count(),await points.count());
      const last=rows.first();
      await points.last().focus();
      const tip=card.getByRole('tooltip');
      const cell=await last.locator('td').first().innerText();
      assert.ok((await tip.innerText()).includes(cell),'Table amount equals focused chart point');
      assert.ok((await tip.innerText()).includes(await last.locator('th').innerText()),'Tooltip date equals table date');
      await trigger.press('Enter');
    }
    const cmp=await card.locator('[data-comparison-window="1"] strong').innerText();
    results.push({asset,observationDate,windows:windowCounts,day:number(cmp,language),displayDay:cmp});
  }
  return results;
}

async function inspectRisk(page) {
  await openDisclosure(page,'details[data-dashboard-section="vix"]');
  const metrics=await page.locator('[data-quant-primary-metric]').evaluateAll(els=>els.map(el=>({id:el.dataset.quantPrimaryMetric,value:el.querySelector('p:nth-child(2)')?.textContent,available:el.dataset.available})));
  assert.ok(metrics.some(m=>m.id==='ewma') && metrics.some(m=>m.id==='garch'));
  const curve=page.locator('[data-vix-module]');
  const chartPoints=curve.locator('[data-vix-point]');
  const curvePoints=await chartPoints.count();
  if(curvePoints) {
    await curve.locator('[data-vix-detail-trigger]').click();
    const rows=curve.locator('[data-vix-row]');
    assert.equal(await rows.count(),curvePoints);
    const label=await chartPoints.first().getAttribute('data-vix-point');
    await chartPoints.first().focus();
    assert.ok((await curve.locator('[data-vix-tooltip]').innerText()).includes(label));
    assert.equal(await rows.first().getAttribute('data-vix-row'),label);
  }
  return {metrics,curvePoints,curveStatus:await curve.count()?await curve.locator('[data-vix-status]').innerText():null};
}

async function moneyAndDates(page) {
  return page.locator('[data-home-product-composition] article').evaluateAll(els=>els.map(el=>({
    title:el.querySelector('h3')?.textContent?.trim(),date:el.querySelector('time')?.dateTime??null,
    text:el.innerText.replace(/\s+/g,' ')
  })));
}

async function scenario(language,width){
  const ctx=await browser.newContext({locale:language==='es'?'es-ES':'en-US',timezoneId:'Europe/Madrid',viewport:{width,height:width===390?844:940},reducedMotion:'reduce'});
  const page=await ctx.newPage();
  page.setDefaultTimeout(10000);
  const report={engine,language,width,source:origin,startedAt:new Date().toISOString(),axe:[],errors:[],pageErrors:[]};reports.push(report);
  const runtimeErrors=new Set();page.on('pageerror',err=>runtimeErrors.add(err.message));
  const home=language==='en'?'/en':'/'; const dash=language==='en'?'/en/dashboard':'/dashboard';
  const step=async(name,fn)=>{try{return await fn()}catch(err){report.errors.push({step:name,error:String(err.message).slice(0,1700)});return null}};
  try{
    const response=await page.goto(origin+home,{waitUntil:'load',timeout:120000});
    assert.equal(response.status(),200);assert.equal(await page.locator('html').getAttribute('lang'),language);
    const preview=page.locator('[data-home-dashboard-preview]');
    report.home=await moneyAndDates(page);
    report.homeFsi=number(await preview.locator('[data-home-ofr-value]').innerText(),language);
    report.homeDelta=number(await preview.locator('[data-home-ofr-change]').innerText(),language);
    report.homeFlow=number(await preview.locator('[data-home-sp500-flow]').innerText(),language);
    await preview.scrollIntoViewIfNeeded();
    await capture(page,`${language}-${width}-home.png`);
    await step('home-accessibility',()=>checkAxe(page,'[data-home-dashboard-preview]','home',report));
    const link=preview.locator(`a[href="${dash}"]`).first();assert.ok(await link.isVisible());
    await Promise.all([page.waitForURL(u=>u.pathname===dash,{timeout:120000}),link.click({timeout:15000,noWaitAfter:true})]);
    const financial=page.locator('[data-financial-environment]');
    await financial.waitFor({timeout:90000});
    assert.equal(await page.locator('html').getAttribute('lang'),language);
    await page.evaluate(()=>window.scrollTo(0,0)); await capture(page,`${language}-${width}-dashboard.png`);
    await step('dashboard-layout',async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'Document overflows viewport'));
    await step('dashboard-accessibility',()=>checkAxe(page,'main','dashboard-overview',report));
    await step('home-dashboard-values',async()=>{
      const values=await financial.locator('h3').evaluateAll(els=>els.slice(0,2).map(el=>el.parentElement.nextElementSibling.textContent));
      const fsi=number(values[0],language),delta=number(values[1],language);
      const date=await financial.locator('time').first().getAttribute('datetime');
      assert.equal(report.homeFsi,fsi); assert.equal(report.homeDelta,delta);
      assert.equal(report.home[0].date,date);
      const sp=page.locator('[data-flow-preview="sp500"]');
      const spDate=await sp.locator('[data-flow-observation] time').getAttribute('datetime');
      const spValue=number(await sp.locator('[data-comparison-window="1"] strong').textContent(),language);
      assert.equal(report.homeFlow,spValue);if(spValue!==null)assert.equal(report.home[1].date,spDate);
      const vix=number(await page.locator('[data-overview-item="vix"] dd').first().innerText(),language);
      assert.equal(number(report.home[2].title,language),vix);
      report.aligned={fsi,delta,date,spValue,spDate,vix};
    });
    report.ofr=await step('ofr-table-chart-dates',()=>inspectOfr(financial,language));
    report.price=await step('price-sectors-chart-table-csv',()=>inspectPrices(page,page.locator('[data-price-participation]'),language));
    if(report.price && (width===1440 || width===390)) {
      const target=page.locator('[data-price-participation-chart]').first();
      await target.press('End');
      await target.locator('xpath=ancestor::section[1]').screenshot({path:path.join(output,`${language}-${width}-price-chart.png`),animations:'disabled'});
    }
    report.risk=await step('risk-values-and-curve',()=>inspectRisk(page));
    report.flows=await step('flow-windows-tables-tooltips',()=>inspectFlows(page,language));
    if(report.flows && (width===1440 || width===390)) {
      const chart=page.locator('[data-capital-flow-chart=sp500]');
      await chart.locator('[data-flow-chart-point]').last().focus();
      await chart.screenshot({path:path.join(output,`${language}-${width}-flow-chart.png`),animations:'disabled'});
    }
    if(scope!=='public') await step('expanded-accessibility',()=>checkAxe(page,'main','dashboard-expanded',report));
    report.pageErrors=[...runtimeErrors];
  }catch(err){report.errors.push({step:'navigation',error:String(err.message).slice(0,1700)})}
  finally{await ctx.close();report.finishedAt=new Date().toISOString()}
}

try {
  for(const width of (scope==='public'?[1440]:[1440,768,390])) for(const language of ['es','en']) {
    await scenario(language,width);
    const row=reports.at(-1);
    if(language==='en') {
      const es=reports.find(r=>r.width===width && r.language==='es');
      try {
        assert.deepEqual(row.aligned,es.aligned,'ES/EN source dates and numeric summaries');
        if(row.flows && es.flows) {
          const numericFlow=asset=>[asset.asset,asset.observationDate,asset.day];
          assert.deepEqual(row.flows.map(numericFlow),es.flows.map(numericFlow),'ES/EN per-asset dates and daily flows');
        }
      } catch(error) {row.errors.push({step:'bilingual-publication',error:error.message});}
    }
    console.log(JSON.stringify({language,width,errors:row.errors,pageErrors:row.pageErrors,axe:row.axe.map(v=>[v.stage,v.violations.map(r=>r.id)])}));
    await writeFile(path.join(output,`${engine}.json`),JSON.stringify({commit:process.env.GITHUB_SHA,runtimeData:scope==='public'?'public production at request time':'local built candidate, checked-in price publication and source adapters with their runtime fallbacks',reports},null,2));
  }
}finally{await browser.close()}
// The live baseline records known defects in the published site; candidate admission is independent.
const failed = scope==='public' ? reports.some(r=>r.errors.some(e=>e.step==='navigation'))
  : reports.some(r=>r.errors.length || r.pageErrors.length || r.axe.some(a=>a.violations.length));
if(failed) process.exitCode=1;
