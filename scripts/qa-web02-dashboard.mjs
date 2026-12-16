// Exercise the installed application through public DOM and downloads only.
import assert from 'node:assert/strict';
import {launchLoopbackBrowser} from './qa-dashboard-loopback.mjs';
import { inspectTextContrast } from './qa-web02-contrast.mjs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [origin, output, engine, ...extra] = process.argv.slice(2);
assert.deepEqual(extra, [], 'The intensive suite takes only origin, output and engine.');
assert.equal(origin, 'http://127.0.0.1:31902', 'The intensive suite requires loopback.');
assert.ok(['chromium', 'firefox', 'webkit'].includes(engine));
const requireTool = createRequire(path.join(process.env.WEB02_TOOLS, 'package.json'));
const browser = await launchLoopbackBrowser(requireTool('playwright')[engine]);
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
  await scope.locator(`${selector}[open]`).waitFor({state:'attached'});
  return details;
}

async function clickCentered(locator) {
  // A sticky site header and native smooth scrolling can otherwise move an off-screen control under the pointer in WebKit.
  await locator.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
  const hit=await locator.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    const target=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
    return {expected:el.textContent,hit:target?.textContent?.slice(0,100),correct:el.contains(target)};
  });
  assert.ok(hit.correct,`Pointer over ${hit.hit} instead of ${hit.expected}`);
  await locator.click();
}

async function selectRadio(scope, value) {
  const input = scope.locator(`input[type="radio"][value="${value}"]:enabled`);
  await input.waitFor({state:'attached'});
  await clickCentered(input.locator('..'));
  await scope.locator(`input[type="radio"][value="${value}"]:checked`).waitFor({state:'attached'});
}

