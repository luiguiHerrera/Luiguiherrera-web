import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {inspectPendingContrast} from './qa-dashboard-contrast.mjs';
import {launchLoopbackBrowser} from './qa-dashboard-loopback.mjs';
import {readVisibilityMarker} from '../lib/operations/supervisor-visible.ts';

const baseline = '30ff623875c0e557b92f6ff99a0318bf3f85bba0';
const [engine, output, oraclePath,baselineTree] = process.argv.slice(2);
const {readVisibilityMarker:readFrozenMarker} = await import(pathToFileURL(path.resolve(baselineTree,'lib/operations/supervisor-visible.ts')).href);
assert.ok(['chromium','firefox','webkit'].includes(engine));
assert.match(process.env.GITHUB_SHA, /^[a-f0-9]{40}$/);
const qa = createRequire(path.join(process.env.WEB02_TOOLS, 'package.json'));
const browser = await launchLoopbackBrowser(qa('playwright')[engine]);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const receipts = [];
const transitions = [];
const axeReceipts = [];
const oracle = JSON.parse(await readFile(oraclePath,'utf8'));

async function accessibility(page, scope) {
  const candidate = new URL(page.url()).port === '31902';
  const {pending, ...summary} = await page.evaluate(async ({scope, candidate}) => {
    const container = document.querySelector(scope);
    const {violations, passes, incomplete, inapplicable} = await window.axe.run(container, {
      elementRef: candidate, runOnly:{type:'tag', values:['wcag2a','wcag2aa','wcag21a','wcag21aa']},
    });
    const ids = items => items.map(r => ({rule:r.id,nodes:r.nodes.length,targets:r.nodes.slice(0,6).map(n=>n.target)}));
    const nodes = incomplete.find(r => r.id === 'color-contrast')?.nodes ?? [];
    const attribute = 'data-qa-contrast-node';
    if (document.querySelector('[' + attribute + ']')) throw Error('Contrast audit identity collision');
    const pending = candidate ? nodes.map((node, index) => {
      const element = node.element;
      if (!element?.isConnected || !container.contains(element) || element.getRootNode() !== document)
        throw Error('Contrast target outside the audited DOM');
      if (element.hasAttribute(attribute)) throw Error('Duplicate contrast target');
      const original = node.target[0];
      const matchesOriginal = typeof original === 'string' && document.querySelector(original) === element;
      element.setAttribute(attribute, String(index));
      return {selector:'[' + attribute + '="' + index + '"]', original, matchesOriginal};
    }) : [];
    return {pending, violations:ids(violations), incomplete:ids(incomplete), inapplicable:inapplicable.map(r=>r.id),
      passCount:passes.length,version:window.axe.version};
  }, {scope, candidate});
  const location = new URL(page.url());
  try {
    const contrast = await inspectPendingContrast(page, pending);
    assert.equal(contrast.length, pending.length, 'Every axe target needs its own measurement');
    const originalMismatches = pending.filter((n,index) => !n.matchesOriginal || contrast[index].originalMismatch).length;
    axeReceipts.push({port:location.port,path:location.pathname,scope,...summary,originalMismatches,
      contrast:contrast.map((row,index) => {
        assert.equal(row.selector, pending[index].selector);
        return {...row, selector:pending[index].original};
      })});
  } finally {
    if (pending.length) await page.evaluate(() => {
      for (const element of document.querySelectorAll('[data-qa-contrast-node]')) element.removeAttribute('data-qa-contrast-node');
    });
  }
  return summary;
}

async function capture(page, route, sha) {
  const locale = route.startsWith('/en') ? 'en' : 'es';
  assert.equal(await page.locator('html').getAttribute('lang'), locale);
  await page.evaluate(qa('axe-core').source);
  const numberTokens = text => text.match(/[+−-]?[0-9][0-9.,:%  ]*/g) ?? [];
  const visible = numberTokens(await page.locator('main').innerText());
  assert.ok(visible.length);
  const result = {visibleCount:visible.length, visibleHash:sha256(JSON.stringify(visible)), axe:await accessibility(page,'html')};
  if (!route.endsWith('/dashboard')) return result;

  const encoded = await page.locator('[data-operations-observations]').getAttribute('data-operations-observations');
  const decode = sha===baseline ? readFrozenMarker : readVisibilityMarker;
  result.observations = decode('<div data-operations-observations="' + encoded + '">', locale, sha);
  if (sha!==baseline) {
    assert.deepEqual(result.observations['cboe-vx'],{date:null,hash:null,values:[null,null]},'Offline preview has no signed market publication for VX');
    const metrics=page.locator('[data-vix-metrics] > div > p:last-child');
    for (const index of [1,3]) assert.equal(await metrics.nth(index).textContent(),locale==='es'?'Pendiente':'Pending');
  }
  const scopes = page.locator('details[data-dashboard-section]');
  result.modules = {};
  for (const section of await scopes.all()) {
    const id = await section.getAttribute('data-dashboard-section');
    const tokens = numberTokens(await section.textContent());
    result.modules[id] = {n:tokens.length, hash:sha256(JSON.stringify(tokens))};
  }
  for (const id of ['price-participation','flows','vix']) assert.ok(result.modules[id].n > 0);
  result.ofr = await captureOfr(page,result.observations['ofr-fsi'].date);
  return result;
}

