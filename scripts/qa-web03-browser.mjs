// All financial providers are offline. Real Next rendering, hydration and local API handlers are exercised.
import assert from 'node:assert/strict';
import {launchLoopbackBrowser} from './qa-dashboard-loopback.mjs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {existsSync} from 'node:fs';
import {mkdtemp, mkdir, open, readFile, rm, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';

const [toolsRoot, engine, output] = process.argv.slice(2);
assert.ok(toolsRoot && output && ['chromium','firefox','webkit'].includes(engine), 'Pass a Playwright install directory, engine and JSON output file.');
const root = fileURLToPath(new URL('../', import.meta.url));
for (const name of ['.env', '.env.local', '.env.production', '.env.production.local']) {
  assert.ok(!existsSync(path.join(root, name)), 'Run in a clean checkout without local secrets.');
}
const browserType = createRequire(path.resolve(toolsRoot, 'package.json'))('playwright')[engine];
const socket = createServer();
socket.listen(0, '127.0.0.1');
await once(socket, 'listening');
const {port} = socket.address();
await new Promise(resolve => socket.close(resolve));
const origin = 'http://127.0.0.1:' + port;
const scratch = await mkdtemp(path.join(tmpdir(), 'web03-browser-'));
const trace = path.join(scratch, 'blocked-hosts.jsonl');
await writeFile(trace, '');
const log = await open(path.join(scratch,'server.log'),'w');
const server = spawn(process.execPath, ['--import', new URL('./qa-web03-offline.mjs', import.meta.url).href,
  createRequire(import.meta.url).resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)],
{cwd:root,env:{
  PATH:process.env.PATH, NODE_ENV:'production', VERCEL_ENV:'preview', NEXT_TELEMETRY_DISABLED:'1',
  STAT_LEVELS_LIVE_DATA:'false', WEB03_QA_NETWORK_TRACE:trace, CRON_SECRET:'web03-local-fixture',
  ALPHA_VANTAGE_API_KEY:'synthetic-preview-key',
},stdio:['ignore',log.fd,log.fd]});
const stopped = once(server,'exit');
const details = {engine, transport:'all server-side external fetches and outbound Node sockets denied',
  checks:[], testedRoutes:[], privateCronPreviewStatus:{}, blockedHosts:[], errors:[]};
let browser;
try {
  let ready=false;
  for (let i=0; i<120 && !ready; i++) {
    if (server.exitCode !== null) throw Error('Local test server exited before becoming ready');
    try { ready=(await fetch(origin+'/robots.txt')).ok; } catch { /* Start-up. */ }
    if (!ready) await delay(500);
  }
  assert.ok(ready, 'Local preview server is ready');
  const evidenceDirectory=path.dirname(path.resolve(output));
  await mkdir(evidenceDirectory,{recursive:true});
  browser = await launchLoopbackBrowser(browserType);
  const context = await browser.newContext({serviceWorkers:'block'});
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin===origin || url.protocol==='data:' ? route.continue() : route.abort();
  });
  const errors=[];
  let firstLocaleSector;
  for (const locale of ['es','en']) {
    const page=await context.newPage();
    page.on('pageerror',err=>errors.push(err.name));
    const prefix=locale==='en'?'/en':'';
    const home=await page.goto(origin+(prefix||'/'),{waitUntil:'domcontentloaded',timeout:150000});
    assert.equal(home.status(),200);
    details.testedRoutes.push(prefix||'/');
    const dashboard=prefix+'/dashboard';
    const link=page.locator('[data-home-dashboard-preview]').locator('a[href="'+dashboard+'"]').first();
    await Promise.all([page.waitForURL(u=>u.pathname===dashboard),link.click()]);
    assert.equal(await page.locator('html').getAttribute('lang'),locale);
    details.testedRoutes.push(dashboard);
    const encoded=await page.locator('[data-operations-observations]').getAttribute('data-operations-observations');
    const projection=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'));
    assert.equal(projection.locale,locale);
    const sector=projection.observations['sector-models'];
    assert.equal(sector.date,'2026-11-25','The visible economic date must reach the independent observer.');
    assert.match(sector.hash,/^[a-f0-9]{64}$/);
    if(firstLocaleSector) assert.deepEqual(sector,firstLocaleSector);
    firstLocaleSector=sector;
    const visibleDate=new Intl.DateTimeFormat(locale==='es'?'es-ES':'en-US',
      {timeZone:'UTC',day:'numeric',month:'short',year:'numeric'}).format(new Date(sector.date+'T00:00:00Z'));
    const overview=page.locator('[data-overview-item="ewma-garch"]');
    assert.equal(await overview.getByText(visibleDate,{exact:true}).count(),2);
    const section=page.locator('details[data-dashboard-section="vix"]');
    if (!await section.evaluate(el=>el.open)) await section.locator(':scope > summary').press('Enter');
    const panel=page.locator('[data-quant-risk-module]');
    await panel.waitFor({state:'visible'});
    const values=[];
    for (const key of ['ewma','garch']) {
      const row=panel.locator('[data-quant-primary-metric="'+key+'"]');
      assert.equal(await row.getAttribute('data-available'),'true');
      values.push(Number((await row.locator('p').nth(1).innerText()).replace(',','.').match(/[\d.]+/)[0]));
    }
    const status=await panel.locator('[data-quant-status]').innerText();
    assert.match(status,/retained|conservado/i);
    assert.deepEqual(values,[18.4,17.5]);
    assert.deepEqual(values,sector.values.map(n=>Number(n.toFixed(1))));
    const toggle=panel.locator('[data-context-toggle] button').first();
    await toggle.press('Enter');
    assert.equal(await toggle.getAttribute('aria-expanded'),'true');
    const screenshot=engine==='chromium' ? 'dashboard-risk-'+locale+'.png' : null;
    if(screenshot) await overview.screenshot({path:path.join(evidenceDirectory,screenshot)});
    details.checks.push({locale,status,visibleAnnualizedPercent:values,economicDate:sector.date,visibleDate,editionHash:sector.hash,expanded:true,screenshot});
    await page.close();
  }
  for(const name of ['risk','capital-flows','ofr-fsi','mcclellan']) {
    const request = await context.request.get(origin+'/api/cron/'+name,{headers:{authorization:'Bearer web03-local-fixture','user-agent':'vercel-cron/1.0'}});
    assert.equal(request.status(),403,'A preview must reject the producer before contacting a source: '+name);
    assert.match(request.headers()['cache-control'],/no-store/);
    details.privateCronPreviewStatus[name]=request.status();
  }
  details.blockedHosts=(await readFile(trace,'utf8')).trim().split('\n').filter(Boolean).map(s=>JSON.parse(s).blockedHost);
  assert.ok(!details.blockedHosts.some(host=>host==='alphavantage.co'||host.endsWith('.alphavantage.co')), 'Preview attempted to spend the production Alpha quota.');
  assert.deepEqual(errors,[]);
  await context.close();
} catch (error) {
  const reason=String(error).split('\n')[0].replaceAll(root,'<checkout>').replaceAll(scratch,'<scratch>').slice(0,240);
  details.errors.push(reason);
  throw new Error(reason);
} finally {
  if(browser) await browser.close();
  if(server.exitCode===null && server.signalCode===null) server.kill();
  await stopped;
  await log.close();
  await mkdir(path.dirname(path.resolve(output)),{recursive:true});
  await writeFile(output,JSON.stringify(details,null,2)+'\n');
  await rm(scratch,{recursive:true,force:true});
}