async function inspectOfr(page, section, language, report) {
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
    if(engine==='chromium' && window==='all') {
      const zeroLabel=slider.locator('span[class*="zeroLabel"]');
      report.measuredContrast.push(await inspectTextContrast(page,zeroLabel,'ofr-zero-all'));
    }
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
  await checkAxe(page,'[data-financial-environment]','ofr-expanded',report);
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
    const [download]=await Promise.all([page.waitForEvent('download',{timeout:20000}),tableBox.locator('button').first().press('Enter')]);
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

async function pointWithMouse(page, point, row, card) {
  const box=await point.evaluate(async el=>{
    el.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const bounds=el.getBoundingClientRect();
    const x=bounds.left+bounds.width/2, y=bounds.top+bounds.height/2;
    const hit=document.elementFromPoint(x,y);
    return {x,y,top:bounds.top,height:bounds.height,date:el.dataset.flowChartPoint,hit:hit?.closest('[data-flow-chart-point]')?.dataset.flowChartPoint};
  });
  assert.equal(box.hit,box.date,'Hit testing identifies the intended observation');
  // Relocating the graph can put a different date beneath a stationary pointer.
  // Start outside and cross the button vertically, including narrow annual bars.
  await page.mouse.move(box.x,Math.max(1,box.top-7));
  const motion=point.evaluate(el=>new Promise(resolve=>{
    const handler=e=>{clearTimeout(timer);resolve({trusted:e.isTrusted,type:e.pointerType,date:el.dataset.flowChartPoint});};
    const timer=setTimeout(()=>{el.removeEventListener('pointermove',handler);resolve(null);},4000);
    el.addEventListener('pointermove',handler,{once:true});
  }));
  const [event]=await Promise.all([motion,(async()=>{
    await page.mouse.move(box.x,box.top+box.height*.25,{steps:5});
    await page.mouse.move(box.x,box.y,{steps:4});
  })()]);
  assert.deepEqual(event,{trusted:true,type:'mouse',date:box.date},'A native pointer movement reached the targeted session');
  const tip=card.getByRole('tooltip');
  await card.locator(`[data-flow-chart-point="${box.date}"][aria-describedby]`).waitFor({state:'attached'});
  assert.equal(await point.getAttribute('aria-describedby'),await tip.getAttribute('id'));
  const date=await row.locator('th').innerText(),amount=await row.locator('td').first().innerText();
  assert.equal(await tip.locator('strong').innerText(),date,'Hover date equals the session row');
  assert.ok((await tip.locator('span').first().innerText()).includes(amount),'Hovered daily flow equals the session row');
  return {date:box.date,displayDate:date,displayAmount:amount,trusted:event.trusted};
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
    const calendarSelectors=await card.locator('[data-flow-window][aria-pressed]').evaluateAll(els=>els.map(el=>el.dataset.flowWindow));
    assert.deepEqual(calendarSelectors.filter(id=>['1m','3m','6m','1y'].includes(id)).sort(),['1m','1y','3m','6m'],`Calendar windows missing for ${asset}`);
    const observationDate=await card.locator('[data-flow-observation] time').getAttribute('datetime');
    const windowCounts=[];
    const pointerChecks=[];
    for(let i=0;i<labels.length;i++) {
      await clickCentered(choices.nth(i));
      await card.locator('[role="group"] button[aria-pressed="true"]').filter({hasText:labels[i]}).waitFor({state:'visible'});
      assert.equal(await choices.nth(i).getAttribute('aria-pressed'),'true',`Selected ${asset} ${labels[i]}`);
      assert.equal(await card.locator('[role="group"] button[aria-pressed="true"]').count(),1);
      const points=card.locator('[data-flow-chart-point]');
      const dates=await points.evaluateAll(els=>els.map(el=>el.dataset.flowChartPoint));
      assert.ok(dates.every((d,i)=>!i || dates[i-1]<d));
      assert.ok(dates.every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d) && ![0,6].includes(new Date(d+'T12:00:00Z').getUTCDay())),`Weekend ETF session on ${asset}`);
      const calendar=await choices.nth(i).getAttribute('data-flow-window');
      let coverage=null;
      if(['1m','3m','6m','1y'].includes(calendar)) {
        const summary=card.locator('[data-flow-window-coverage]');
        const {valid,expected,complete}=await summary.evaluate(el=>({...el.dataset}));
        assert.match(valid,/^\d+$/);
        assert.equal(await points.locator(':scope > span[aria-hidden]').count(),Number(valid),'Chart observations match the coverage count');
        const expectedCount=expected===''?null:Number(expected);
        if(expectedCount!==null) { assert.match(expected,/^\d+$/); assert.ok(Number(valid)<=expectedCount); }
        assert.equal(complete==='true',expectedCount!==null && Number(valid)===expectedCount && expectedCount>0);
        coverage={valid:Number(valid),expected:expectedCount,complete};
      }
      windowCounts.push({label:labels[i],observations:dates.length,first:dates[0],last:dates.at(-1),coverage});
    }
    const points=card.locator('[data-flow-chart-point]');
    if(await points.count()) {
      const trigger=card.locator('button[aria-controls$="-sessions"]');
      await trigger.press('Enter');
      const rows=card.locator('table tbody tr');
      await rows.first().waitFor({state:'visible'});
      assert.equal(await rows.count(),await points.count());
      const last=rows.first();
      await points.last().focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      assert.ok(await points.last().evaluate(el=>document.activeElement===el),'Native Tab focuses the last session');
      await page.waitForFunction(()=>document.activeElement?.matches('[data-flow-chart-point][aria-describedby]'),null,{timeout:5000});
      const tip=card.getByRole('tooltip');
      assert.equal(await points.last().getAttribute('aria-describedby'),await tip.getAttribute('id'),`Correct tooltip binding on ${asset}`);
      const cell=await last.locator('td').first().innerText();
      assert.ok((await tip.innerText()).includes(cell),'Table amount equals focused chart point');
      assert.ok((await tip.innerText()).includes(await last.locator('th').innerText()),'Tooltip date equals table date');
      const alternations=asset==='sp500' && page.viewportSize().width===768 ? 3 : 1;
      for(let attempt=0;attempt<alternations;attempt++) {
        pointerChecks.push(await pointWithMouse(page,points.first(),rows.last(),card));
        pointerChecks.push(await pointWithMouse(page,points.last(),rows.first(),card));
      }
      await trigger.press('Enter');
    }
    await card.locator('[data-flow-window="5"]').press('Enter');
    await card.locator('[data-flow-window="5"][aria-pressed=true]').waitFor({state:'attached'});
    await card.locator('button[aria-controls$="-sessions"]').press('Enter');
    if(asset==='eth') await card.locator('button[aria-controls$="-context"]').press('Enter');
    const cmp=await card.locator('[data-comparison-window="1"] strong').innerText();
    results.push({asset,observationDate,windows:windowCounts,pointerChecks,day:number(cmp,language),displayDay:cmp});
  }
  return results;
}

