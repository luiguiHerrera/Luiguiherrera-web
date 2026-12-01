import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { splitStatement, statement } from './portfolio-fragility-browser-integrity.mjs';

// Called only by the step that started the previous immutable commit on 3172.
const previous = 'ff0debce14b70ddac0e4482b93bb2ba02e5ee55f';
assert.equal(process.env.PFL_BEFORE_SHA, previous);
const directory = resolve(process.env.PFL_REPORT_DIR, 'before-ff0debc');
await mkdir(directory, { recursive:true });
const requireTool = createRequire(resolve(process.env.PFL_TOOLS, 'package.json'));
const browser = await requireTool('playwright').chromium.launch();
const runs = [];
try {
  for (const [locale, path] of [['es','/fragilidad-de-portafolio'],['en','/en/portfolio-fragility']]) {
    const page = await browser.newPage({viewport:{width:1440,height:900}, reducedMotion:'reduce'});
    try {
      const response = await page.goto('http://127.0.0.1:3172' + path);
      assert.equal(response.status(), 200);
      await page.locator('[data-pfl-entry-mode="broker"]').click();
      const intake = page.locator('[data-pfl-intake="broker"]');
      const nav = intake.locator('[data-pfl-reconciliation]');
      const review = intake.locator('[data-pfl-review]');
      const upload = async (text, name) => {
        await intake.locator('input[type="file"]').setInputFiles({name, mimeType:'text/csv', buffer:Buffer.from(text)});
        await intake.getByText(name, {exact:false}).first().waitFor();
        await nav.waitFor();
      };
      const split = splitStatement();
      await upload(split, 'class-offset-SYNTHETIC.csv');
      assert.equal(await nav.getAttribute('data-status'), 'RECONCILED');
      assert.equal(await nav.locator('[data-concept="difference"] td').getAttribute('data-value'),'0');
      assert.equal(await nav.locator('[data-concept="declared"] td').getAttribute('data-value'),'1100');
      assert.equal(await nav.locator('[data-pfl-class-controls]').count(), 0);
      await nav.screenshot({path:`${directory}/${locale}-1440-class-offset.png`});
      await review.click();
      await page.locator('#pfl-preview').waitFor();
      await intake.locator('[data-pfl-intake-cancel]').click();
      const yen = statement('SYNTHETICJPY', [], '351', '301').replaceAll('USD','JPY')
        .replace(',2,1,10,100,200,', ',3,1,80,100.20,301,');
      await upload(yen, 'yen-100.20-SYNTHETIC.csv');
      assert.equal(await nav.getAttribute('data-status'), 'RECONCILED');
      if (await review.isEnabled()) await review.click();
      assert.equal(await page.locator('#pfl-preview').count(), 0);
      await intake.screenshot({path:`${directory}/${locale}-1440-yen-valuation.png`});
      const sha256 = value => createHash('sha256').update(value).digest('hex');
      runs.push({locale, classScenario:{sha256:sha256(split),status:'RECONCILED',declared:1100,difference:0,reviewAccepted:true},
        yenScenario:{sha256:sha256(yen),quantity:'3',price:'100.20',declared:'301',status:'RECONCILED',reviewAccepted:false}});
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
await writeFile(`${directory}/reproductions.json`, JSON.stringify({sourceCommit:previous, verificationCommit:process.env.GITHUB_SHA,runs},null,2));
