import { financialHistoryJourneys } from './candidate/scripts/portfolio-fragility-browser-history.mjs';
import { publicFxJourney } from './candidate/scripts/portfolio-fragility-browser-public-fx.mjs';
import { createRequire } from 'node:module';
import { mkdir, readFile,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(resolve(process.env.RUNNER_TEMP,'tools/package.json'));
const browser=await require('playwright').chromium.launch();
const output=resolve(process.env.RUNNER_TEMP,'artifacts'); await mkdir(output,{recursive:true});
const name=process.argv[2];
const entry={financialHistoryJourneys,publicFxJourney}[name];
const page=await browser.newPage({viewport:{width:390,height:900}});page.setDefaultTimeout(7500);
const exportCsv=async(page,table,which,synthetic=false)=>{
  const wait=page.waitForEvent('download');await table.getByRole('button',{name:/Download CSV|Descargar CSV/i}).click(); const d=await wait;
  assert.equal(d.suggestedFilename(),which+(synthetic?'-SYNTHETIC':'')+'.csv');return readFile(await d.path(),'utf8');
};
try {
 await page.goto('http://127.0.0.1:3171/en/portfolio-fragility');await page.evaluate(require('axe-core').source);
 const audit=await entry(page,{locale:'en',exportCsv,capturePrefix:output+'/'+name});console.log(JSON.stringify(audit));
 assert.ok([audit].flat().every(a=>a.violations.length===0));
} catch(e) {await page.screenshot({path:output+'/'+name+'-failure.png'});await writeFile(output+'/'+name+'.txt',await page.locator('[data-pfl-locale]').innerText()); throw e;} finally {await browser.close();}