async function measureMaturityAxis(page, language, width) {
  await openDisclosure(page, 'details[data-dashboard-section="vix"]');
  const chart = page.locator('[data-vix-chart]');
  if (!await chart.locator('[data-vix-point]').count()) return { status: 'unavailable', points: [] };
  const geometry = await chart.evaluate((el, lang) => {
    const locale = lang === 'es' ? 'es-ES' : 'en-US';
    const center = rect => (rect.left + rect.right) / 2;
    const axis = [...el.querySelector('[data-vix-axis]').children];
    const bounds = el.getBoundingClientRect();
    let previousYear;
    let previousRight = -Infinity;
    const points = [...el.querySelectorAll('[data-vix-point]')].map(button => {
      const label = button.dataset.vixPoint;
      const slot = Number(label.slice(2)) - 1;
      const tick = axis[slot];
      // A CSS grid item's box can be wider than its centered text.
      const range = document.createRange();
      range.selectNodeContents(tick);
      const text = range.getBoundingClientRect();
      const marker = button.getBoundingClientRect();
      const visible = getComputedStyle(tick).visibility === 'visible';
      const accessible = button.getAttribute('aria-label');
      const date = tick.querySelector('time')?.dateTime;
      const shown = tick.textContent.trim();
      let matches = null;
      if (date) {
        const utc = new Date(date + 'T00:00:00Z');
        const options = {timeZone:'UTC', month:'short', day:'numeric'};
        const full = new Intl.DateTimeFormat(locale, {...options, year:'numeric'}).format(utc);
        const year = utc.getUTCFullYear();
        const code = 'FGHJKMNQUVXZ'[utc.getUTCMonth()] + String(year).slice(-1);
        const short = new Intl.DateTimeFormat(locale, options).format(utc);
        const expected = previousYear && previousYear !== year ? short + ' ’' + String(year).slice(-2) : short;
        matches = shown === expected && accessible.startsWith(label + ', VX/' + code + ', ' + full + ',');
        previousYear = year;
      }
      const result = {label, date:date ?? null, shown, accessible, visible, matches,
        offset:visible ? center(text) - center(marker) : null,
        withinChart:!visible || (text.left >= bounds.left - 1 && text.right <= bounds.right + 1),
        overlaps:visible && text.left < previousRight - 0.5,
        markerX:center(marker) - bounds.left, labelX:visible ? center(text) - bounds.left : null};
      if (visible) previousRight = text.right;
      return result;
    });
    return {status:'observed', points, axisCount:axis.length};
  }, language);
  if (engine === 'chromium' && (width === 390 || width === 1440)) {
    await chart.screenshot({path:path.join(output,`${language}-${width}-vx-maturities.png`),animations:'disabled'});
  }
  return geometry;
}

