import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {inspectOnce, productionSha, readLanguage} from './qa-dashboard-release.mjs';

const sha = 'a'.repeat(40), market = 'b'.repeat(64);
const event = {
  repository:{full_name:'luiguiHerrera/Luiguiherrera-web'},
  deployment:{sha,environment:'Production',creator:{login:'vercel[bot]'}},
  deployment_status:{creator:{login:'vercel[bot]'},state:'success',
    environment_url:'https://luiguiherrera-d2ulac2wi-luigui-herrera-s-projects.vercel.app'},
};
const lengths = {sp500:1, gold:1, btc:1, eth:1, ewj:1, 'ofr-fsi':1, mcclellan:2, 'historical-risk':3, 'sector-models':2, 'cboe-vx':2};
const observations = Object.fromEntries(Object.entries(lengths).map(([name,n]) =>
  [name,{date:'2026-11-25', hash:market, values:Array(n).fill(name === 'eth' ? null : 1.25)}]));
function html(locale, dashboard, commit = sha, version = market) {
  const marker = Buffer.from(JSON.stringify({commit,locale,observations})).toString('base64url');
  return '<html lang="' + locale + '"><main data-market-snapshot="' + version + '" ' +
    (dashboard ? 'data-operations-observations="' + marker + '"' : 'data-home-dashboard-preview="true"') + '></main></html>';
}
function page(body) { return new Response(body,{headers:{'Content-Type':'text/html;charset=utf-8'}}); }

test('accept only the real repository, project, Vercel bot, production and a full SHA', () => {
  assert.equal(productionSha(event),sha);
  for (const [object,key,value] of [
    ['repository','full_name','other/repo'], ['deployment','environment','Preview'],
    ['deployment','creator',{login:'example'}], ['deployment_status','state','pending'],
    ['deployment_status','environment_url','https://other-ab1234567-luigui-herrera-s-projects.vercel.app'],
    ['deployment','sha','abc'],
  ]) {
    const changed = structuredClone(event); changed[object][key] = value;
    assert.throws(() => productionSha(changed));
  }
});

test('one claim, four capped GETs, no credentials/cache-busters/redirects and no reads on duplicate', async () => {
  const urls = [], states = [];
  const deps = {latest:()=>states.at(-1), record:(_sha,state)=>states.push(state),
    read:(locale,commit)=>readLanguage(locale,commit,async(url,options)=>{
      assert.equal(options.redirect,'error');
      assert.deepEqual(options.headers,{Accept:'text/html'});
      urls.push(url);
      return page(html(locale,url.endsWith('/dashboard')));
    })};
  assert.equal(await inspectOnce(sha,deps),'verified');
  assert.equal(await inspectOnce(sha,deps),'already verified');
  assert.deepEqual(states,['pending','success']);
  assert.deepEqual(urls.map(url=>new URL(url).pathname),['/','/dashboard','/en','/en/dashboard']);
  assert.ok(urls.every(url=>url.startsWith('https://www.luiguiherrera.com/')));
});

test('failure, interrupted and already-failed receipts never revisit the public alias', async () => {
  const states = [];
  await assert.rejects(inspectOnce(sha,{latest:()=>'',record:(_sha,s)=>states.push(s),read:async()=>{throw Error()}}));
  assert.deepEqual(states,['pending','failure']);
  for (const status of ['pending','failure','error']) {
    await assert.rejects(inspectOnce(sha,{latest:()=>status,record:assert.fail,read:assert.fail}),/prior attempt/);
  }
  await assert.rejects(inspectOnce(sha,{latest:()=>'',record:()=>{throw Error('claim failed')},read:assert.fail}),/claim failed/);
});

test('a 200, stale deployment marker, wrong locale, two market versions and oversized HTML all fail', async () => {
  for (const [home,dashboard] of [
    [html('es',false),'<html lang="es"></html>'],[html('es',false),html('es',true,'c'.repeat(40))],
    [html('en',false),html('es',true)],[html('es',false),html('es',true,sha,'d'.repeat(64))],
    ['x'.repeat(8*1024*1024+1),html('es',true)],
  ]) {
    await assert.rejects(readLanguage('es',sha,async url=>page(url.endsWith('/dashboard')?dashboard:home)));
  }
});

test('intensive command rejects public host, preview host and old public mode before loading Playwright', () => {
  for (const [origin, extra] of [
    ['https://www.luiguiherrera.com',[]], ['https://example.vercel.app',[]], ['http://127.0.0.1:31902',['public']],
  ]) {
    const result = spawnSync(process.execPath,['scripts/qa-web02-dashboard.mjs',origin,'/unused','chromium',...extra],{encoding:'utf8'});
    assert.equal(result.status,1);
    assert.match(result.stderr,/The intensive suite/);
  }
  const audit = readFileSync('.github/workflows/dashboard-audit.yml','utf8');
  assert.doesNotMatch(audit,/https?:\/\/|deployment_status/);
  assert.match(audit,/qa-dashboard-isolate.sh/);
});