async function captureOfr(page,date) {
  const card = page.locator('[data-financial-environment]');
  await card.evaluate(el => {for (let p = el.parentElement; p; p = p.parentElement) if (p.matches('details')) p.open = true;});
  const toggle = card.locator('button[aria-expanded][aria-controls$="-details"]');
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.press('Enter');
  const range = card.locator('input[value="all"]');
  await range.press('Space');
  await card.locator('input[value="all"]:checked').waitFor({state:'attached'});
  const table = card.locator('details').filter({has:page.locator('table')}).first();
  if (!await table.evaluate(el => el.open)) await table.locator('summary').press('Enter');
  const summary = await table.locator('summary').innerText();
  const csvButton = card.getByRole('button',{name:/CSV/i});
  const [download] = await Promise.all([page.waitForEvent('download'), csvButton.press('Enter')]);
  const bytes = await readFile(await download.path());
  const lines = bytes.toString('utf8').trimEnd().split(/\r?\n/);
  assert.match(lines.at(-1), new RegExp('^' + date + ','));
  assert.ok(lines.length > 2);
  assert.ok(summary.replace(/\D/g,'').includes(String(lines.length - 1)));
  // The graph uses pointerleave to unmount its hover labels. A full-page WebKit
  // screenshot may scroll through the graph. Exercise the neutral and pinned
  // states deliberately so the same visible glyphs exist throughout each audit.
  const surface = card.locator('[data-ofr-history-inspection]');
  const tipScope = '[data-financial-environment] [data-ofr-history-inspection] [role=tooltip]';
  const tip = page.locator(tipScope);
  await page.mouse.move(0, 0);
  await surface.press('Escape');
  await tip.waitFor({state:'detached'});
  if (new URL(page.url()).port === '31902') {
    const clearance = await surface.evaluate(el => {
      const dates = el.nextElementSibling;
      const style = getComputedStyle(el);
      return {
        focused: document.activeElement === el,
        gap: dates.getBoundingClientRect().top - el.getBoundingClientRect().bottom,
        outline: parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth),
      };
    });
    assert.ok(clearance.focused && clearance.outline > 0 && clearance.gap > clearance.outline,
      'The axis dates must clear the keyboard focus outline');
  }
  const audit = await accessibility(page,'[data-financial-environment]');
  await surface.click();
  await tip.waitFor({state:'visible'});
  const pinnedDate = await surface.getAttribute('data-selected-date');
  assert.match(pinnedDate ?? '', /^\d{4}-\d{2}-\d{2}$/);
  await page.mouse.move(0, 0);
  assert.equal(await tip.locator('time').getAttribute('datetime'), pinnedDate);
  const pinned = await accessibility(page,tipScope);
  assert.equal(await tip.locator('time').getAttribute('datetime'), pinnedDate);
  assert.ok(pinned.passCount > 0);
  await surface.press('Escape');
  await tip.waitFor({state:'detached'});
  return {rows:lines.length-1,bytes:bytes.length,filename:download.suggestedFilename(),
    sha256:sha256(bytes),table:sha256(await table.locator('table').innerText()),
    states:await card.locator('[role=status]').allInnerTexts(),range:await range.isChecked(),summary,
    expanded:await toggle.getAttribute('aria-expanded'),axe:audit};
}