async function inspectRisk(page,language) {
  await openDisclosure(page,'details[data-dashboard-section="vix"]');
  const metrics=await page.locator('[data-quant-primary-metric]').evaluateAll(els=>els.map(el=>({id:el.dataset.quantPrimaryMetric,value:el.querySelector('p:nth-child(2)')?.textContent,available:el.dataset.available})));
  assert.ok(metrics.some(m=>m.id==='ewma') && metrics.some(m=>m.id==='garch'));
  const modelList=page.locator('[data-overview-item="ewma-garch"] dd[data-overview-available]');
  for(const [index,id] of ['ewma','garch'].entries()) {
    const metric=metrics.find(m=>m.id===id);
    if(metric.available==='true') assert.equal(number(metric.value,language),number(await modelList.nth(index).innerText(),language),`Model detail and overview agree for ${id}`);
  }
  const spot=page.locator('[data-vix-spot-chart]');
  const lastSpot=spot.locator('button').last();
  if(await lastSpot.count()) {
    await lastSpot.focus();
    const tip=number(await spot.getByRole('tooltip').locator('strong').innerText(),language);
    const latest=number(await spot.locator('span > strong').first().innerText(),language);
    assert.equal(tip,latest,'VIX chart tooltip and latest close');
  }
  const curve=page.locator('[data-vix-module]');
  const chartPoints=curve.locator('[data-vix-point]');
  const curvePoints=await chartPoints.count();
  if(curvePoints) {
    const disclosure=curve.locator('[data-vix-detail-trigger]');
    await clickCentered(disclosure);
    await curve.locator('[data-vix-detail-trigger][aria-expanded="true"]').waitFor({state:'visible'});
    const rows=curve.locator('[data-vix-row]');
    await rows.first().waitFor({state:'visible'});
    assert.equal(await rows.count(),curvePoints,'Published contract rows equal plotted VIX maturities');
    const label=await chartPoints.first().getAttribute('data-vix-point');
    await chartPoints.first().focus();
    await curve.locator('[data-vix-tooltip]').filter({hasText:label}).waitFor({state:'visible'});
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

async function readSources(page) {
  const versions=await page.locator('[data-market-snapshot]').first().evaluate(el=>({
    market:el.dataset.marketSnapshot, capturedAt:el.dataset.marketCapturedAt,
    ofr:el.dataset.ofrSourceHash??null, ofrStatus:el.dataset.ofrRefreshStatus??null
  }));
  assert.match(versions.market,/^[a-f0-9]{64}$/); assert.ok(Number.isFinite(Date.parse(versions.capturedAt)));
  assert.match(versions.ofr,/^[0-9a-f]{64}$/); assert.ok(['current','retained'].includes(versions.ofrStatus));
  return versions;
}
function compareVersions(a,b) {
  const status=(x,y)=>x==null||y==null?'unidentified':x===y?'matched':'transition';
  return {market:status(a.market,b.market),ofr:status(a.ofr,b.ofr),ofrRefresh:status(a.ofrStatus,b.ofrStatus)};
}

async function scenario(language,width){
  const ctx=await browser.newContext({serviceWorkers:'block',locale:language==='es'?'es-ES':'en-US',timezoneId:'Europe/Madrid',viewport:{width,height:width===390?844:940},reducedMotion:'reduce'});
  const page=await ctx.newPage();
  page.setDefaultTimeout(10000);
  const report={engine,language,width,source:origin,startedAt:new Date().toISOString(),axe:[],errors:[],pageErrors:[],measuredContrast:[]};reports.push(report);
  const runtimeErrors=new Set();page.on('pageerror',err=>runtimeErrors.add(err.message));
  const home=language==='en'?'/en':'/'; const dash=language==='en'?'/en/dashboard':'/dashboard';
  const step=async(name,fn)=>{
    try { return await fn(); }
    catch(error) {
      report.errors.push({step:name,error:String(error.message).slice(0,1700)});
      await capture(page,`${language}-${width}-failure-${name}.png`).catch(()=>{});
      return null;
    }
  };
  try{
    const response=await page.goto(origin+home,{waitUntil:'load',timeout:120000});
    assert.equal(response.status(),200);assert.equal(await page.locator('html').getAttribute('lang'),language);
    const preview=page.locator('[data-home-dashboard-preview]');
    report.homeSources=await readSources(page);
    report.home=await moneyAndDates(page);
    report.homeFsi=number(await preview.locator('[data-home-ofr-value]').innerText(),language);
    report.homeDelta=number(await preview.locator('[data-home-ofr-change]').innerText(),language);
    report.homeFlow=number(await preview.locator('[data-home-sp500-flow]').innerText(),language);
    await preview.scrollIntoViewIfNeeded();
    await capture(page,`${language}-${width}-home.png`);
    await step('home-accessibility',()=>checkAxe(page,'[data-home-dashboard-preview]','home',report));
    if(engine==='chromium') await step('home-rendered-contrast',async()=>{
      const cards=preview.locator('[data-home-product-composition] article');
      assert.equal(await cards.count(),4);
      for(let index=0;index<4;index++) report.measuredContrast.push(await inspectTextContrast(page,cards.nth(index).locator('p').first(),`home-card-${index+1}`));
    });
    const link=preview.locator(`a[href="${dash}"]`).first();assert.ok(await link.isVisible());
    await Promise.all([page.waitForURL(u=>u.pathname===dash,{timeout:120000}),link.click({timeout:15000,noWaitAfter:true})]);
    const financial=page.locator('[data-financial-environment]');
    await financial.waitFor({timeout:90000});
    report.dashboardSources=await readSources(page);
    report.comparison=compareVersions(report.homeSources,report.dashboardSources);
    assert.equal(await page.locator('html').getAttribute('lang'),language);
    await page.evaluate(()=>window.scrollTo(0,0)); await capture(page,`${language}-${width}-dashboard.png`);
    await step('dashboard-layout',async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'Document overflows viewport'));
    await step('dashboard-accessibility',()=>checkAxe(page,'main','dashboard-overview',report));
    await step('home-dashboard-values',async()=>{
      const values=await financial.locator('h3').evaluateAll(els=>els.slice(0,2).map(el=>el.parentElement.nextElementSibling.textContent));
      const fsi=number(values[0],language),delta=number(values[1],language);
      const date=await financial.locator('time').first().getAttribute('datetime');
      if(report.comparison.ofr==='matched' && report.comparison.ofrRefresh==='matched') {
        const retained=report.dashboardSources.ofrStatus==='retained';
        const expectedText=language==='en'?'Retained snapshot':'Corte conservado';
        assert.equal(report.home[0].text.includes(expectedText),retained,'OFR home retained status');
        assert.equal(await financial.locator(':scope > [role="status"]').count()>0,retained,'OFR dashboard retained status');
      }
      if(report.comparison.ofr==='matched') {
        assert.equal(report.homeFsi,fsi); assert.equal(report.homeDelta,delta); assert.equal(report.home[0].date,date);
      }
      const sp=page.locator('[data-flow-preview="sp500"]');
      const spDate=await sp.locator('[data-flow-observation] time').getAttribute('datetime');
      const spValue=number(await sp.locator('[data-comparison-window="1"] strong').textContent(),language);

      const vix=number(await page.locator('[data-overview-item="vix"] dd').first().innerText(),language);
      if(report.comparison.market==='matched') {
        assert.equal(report.homeFlow,spValue); if(spValue!==null) assert.equal(report.home[1].date,spDate);
        assert.equal(number(report.home[2].title,language),vix);
      }
      report.aligned={fsi,delta,date,spValue,spDate,vix};
    });
    report.ofr=await step('ofr-table-chart-dates',()=>inspectOfr(page,financial,language,report));
    report.price=await step('price-sectors-chart-table-csv',()=>inspectPrices(page,page.locator('[data-price-participation]'),language));
    if(report.price && (width===1440 || width===390)) {
      const target=page.locator('[data-price-participation-chart]').first();
      await target.press('End');
      await target.locator('xpath=ancestor::section[1]').screenshot({path:path.join(output,`${language}-${width}-price-chart.png`),animations:'disabled'});
    }
    await step('vx-maturity-axis', async () => {
      const axis = report.vxAxis = await measureMaturityAxis(page, language, width);
      if (axis.status === 'observed') {
        assert.equal(axis.points.length, axis.axisCount, 'One tick per admitted VX contract');
        for (const point of axis.points) {
          assert.ok(point.matches && point.withinChart && !point.overlaps, 'VX maturity date/label: ' + JSON.stringify(point));
          if (point.visible) assert.ok(Math.abs(point.offset) <= 1, 'VX date off its marker: ' + JSON.stringify(point));
        }
      }
    });
    report.risk=await step('risk-values-and-curve',()=>inspectRisk(page,language));
    report.flows=await step('flow-windows-tables-tooltips',()=>inspectFlows(page,language));
    if(report.flows && (width===1440 || width===390)) {
      const chart=page.locator('[data-capital-flow-chart=sp500]');
      await chart.locator('[data-flow-chart-point]').last().focus();
      await chart.screenshot({path:path.join(output,`${language}-${width}-flow-chart.png`),animations:'disabled'});
    }
    await step('expanded-accessibility',async()=>{
      await checkAxe(page,'main','dashboard-expanded',report);
      if(engine==='chromium') {
        const vixItem = '[data-overview-item="vix"]';
        const available = await page.locator(vixItem + ' dd[data-overview-available]').first().getAttribute('data-overview-available');
        assert.ok(['true', 'false'].includes(available), 'Spot availability must be explicit');
        const dateSelector = 'dd[class*="_date"]';
        const vixDate = vixItem + ' ' + dateSelector;
        assert.equal(await page.locator(vixDate).count(), available === 'true' ? 1 : 0, 'Only an observed VIX close has a date');
        const overviewDate = available === 'true' ? vixDate
          : '[data-overview-item="ewma-garch"]:has(dd[data-overview-available="true"]) ' + dateSelector;
        assert.match(await page.locator(overviewDate).innerText(), /\d/, 'The displayed risk date must include a day');
        const families = {
          'price-reference-60': '[data-price-participation-chart] span[class*="chartReferenceLabel"]',
          'overview-date': overviewDate,
          'flow-samples': '[data-flow-preview="sp500"] [data-comparison-window] small',
          'flow-observation': '[data-flow-preview="sp500"] [data-flow-observation] p',
          'flow-coverage': '[data-flow-preview="sp500"] [data-flow-window-coverage]',
          'vix-spot-caption': '[data-vix-spot-chart] p.uppercase',
          'vx-caption': '[data-vix-chart] p.uppercase',
        };
        for(const [label,selector] of Object.entries(families)) report.measuredContrast.push(await inspectTextContrast(page,page.locator(selector).first(),label));
      }
      const overflow=await page.evaluate(()=>{
        const width=document.documentElement.scrollWidth;
        if(width<=innerWidth+1) return null;
        const outside=[...document.querySelectorAll('main *')].filter(el=>{
          if(el.getBoundingClientRect().right<=innerWidth+1) return false;
          for(let p=el.parentElement;p && p!==document.body;p=p.parentElement) {
            if(['auto','hidden','scroll','clip'].includes(getComputedStyle(p).overflowX) && p.getBoundingClientRect().right<=innerWidth+1) return false;
          }
          return true;
        }).slice(0,12).map(el=>[el.tagName,el.className?.toString().slice(0,100),el.textContent?.trim().slice(0,40)]);
        return {width,viewport:innerWidth,outside};
      });
      assert.equal(overflow,null,`Expanded page overflows viewport: ${JSON.stringify(overflow)}`);
    });
    await step('switch-dashboard-language',async()=>{
      const other=language==='es'?'en':'es';
      const target=other==='en'?'/en/dashboard':'/dashboard';
      const switcher=page.locator(`header a[href="${target}"]:visible`).filter({hasText:new RegExp(`^${other}$`,'i')}).first();
      await Promise.all([page.waitForURL(u=>u.pathname===target,{timeout:120000}),switcher.press('Enter')]);
      await page.locator(`html[lang="${other}"] [data-financial-environment]`).waitFor({timeout:90000});
      report.languageSwitch=other;
    });
    report.pageErrors=[...runtimeErrors];
  }catch(err){report.errors.push({step:'navigation',error:String(err.message).slice(0,1700)})}
  finally{await ctx.close();report.finishedAt=new Date().toISOString()}
}

try {
  for(const width of [1440,768,390]) for(const language of ['es','en']) {
    await scenario(language,width);
    const row=reports.at(-1);
    if(language==='en') {
      const es=reports.find(r=>r.width===width && r.language==='es');
      try {
        row.bilingual=compareVersions(row.dashboardSources,es.dashboardSources);
        if(row.bilingual.ofr==='matched') for(const key of ['fsi','delta','date']) assert.equal(row.aligned[key],es.aligned[key],`ES/EN OFR ${key}`);
        if(row.bilingual.market==='matched') for(const key of ['vix','spValue','spDate']) assert.equal(row.aligned[key],es.aligned[key],`ES/EN market ${key}`);
        if(row.bilingual.market==='matched' && row.flows && es.flows) {
          const numericFlow=asset=>[asset.asset,asset.observationDate,asset.day];
          assert.deepEqual(row.flows.map(numericFlow),es.flows.map(numericFlow),'ES/EN per-asset dates and daily flows');
        }
      } catch(error) {row.errors.push({step:'bilingual-publication',error:error.message});}
    }
    console.log(JSON.stringify({language,width,errors:row.errors,pageErrors:row.pageErrors,axe:row.axe.map(v=>[v.stage,v.violations.map(r=>r.id)])}));
    await writeFile(path.join(output,`${engine}.json`),JSON.stringify({commit:process.env.GITHUB_SHA,commitRole:'site build and audit runner',browserVersion:browser.version(),runtimeData:'local built candidate, checked-in price publication and offline source adapters',reports},null,2));
  }
}finally{await browser.close()}
const failed = reports.some(r=>r.errors.length || r.pageErrors.length || r.axe.some(a=>a.violations.length));
const unchecked=['market','ofr'].some(source=>
  !reports.some(row=>row.bilingual?.[source]==='matched') ||
  ['es','en'].some(language=>!reports.some(row=>row.language===language && row.comparison?.[source]==='matched')));
if(unchecked) console.error('Insufficient matching source identities to verify bilingual or home/dashboard equivalence');
if(failed || unchecked) process.exitCode=1;