async function cycle(context,variant,port,locale) {
  const page = await context.newPage();
  const states = [];
  for (const phase of ['verified','outage','recovery','revision']) {
    const expected = oracle[phase];
    const record = {phase,locale,variant};
    states.push(record);
    try {
      const prefix = locale === 'en' ? '/en' : '';
      const response = await page.goto('http://127.0.0.1:' + port + prefix + '/qa-web031-state/' + phase);
      assert.equal(response.status(),200);
      const card = page.locator('[data-financial-environment]');
      await page.evaluate(qa('axe-core').source);
      const shown = await card.locator('time').first().getAttribute('datetime');
      assert.equal(shown,expected.last);
      const number = new Intl.NumberFormat(locale,{minimumFractionDigits:3,maximumFractionDigits:3})
        .format(expected.value).replace(/-/g,'−');
      assert.ok(await card.getByText(number,{exact:true}).count() > 0);
      const actual = await captureOfr(page,shown);
      assert.equal(actual.sha256,expected.sha256);
      assert.equal(actual.rows,expected.rows);
      assert.equal(actual.bytes,expected.bytes);
      assert.equal(actual.states.includes(expected.retainedNotice[locale]),expected.status === 'retained');
      record.result = {cut:shown,displayed:number,csv:actual.sha256,rows:actual.rows,
        status:expected.status,observedNotices:actual.states,axe:actual.axe,sourceHash:expected.sourceHash};
    } catch (error) {
      record.error = String(error.message).split('\n')[0].slice(0,240);
    }
  }
  await page.close();
  return states;
}

try {
  for (const [variant,port,sha] of [['baseline',31903,baseline],['candidate',31902,process.env.GITHUB_SHA]]) {
    for (const route of ['/','/dashboard','/en','/en/dashboard']) {
      const row = {variant,route,sha};
      receipts.push(row);
      const context = await browser.newContext({locale:route.startsWith('/en')?'en-US':'es-ES',
        serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Europe/Madrid',viewport:{width:1440,height:940}});
      try {
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.name));
        const response = await page.goto('http://127.0.0.1:' + port + route, {waitUntil:'load',timeout:120_000});
        assert.equal(response.status(),200);
        row.result = await capture(page,route,sha);
        assert.deepEqual(errors, [], 'Browser emitted runtime errors');
      } catch (error) {
        row.error = String(error.message).split('\n')[0].slice(0,240);
      } finally { await context.close(); }
    }
  }
  for (const [variant,port] of [['baseline',31903],['candidate',31902]]) {
    for (const locale of ['es','en']) {
      const context = await browser.newContext({locale:locale==='en'?'en-US':'es-ES',timezoneId:'Europe/Madrid',serviceWorkers:'block'});
      try { transitions.push(...await cycle(context,variant,port,locale)); } finally { await context.close(); }
    }
  }
  assert.deepEqual(axeReceipts.flatMap(row=>row.contrast.filter(n=>!n.pass || n.pixels<2).map(n=>({path:row.path,...n}))),[], 'Every incomplete contrast target needs a rendered measurement');
  assert.deepEqual(axeReceipts.filter(row=>!row.passCount || row.violations.length).map(row=>[row.path,row.scope,row.violations]),[]);
  assert.deepEqual(transitions.filter(r => r.error).map(r=>[r.variant,r.locale,r.phase,r.error]),[]);
  for (const t of transitions.filter(r=>r.variant==='candidate')) {
    const {axe:currentAudit,...current}=t.result;
    const {axe:frozenAudit,...frozen}=transitions.find(r=>r.variant==='baseline' && r.locale===t.locale && r.phase===t.phase).result;
    assert.ok(currentAudit.passCount && frozenAudit.passCount);
    assert.deepEqual(current,frozen);
  }
  assert.deepEqual(receipts.filter(r => r.error).map(r => [r.variant,r.route,r.error]), []);
  for (const row of receipts.filter(r => r.variant === 'candidate')) {
    const old=receipts.find(r => r.variant === 'baseline' && r.route === row.route).result;
    function financial(result) {
      const {axe,ofr,observations,...numbers}=result;
      assert.ok(axe.passCount);
      if (!ofr) return numbers;
      const {axe:expandedAudit,...details}=ofr;
      assert.ok(expandedAudit.passCount);
      return {...numbers,ofr:details,observations};
    }
    const current=financial(row.result), frozen=financial(old);
    if (row.route.endsWith('/dashboard')) {
      const {'cboe-vx':vx,...common}=current.observations;
      assert.equal(Object.hasOwn(frozen.observations,'cboe-vx'),false);
      assert.ok(vx);
      current.observations=common;
    }
    assert.deepEqual(current,frozen,row.route);
  }
  for (const variant of ['baseline','candidate']) {
    const dashboards = receipts.filter(row=>row.variant === variant && row.route.endsWith('/dashboard'));
    assert.deepEqual(dashboards[0].result.observations, dashboards[1].result.observations);
    assert.equal(dashboards[0].result.ofr.sha256, dashboards[1].result.ofr.sha256);
  }
} finally {
  await writeFile(output,JSON.stringify({engine,version:browser.version(),receipts,transitions,axeReceipts},null,2));
  await browser.close();
}
