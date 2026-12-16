import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

export const privateAccount = "ACCOUNT_PRIVATE_PFL_772938";
export const privateStatement = "statement-private-ccd82319";
export const privateSourceReference = "SRC-PRIVATE-PFL-052902";
export const privateIndexValue = "917243.6327";
const accountTable = '[data-pfl-table="pfl-account-performance"]';
const review = '[data-pfl-review]';

function parseCsv(text) {
  const rows = [];
  let row = [], value = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === "," && !quoted) {
      row.push(value); value = "";
    } else if (ch === "\n" && !quoted) {
      row.push(value.replace(/\r$/, "")); rows.push(row); row = []; value = "";
    } else value += ch;
  }
  assert.equal(quoted, false, "unterminated CSV field");
  if (value || row.length) { row.push(value.replace(/\r$/, "")); rows.push(row); }
  return rows;
}

export function records(text) {
  const [header, ...data] = parseCsv(text);
  assert.ok(data.length, "export has no rows");
  assert.equal(new Set(header).size, header.length, "duplicate CSV headings");
  return data.map(row => {
    assert.equal(row.length, header.length, "non-rectangular CSV");
    return Object.fromEntries(header.map((key,i) => [key, row[i]]));
  });
}

export async function observePrivacy(page, tokens, origin) {
  const findings = [];
  const needles = tokens.flatMap(token => [token, Buffer.from(token).toString("base64"), encodeURIComponent(token)]);
  const leak = (surface, content) => {
    if (needles.some(needle => String(content).includes(needle))) findings.push(surface);
  };
  page.context().on("request", request => {
    const url = new URL(request.url());
    if (!["http:", "https:"].includes(url.protocol)) return;
    if (url.origin !== new URL(origin).origin) findings.push("external HTTP origin: " + url.origin);
    if ([...url.searchParams.keys()].some(key=>/^(?:ticker|symbol|asset|holding|weight|quantity|position|account|isin|conid|ledger|statement|balance|fx_rate)$/i.test(key))) findings.push("portfolio query parameter");
    if (/\bAAPL\b/i.test([url.pathname,...url.searchParams.values()].join(' '))) findings.push("private holding in HTTP destination");
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) findings.push("HTTP " + request.method());
    leak("HTTP URL", request.url());
    leak("HTTP headers", JSON.stringify(request.headers()));
    leak("HTTP body", request.postDataBuffer()?.toString("utf8") ?? "");
  });
  page.on("console", message => leak("console", message.text()));
  page.on("websocket", socket => {
    findings.push("WebSocket opened");
    socket.on("framesent", frame => leak("WebSocket frame", frame.payload));
  });
  // Observe transient storage writes too, including a write followed immediately
  // by a delete. Only the name of the affected API is sent to the test process.
  const context = page.context();
  await context.exposeBinding("reportPflPrivateWrite", (_, surface) => findings.push(String(surface)));
  await context.addInitScript(testTokens => {
    const observe = (type,args) => {
      let text;
      try { text=JSON.stringify(args); } catch { return; }
      if (testTokens.some(token=>text?.includes(token))) void window.reportPflPrivateWrite(type);
    };
    function monitor(proto,name) {
      const original=proto?.[name];
      if (typeof original !== "function") return;
      proto[name]=function(...args) {
        observe(name,args);
        return Reflect.apply(original,this,args);
      };
    }
    monitor(globalThis.Storage?.prototype,"setItem");
    monitor(globalThis.IDBObjectStore?.prototype,"put");
    monitor(globalThis.IDBObjectStore?.prototype,"add");
    monitor(globalThis.IDBFactory?.prototype,"open");
    monitor(globalThis.CacheStorage?.prototype,"open");
    monitor(globalThis.Cache?.prototype,"add");
    monitor(globalThis.Cache?.prototype,"put");
    // A project holding can leak even when a temporary cookie or an origin-private
    // file is removed before the final storage snapshot. The application has no
    // legitimate file writes here (CSV downloads use a user-initiated blob URL).
    const cookie = Object.getOwnPropertyDescriptor(Document.prototype,"cookie");
    if (cookie?.set && cookie.configurable) {
      Object.defineProperty(Document.prototype,"cookie",{...cookie,set(value){
        observe("cookie",[value]);
        cookie.set.call(this,value);
      }});
    }
    const directory = globalThis.FileSystemDirectoryHandle?.prototype;
    for (const name of ["getFileHandle","getDirectoryHandle"]) {
      const original=directory?.[name];
      if (typeof original !== "function") continue;
      directory[name]=function(entry, options) {
        if (options?.create) void window.reportPflPrivateWrite("persistent filesystem creation");
        return Reflect.apply(original,this,arguments);
      };
    }
    const writable=globalThis.FileSystemFileHandle?.prototype;
    const create=writable?.createWritable;
    if (typeof create === "function") {
      writable.createWritable=function(...args) {
        void window.reportPflPrivateWrite("persistent filesystem write");
        return Reflect.apply(create,this,args);
      };
    }
    monitor(globalThis.History?.prototype,"pushState");
    monitor(globalThis.History?.prototype,"replaceState");
  },needles);
  return findings;
}

export async function persistence(context, page) {
  const storage = await page.evaluate(async () => ({
    local: Object.entries(localStorage).sort(),
    session: Object.entries(sessionStorage).sort(),
    databases: (await indexedDB.databases?.() ?? []).map(db => [db.name, db.version]).sort(),
    caches: "caches" in globalThis ? (await caches.keys()).sort() : [],
    serviceWorkers: "serviceWorker" in navigator
      ? (await navigator.serviceWorker.getRegistrations()).map(reg => reg.scope).sort() : [],
  }));
  return {...storage, cookies: (await context.cookies()).map(c => [c.domain,c.path,c.name,c.value]).sort()};
}

export async function auditPanel(page, id) {
  return page.evaluate(async name => {
    const audit = await window.axe.run("[data-pfl-locale]", {runOnly:["wcag2a","wcag2aa","wcag21a","wcag21aa"]});
    return {id:name, passed:audit.passes.length, violations:audit.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))};
  }, id);
}

export async function fillFields(row, values) {
  for (const [field, value] of Object.entries(values)) {
    const control = row.locator('[data-field="' + field + '"]');
    if (field === "kind") await control.selectOption(value);
    else await control.fill(value);
  }
}

export function statement(marker, extra = [], nav = "250", stock = "200") {
  return [
    "Statement,Header,Field Name,Field Value",
    'Statement,Data,Period,"November 1, 2026 - November 27, 2026"',
    "Account Information,Header,Field Name,Field Value",
    "Account Information,Data,Account," + privateAccount,
    "Account Information,Data,Base Currency,USD",
    "Net Asset Value,Header,Asset Class,Prior Total,Current Total",
    "Net Asset Value,Data,Cash,50,50",
    "Net Asset Value,Data,Stock,150," + stock,
    "Net Asset Value,Data,Total,200," + nav,
    "Net Asset Value,Header,Time Weighted Rate of Return",
    "Net Asset Value,Data,-1.25%",
    "Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Close Price,Value,Conid,Listing Exch",
    "Open Positions,Data,Summary,Stocks,USD," + marker + ",2,1,10,100,200,19283746,NYSE",
    "Cash Report,Header,Currency Summary,Currency,Total",
    "Cash Report,Data,Ending Cash,USD,50",
    ...extra,
  ].join("\r\n");
}

async function brokerFile(scope, text, fileName) {
  await scope.locator('input[type="file"]').setInputFiles({ name:fileName, mimeType:"text/csv", buffer:Buffer.from(text) });
  await scope.getByText(fileName, {exact:false}).first().waitFor();
}

async function verifyNoPreview(scope, page) {
  const button = scope.locator(review);
  if (await button.isEnabled()) await button.click();
  assert.equal(await page.locator("#pfl-preview:visible").count(), 0, "incomplete capital accepted");
}

async function valueAt(reconciliation, concept) {
  const row = reconciliation.locator('[data-concept="' + concept + '"]');
  await row.waitFor();
  const raw = await row.locator("td").getAttribute("data-value");
  if (raw !== null && raw !== "") return Number(raw);
  const cell = row.locator("td").last();
  const text = (await cell.innerText()).replace(/\s/g,"").replace(/[^\d.,-]/g,"").replace(",",".");
  assert.match(text, /^-?\d+(?:\.\d+)?$/, concept);
  return Number(text);
}

async function exportedRecordSet(page,button,filename) {
  const wait=page.waitForEvent("download");
  await button.click();
  const download=await wait;
  assert.equal(download.suggestedFilename(),filename);
  return records(await readFile(await download.path(),"utf8"));
}

export async function brokerGates(page, marker) {
  const scope = page.locator('[data-pfl-intake="broker"]');
  const nav = scope.locator("[data-pfl-reconciliation]");
  const unresolved = [
    "Cash Report,Data,Ending Cash,EUR,bad-value",
    "Open Positions,Data,UnknownDiscriminator,Stocks,USD,EXPOSURE-PENDING,1,1,20,20,20,66992233,NYSE",
  ];
  const badName = privateStatement + "-SYNTHETIC.csv";
  await brokerFile(scope, statement(marker,unresolved),badName);
  const register = scope.locator("[data-pfl-row-register]");
  const pendingRows = register.locator("[data-line][data-status]");
  // The two economic source lines must each be present even if they have no usable numerical value.
  const numbers = [statement(marker).split(/\r?\n/).length+1, statement(marker).split(/\r?\n/).length+2];
  const rawLines = await pendingRows.evaluateAll(rows => rows.map(row => [Number(row.dataset.line),row.dataset.status]));
  for (const number of numbers) assert.ok(rawLines.some(([line])=>line===number), "lost source line " + number + ": " + JSON.stringify(rawLines));
  for (const number of numbers) assert.equal(rawLines.find(([line])=>line===number)[1],"PENDING");
  assert.notEqual(await nav.getAttribute("data-status"), "RECONCILED");
  await verifyNoPreview(scope,page);
  await register.locator(":scope > summary").click();
  const rows=await exportedRecordSet(page,scope.locator("[data-pfl-register-export]"),"pfl-row-register-SYNTHETIC.csv");
  const sourceHash=createHash("sha256").update(statement(marker,unresolved)).digest("hex");
  assert.ok(rows.every(r=>JSON.parse(r.pfl_provenance).source_sha256===sourceHash));
  assert.deepEqual(rows.filter(r=>r.pending_snapshot==="YES").map(r=>Number(r.row)),numbers);
  assert.ok(rows.some(r=>r.original_fields.includes("bad-value") && r.original_status==="PENDING"));
  assert.ok(rows.some(r=>r.instrument_identity && JSON.parse(r.instrument_identity).conid==="19283746"));
  await register.locator(":scope > summary").click();
  const partial = scope.locator("[data-pfl-partial-analysis]");
  await partial.check();
  await scope.locator(review).click();
  await page.locator("#pfl-preview").waitFor();
  await page.locator('[data-pfl-locale]').getByRole("button",{name:/Analyze shown weights|Analizar.*pesos/i}).click();
  const pie=page.locator('[data-pfl-table="pfl-composition"]');
  await page.locator('[data-pfl-module="first-insight"]').click();
  await pie.waitFor();
  assert.match(await page.locator('[data-pfl-partial-scope]').innerText(),/250[.,]00 USD/);
  const pnl=page.locator(accountTable);
  assert.equal(await pnl.count(),0,"partial composition claimed full account performance");
  const failures = await auditPanel(page,"broker-partial");

  await brokerFile(scope,statement(marker,[],"270"),"nav-difference.csv");
  assert.equal(await nav.getAttribute("data-status"),"DIFFERENCE");
  assert.equal(await valueAt(nav,"reconstructed"),250);
  assert.equal(await valueAt(nav,"declared"),270);
  assert.equal(Math.abs(await valueAt(nav,"difference")),20);
  const items=await exportedRecordSet(page,scope.locator("[data-pfl-nav-export]"),"pfl-nav-reconciliation.csv");
  assert.equal(Number(items.find(r=>r.concept==="declared").value),270);
  assert.equal(Number(items.find(r=>r.concept==="difference").value),20);
  assert.ok(Math.abs(Number(items.find(r=>r.concept==="relative").value)-20/270)<1e-14);
  const tolerance=Number(items.find(r=>r.concept==="tolerance").value);
  assert.ok(tolerance>0 && tolerance<.1);
  assert.equal(await partial.isChecked(),false,"partial acknowledgement survived replacement");
  await verifyNoPreview(scope,page);

  await scope.locator("[data-pfl-intake-cancel]").click();
  assert.equal(await scope.getByText("nav-difference.csv", {exact:false}).count(),0);
  assert.equal(await scope.locator("[data-pfl-reconciliation]").count(),0,"cancel retained old financial evidence");
  const sameSymbol=statement(marker,["Open Positions,Data,Summary,Stocks,USD,"+marker+",3,1,25,30,90,565656,ARCA"],"340","290");
  await brokerFile(scope,sameSymbol,"dual-listing.csv");
  assert.equal(await nav.getAttribute("data-status"),"RECONCILED");
  await scope.locator(review).click();
  const preview=page.locator("#pfl-preview");
  await preview.waitFor();
  assert.match(await preview.innerText(),/IBKR\.19283746/);
  assert.match(await preview.innerText(),/IBKR\.565656/);
  await scope.locator("[data-pfl-intake-cancel]").click();
  const future=statement(marker).replace("November 27, 2026", "November 27, "+String(new Date().getUTCFullYear()+10));
  await brokerFile(scope,future,"future-cut.csv");
  await scope.locator('[data-pfl-future-date]').waitFor();
  await verifyNoPreview(scope,page);
  await scope.locator("[data-pfl-intake-cancel]").click();
  return failures;
}

export async function manualLayout(scope, width) {
  if (width > 768) return;
  const outside=await scope.locator('input:not([type=hidden]),select,button').evaluateAll(nodes=>nodes.filter(n=>{
    const rect=n.getBoundingClientRect();
    return rect.width && (rect.left< -1 || rect.right>innerWidth+1);
  }).map(n=>n.getAttribute('aria-label')||n.id||n.tagName));
  assert.deepEqual(outside,[],"manual entry requires horizontal navigation");
}

export async function exerciseGeneric(page, marker) {
  const scope=page.locator('[data-pfl-intake="broker"]');
  const contents=[
    'Instrument ID;Quantity;Market price;Currency;Date',
    [marker,2,'"12,50"',"EUR","2026-11-27"].join(";")
  ].join("\r\n");
  await brokerFile(scope,contents,privateStatement+"-generic.csv");
  // Deliberately nonstandard symbol header: assigning the column is required.
  await scope.locator('[data-pfl-mapping=asset]').selectOption("0");
  await scope.locator('[data-pfl-map-decimal]').selectOption("comma");
  await scope.locator('[data-pfl-interpret-columns]').click();
  assert.equal(await scope.locator('[data-pfl-as-of]').inputValue(),"2026-11-27");
  await scope.locator('[data-pfl-reporting]').fill("USD");
  await scope.locator('[data-pfl-cash-confirmed]').check();
  await scope.locator('[data-pfl-fx=EUR]').fill("1.2");
  const nav = scope.locator('[data-pfl-reconciliation]');
  assert.equal(await nav.getAttribute("data-status"),"NAV_UNAVAILABLE");
  await verifyNoPreview(scope,page);
  await scope.locator('[data-pfl-no-nav]').check();
  await scope.locator(review).click();
  const preview=page.locator("#pfl-preview");
  await preview.waitFor();
  assert.match(await preview.innerText(),/30/);
  const audit = await auditPanel(page,"generic-fx-review");
  await scope.locator('[data-pfl-intake-cancel]').click();
  assert.equal(await preview.count(),0);
  return audit;
}

export async function exerciseSimple(page,manual,marker,width) {
  const rows=manual.locator('[data-pfl-simple-row]');
  await rows.first().waitFor();
  await manual.locator('[data-pfl-as-of]').fill("2026-11-27");
  await manual.locator('[data-pfl-reporting]').fill("USD");
  // The missing field is intentionally different on the two purchases.
  await fillFields(rows.nth(0),{asset:marker,date:"2026-11-01",amount:"200",price:"100",currency:"USD"});
  await manual.locator('[data-pfl-add-purchase]').click();
  await fillFields(rows.nth(1),{asset:marker,date:"2026-11-02",price:"50",quantity:"2",currency:"USD"});
  const mark=manual.locator('[data-pfl-mark-row]').first();
  await mark.locator('[data-field=price]').fill("80");
  await manual.locator('[data-pfl-add-cash]').click();
  await manual.locator('[data-pfl-simple-cash]').fill("50");
  await manual.locator('[data-pfl-cash-confirmed]').check();
  await verifyNoPreview(manual,page);
  await manual.locator('[data-pfl-same-instruments]').check();
  await manualLayout(manual,width);
  await manual.locator(review).click();
  await page.locator("#pfl-preview").waitFor();
  assert.match(await page.locator("#pfl-preview").innerText(),/370/,"cost was substituted for market value");
  await page.locator('[data-pfl-locale]').getByRole("button",{name:/Analyze shown weights|Analizar.*pesos/i}).click();
  assert.equal(await page.locator(accountTable).count(),0,"incomplete purchase history claimed a TWR");
  return auditPanel(page,"manual-simple");
}

export async function exerciseInterrupted(page, manual, exportCsv) {
  const operations=manual.locator('[data-pfl-op-row]');
  const buy=operations.nth(1);
  // Invest all initial capital. A later deposit cannot repair the uncovered
  // negative trade-date cash generated by the first trial purchase.
  await fillFields(buy,{price:"100",quantity:"20",fee:"0"});
  await manual.locator('[data-pfl-add-operation]').click();
  await fillFields(operations.nth(2),{kind:"deposit",date:"2026-11-06",amount:"1000",currency:"USD",fee:"0"});
  const reviewBtn=manual.locator(review);
  if(await reviewBtn.isEnabled()) await reviewBtn.click();
  assert.equal(await page.locator("#pfl-preview").count(),0,"intermediate cash shortfall disappeared after new funding");
  // Restoring the purchase to exactly 1000 creates a non-financed ledger.
  // With no cash left, a pre-flow whole-account loss to zero is possible.
  await fillFields(buy,{quantity:"10"});
  await manual.locator('[data-pfl-mark-row]').first().locator('[data-field=price]').fill("100");
  await manual.locator(review).click();
  await page.locator("#pfl-preview").waitFor();
  await page.locator('[data-pfl-locale]').getByRole('button',{name:/Analyze shown weights|Analizar.*pesos/i}).click();
  const account=page.locator("[data-pfl-account-performance]");
  await account.locator("summary").click();
  await account.getByRole("textbox").first().fill("0");
  const table=account.locator(accountTable);
  const twr=table.locator('tbody tr').filter({hasText:/TWR/});
  assert.equal(await twr.locator('td[data-unavailable]').count(),1,"pre-flow NAV zero produced a spurious linked TWR");
  const data=records(await exportCsv(page,table,"pfl-account-performance"));
  const row=data.find(record=>Object.values(record).some(v=>v.includes("TWR") && /reconstr/i.test(v)));
  assert.ok(row);
  assert.equal(Object.values(row)[1],"","TWR unavailable must be blank in export");
  const periods=account.locator('[data-pfl-table=pfl-account-periods]');
  assert.equal(await periods.locator("tbody tr").count(),2,"independent periods were lost");
  const periodData=records(await exportCsv(page,periods,"pfl-account-periods"));
  assert.deepEqual(periodData.map(row=>Object.values(row).slice(0,3)),[
    ["2026-11-01","2026-11-06","-100"],["2026-11-06","2026-11-27","100"],
  ]);
  return auditPanel(page,"twr-interrupted");
}

export async function exerciseCatalog(page) {
  const catalog=page.locator("[data-pfl-catalog]");
  await catalog.locator("summary").click();
  const rows=catalog.locator("[data-pfl-catalog-id]");
  const entries=await rows.evaluateAll(nodes => nodes.map(n=>[n.dataset.pflCatalogId,n.dataset.pflCatalogState]));
  assert.equal(entries.length,9,JSON.stringify(entries));
  for (const ticker of ["SPY","QQQ","TLT","GLD","EWJ","FXI","BTC","ETH","CASH"]) {
    const match=entries.find(([id])=>id===ticker || id.startsWith(ticker+".") || id.startsWith(ticker+"-"));
    assert.ok(match,ticker + " missing from source catalog " + JSON.stringify(entries));
    assert.ok(match[1],ticker + " missing admission status");
  }
  for(const asset of ["BTC","ETH"]) {
    const row=entries.find(([id])=>id.startsWith(asset));
    assert.equal(row[1],"CALENDAR_AND_LICENSE_BLOCKED");
  }
  const result=await auditPanel(page,"history-catalog");
  await catalog.locator("summary").click();
  return result;
}


export async function exerciseOpening(page,marker,exportCsv) {
  await page.locator('[data-pfl-entry-mode="manual"]').click();
  const manual=page.locator('[data-pfl-intake="manual"]');
  await manual.locator('[data-pfl-manual-mode="complete"]').click();
  await manual.locator('[data-pfl-opening-mode="snapshot"]').click();
  await manual.locator('[data-pfl-as-of]').fill("2026-01-30");
  await manual.locator('[data-pfl-reporting]').fill("USD");
  await manual.locator('[data-pfl-opening-date]').fill("2026-01-01");
  await manual.locator('[data-pfl-opening-add-cash]').click();
  await manual.locator('[data-pfl-opening-row] [data-field="quantity"]').fill("200");
  const trades=manual.locator('[data-pfl-op-row]');
  await fillFields(trades.first(),{asset:marker,date:"2026-01-02",price:"100",quantity:"1",currency:"USD",fee:"0"});
  await manual.locator('[data-pfl-add-operation]').click();
  await fillFields(trades.nth(1),{kind:"sell",asset:marker,date:"2026-01-02",price:"110",quantity:"1",currency:"USD",fee:"0"});
  await manual.locator('[data-pfl-same-instruments]').check();
  await manual.locator('[data-pfl-ledger-complete]').check();
  await verifyNoPreview(manual,page);
  await manual.locator('[data-pfl-order-confirmed]').check();
  await manual.locator(review).click();
  await page.locator("#pfl-preview").waitFor();
  await page.locator('[data-pfl-locale]').getByRole("button",{name:/Analyze shown weights|Analizar.*pesos/i}).click();
  const account=page.locator(accountTable);
  const data=records(await exportCsv(page,account,"pfl-account-performance"));
  const twr=data.find(record=>Object.values(record).some(v=>v.includes("TWR") && /reconstr/i.test(v)));
  assert.ok(Math.abs(Number(Object.values(twr)[1])-5)<1e-10);
  assert.ok(data.every(row=>row.pfl_limitations.includes("DOCUMENTED_OPENING")));
  return auditPanel(page,"documented-opening");
}

// Keep a literal statement under test: the browser's parser, class matching,
// valuation gates, and CSV export must all see the same provider rows.
export function splitStatement() {
  return statement('SYNTHETICDEMO')
    .replace(',Stock,150,200', ',Stock,900,900\r\nNet Asset Value,Data,ETF,100,100')
    .replace(',Cash,50,50', ',Cash,100,100')
    .replace(',Total,200,250', ',Total,1100,1100')
    .replace(',2,1,10,100,200,', ',10,1,80,100,1000,')
    .replace('Ending Cash,USD,50', 'Ending Cash,USD,100')
    .replace(privateAccount, 'SYNTHETIC-EXAMPLE');
}

export async function classReconciliation(page, capturePrefix) {
  const scope = page.locator('[data-pfl-intake="broker"]');
  const nav = scope.locator('[data-pfl-reconciliation]');
  const input = splitStatement();
  const evidence = scope.locator('[data-pfl-class-controls]');
  await brokerFile(scope, input, 'class-offset-SYNTHETIC.csv');
  assert.equal(await nav.getAttribute('data-status'), 'DIFFERENCE');
  assert.equal(await valueAt(nav, 'reconstructed'), 1100);
  assert.equal(await valueAt(nav, 'difference'), 0);
  await verifyNoPreview(scope, page);
  const expected = [
    ['Stock', 900, 1000, -100], ['ETF', 100, 0, 100], ['Cash', 100, 100, 0],
  ];
  for (const [label, declared, reconstructed, difference] of expected) {
    const line = input.split(/\r?\n/).findIndex(text => text.startsWith(`Net Asset Value,Data,${label},`)) + 1;
    const row = evidence.locator(`[data-line="${line}"][data-status]`);
    assert.equal(await row.count(), 1, `Missing ${label} NAV control from source row ${line}`);
    assert.match(await row.textContent(), new RegExp(label, 'i'));
    for (const [field, value] of Object.entries({declared, reconstructed, difference})) {
      const raw = await row.locator(`[data-pfl-class-field="${field}"]`).getAttribute('data-value');
      assert.notEqual(raw, null);
      assert.notEqual(raw, '');
      assert.equal(Number(raw), value, `${label} ${field}`);
    }
  }
  const toggle = evidence.locator(':scope > summary');
  if (await toggle.count() && !await evidence.evaluate(node => node.open)) await toggle.press('Enter');
  const saved = page.waitForEvent('download');
  await scope.locator('[data-pfl-class-export]').press('Enter');
  const download = await saved;
  assert.match(download.suggestedFilename(), /SYNTHETIC\.csv$/);
  const csv = await readFile(await download.path(), 'utf8');
  const exported = records(csv);
  for (const [label, declared, reconstructed, difference] of expected) {
    const row = exported.find(record => record.provider_label === label);
    assert.ok(row, `CSV omitted ${label}`);
    assert.equal(row.source_section, 'Net Asset Value');
    assert.equal(row.unit, 'USD');
    assert.equal(Number(row.declared), declared);
    assert.equal(Number(row.reconstructed), reconstructed);
    assert.equal(Number(row.difference), difference);
    assert.equal(Number(row.source_row), input.split(/\r?\n/).findIndex(text => text.startsWith(`Net Asset Value,Data,${label},`)) + 1);
  }
  if (capturePrefix) {
    await writeFile(capturePrefix + '-class-offset-SYNTHETIC.csv', csv);
    await nav.screenshot({path: capturePrefix + '-class-offset.png'});
  }
  const audit = await auditPanel(page, 'nav-class-offset');
  await scope.locator('[data-pfl-partial-analysis]').check();
  await scope.locator(review).click();
  await page.locator('#pfl-preview').waitFor();
  const partialCapital = page.locator('[data-pfl-partial-scope]');
  await page.locator('[data-pfl-locale]').getByRole('button',{name: /Analyze shown weights|Analizar.*pesos/i}).click();
  assert.match(await partialCapital.innerText(), /1[.,\s]?100[.,]00 USD/);
  await scope.locator('[data-pfl-intake-cancel]').click();
  // Repair a missing economic value locally, retaining evidence of the original
  // field. A difference between two complete class subtotals is never auto-repaired.
  const broken = statement('SYNTHETICDEMO').replace('Ending Cash,USD,50', 'Ending Cash,USD,unreadable');
  await brokerFile(scope, broken, 'repair-SYNTHETIC.csv');
  assert.notEqual(await nav.getAttribute('data-status'), 'RECONCILED');
  await verifyNoPreview(scope, page);
  const cash = scope.locator('[data-pfl-mark-row]').filter({hasText: 'CASH.USD'});
  await cash.locator('[data-field="quantity"]').fill('50');
  assert.equal(await nav.getAttribute('data-status'), 'RECONCILED');
  const register = scope.locator('[data-pfl-row-register]');
  await register.locator(':scope > summary').press('Enter');
  const repaired = await exportedRecordSet(page, register.locator('[data-pfl-register-export]'), 'pfl-row-register-SYNTHETIC.csv');
  assert.ok(repaired.some(record => record.original_fields.includes('unreadable') && record.repaired === 'YES' && record.pending_snapshot === 'NO'));
  await scope.locator('[data-pfl-intake-cancel]').click();
  return audit;
}

export async function yenValuations(page, capturePrefix) {
  const scope = page.locator('[data-pfl-intake="broker"]');
  const nav = scope.locator('[data-pfl-reconciliation]');
  function yen(price, value) {
    return statement('SYNTHETICJPY', [], String(50 + value), String(value)).replaceAll('USD','JPY')
      .replace(',2,1,10,100,200,', `,3,1,80,${price},${value},`);
  }
  for (const [price, value, valid] of [['100.20',301,true], ['100.50',302,true], ['100.4999999999999999',302,false]]) {
    await brokerFile(scope, yen(price, value), `yen-${price}-SYNTHETIC.csv`);
    if (valid) {
      assert.equal(await nav.getAttribute('data-status'), 'RECONCILED');
      assert.equal(await valueAt(nav, 'positions'), value);
      await scope.locator(review).click();
      await page.locator('#pfl-preview').waitFor();
      assert.match(await page.locator('#pfl-preview').innerText(), new RegExp(String(value + 50)));
      if (capturePrefix && price === '100.20') await scope.screenshot({path:capturePrefix + '-yen-valuation.png'});
    } else {
      assert.notEqual(await nav.getAttribute('data-status'), 'RECONCILED');
      await verifyNoPreview(scope, page);
    }
    await scope.locator('[data-pfl-intake-cancel]').click();
  }
}

export async function uniqueHistoryForms(page, guidedCount) {
  const history = page.locator('#history-import');
  assert.equal(await history.locator('details[data-pfl-guided-history]').count(), guidedCount, 'guided source panels do not reflect the active history scope');
  assert.equal(await history.locator('[data-pfl-source-receipt]').count(), 1, 'source receipt panel duplicated on re-render');
  for (const id of ['pfl-series-source','pfl-series-file','pfl-series-position','pfl-series-apply']) {
    assert.equal(await page.locator('[id="' + id + '"]').count(), guidedCount, 'duplicate/orphaned form control ' + id);
  }
}

export async function guidedSource(page, {marker, locale, capturePrefix, exportCsv}) {
  await uniqueHistoryForms(page, 1);
  const panel = page.locator('[data-pfl-guided-history]');
  await panel.locator(':scope > summary').press('Enter');
  assert.equal(await panel.locator('#pfl-series-position').inputValue(), marker);
  assert.equal(await panel.locator('#pfl-series-currency').inputValue(), 'USD');
  await panel.locator('#pfl-series-source').fill('PFL test reference');
  await panel.locator('#pfl-series-reference').fill(privateSourceReference);
  await panel.locator('#pfl-series-provider-id').fill('PFL-TEST-INDEX');
  await panel.locator('#pfl-series-calendar').selectOption('WEEKDAYS');
  await panel.locator('#pfl-series-confirm').check();
  await panel.locator('#pfl-series-synthetic').check();
  const apply = panel.locator('#pfl-series-apply');
  const file = panel.locator('#pfl-series-file');
  const paste = panel.locator('#pfl-series-paste');
  await paste.fill('Date,Adj Close\n2024-01-02,100\n2024-01-03,101');
  await apply.press('Enter');
  await panel.locator('[data-pfl-guided-status="basis"]').waitFor();
  assert.equal(await page.locator('[data-pfl-history-identities]').count(), 0);
  const sample = ['Date\tTotal Return Index'];
  for (let days = 0; sample.length <= 91; days++) {
    const date = new Date(Date.UTC(2024, 0, 2 + days));
    if ([0, 6].includes(date.getUTCDay())) continue;
    const level = sample.length === 1 ? privateIndexValue : String(917245 + days + (days % 2 ? 11 : -11));
    sample.push(date.toISOString().slice(0, 10) + '\t' + level);
  }
  sample.push('2026-11-30\t9999999'); // strictly beyond the signed valuation cut
  const text = sample.join('\r\n');
  const sha256 = createHash('sha256').update(text).digest('hex');
  await paste.fill('');
  await file.setInputFiles({name:'index-SYNTHETIC.tsv',mimeType:'text/tab-separated-values',buffer:Buffer.from(text)});
  const id = panel.locator('#pfl-series-conid');
  await id.locator('xpath=ancestor::details[1]/summary').press('Enter');
  await id.fill('999911');
  await apply.press('Enter');
  await panel.locator('[data-pfl-guided-status="identity"]').waitFor();
  await id.fill('19283746');
  // Exercise an actual file and the two-column spreadsheet path across the matrix.
  if (locale === 'en') {
    await file.setInputFiles([]);
    // The browser's textarea normalises line endings when accepting pasted text.
    await paste.fill(text.replaceAll('\r\n','\n'));
  }
  await apply.press('Enter');
  await panel.locator('[data-pfl-guided-status="saved"]').waitFor();
  const row = page.locator(`[data-pfl-registry-row="${marker}"]`);
  assert.match(await row.innerText(),/admitted at cutoff|admitida al corte/i);
  const cashOption = page.locator('[data-pfl-history-map="CASH.USD"] option[value="__NOMINAL__"]');
  assert.match(await cashOption.textContent(), /unremunerated cash|efectivo nominal sin remuneración/i);
  const audit = await auditPanel(page, 'guided-local-history');
  if (capturePrefix) await panel.screenshot({path:capturePrefix + '-guided-local-history.png'});
  await panel.locator(':scope > summary').press('Enter');
  const cash = page.locator('[data-pfl-history-map="CASH.USD"]');
  assert.equal(await cash.inputValue(),'');
  await cash.selectOption('__NOMINAL__');
  await page.locator('#pfl-accept-history-mapping').press('Enter');
  await page.locator('[data-pfl-module="risk"]').press('Enter');
  const risk = page.locator('[data-pfl-table="pfl-risk-contributions"]');
  await risk.waitFor();
  const rows = records(await exportCsv(page, risk, 'pfl-risk-contributions', true));
  const assets = rows.filter(row => [marker, 'CASH.USD'].includes(Object.values(row)[0]));
  assert.ok(assets.every(row => row['PCR (%)'] !== ''), 'risk share unavailable');
  const riskShares = assets.map(row => Number(row['PCR (%)'])).sort((a,b)=>a-b);
  assert.equal(riskShares.length, 2);
  assert.equal(riskShares[0], 0);
  assert.ok(Math.abs(riskShares[1]-100) < 1e-8, 'admitted series and nominal cash failed risk attribution');
  const evidence = JSON.parse(rows[0].pfl_series_evidence);
  assert.equal(evidence.source_inputs.length, 1);
  const input = evidence.source_inputs[0];
  assert.equal(input.input, locale === 'en' ? 'PASTED_UTF8' : 'FILE');
  assert.equal(input.sha256, locale === 'en' ? createHash('sha256').update(text.replaceAll('\r\n','\n')).digest('hex') : sha256);
  assert.equal(input.document, privateSourceReference);
  assert.equal(input.levelField, 'Total Return Index');
  assert.equal(rows[0].pfl_analysis_date, '2026-11-27');
  assert.equal(evidence.excluded_after_cutoff, 1);
  await page.locator('[data-pfl-module="history-import"]').press('Enter');
  return audit;
}

// Prove the privacy probes actually fire. The isolated browser context receives
// a synthetic document and synthetic HTTP replies through routes intercepted by
// Playwright. No probe data reaches the application, its server or a provider.
export async function verifyPrivacyProbes(browser, origin) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const canary = 'PFL_PROBE_ONLY_74385';
  try {
    const detected = await observePrivacy(page, [canary], origin);
    await context.route('**/*', route => route.fulfill({status:200, contentType:'text/html', body:'<!doctype html><title>PFL test probe</title>'}));
    await page.goto(origin + '/test-only-privacy-probe');
    await page.evaluate(async marker => {
      localStorage.setItem('test-only-storage', marker);
      localStorage.removeItem('test-only-storage');
      document.cookie = 'test-only-cookie=' + marker + '; Path=/';
      document.cookie = 'test-only-cookie=; Max-Age=0; Path=/';
      history.replaceState(null, '', '?known-test-probe=' + marker);
      history.replaceState(null, '', location.pathname);
      await fetch(location.pathname, {method:'POST', body:marker});
    }, canary);
    for (const surface of ['setItem', 'cookie', 'replaceState', 'HTTP body', 'HTTP POST']) {
      assert.ok(detected.includes(surface), 'privacy sentinel failed to detect a deliberate write on ' + surface);
    }
    return [...new Set(detected)].sort();
  } finally {
    await context.close();
  }
}

export async function publicHistory(page, {origin, capturePrefix, exportCsv}) {
  const path = '/pfl/etfiq-tri-2026-11-30.json';
  const url = new URL(path, origin).href;
  const load = page.locator('[data-pfl-public-history-load]');
  const section = page.locator('#history-import');
  await page.locator('[data-pfl-module="history-import"]').press('Enter');
  const cutoff = page.locator('#pfl-analysis-date');
  await cutoff.fill('2026-12-01');
  const response = page.waitForResponse(item => new URL(item.url()).pathname === path);
  await load.press('Enter');
  const archive = await response;
  assert.equal(archive.status(), 200);
  assert.equal(archive.url(), url, 'dataset URL must not depend on holdings, weights, dates or account');
  assert.equal(archive.request().method(), 'GET');
  assert.equal(archive.request().postData(), null);
  const headers = await archive.request().allHeaders();
  assert.equal(headers.cookie, undefined);
  assert.equal(headers.authorization, undefined);
  const bytes = await archive.body();
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const repositoryCopy = await readFile(new URL('../public' + path, import.meta.url));
  assert.equal(sha256, createHash('sha256').update(repositoryCopy).digest('hex'), 'deployed bytes differ from the audited pack');
  await section.locator('[data-pfl-public-vintage="eligible"]').waitFor();
  await uniqueHistoryForms(page, 1);
  const confirm = page.locator('#pfl-accept-history-mapping');
  assert.equal(await confirm.isEnabled(), false, 'unconfirmed tickers were bound automatically');
  for (const ticker of ['GLD','TLT']) {
    const select = page.locator(`[data-pfl-history-map="${ticker}"]`);
    assert.equal(await select.inputValue(), '');
    // Inspect the native options directly. Playwright's label retargeting can
    // otherwise report the enclosing select's enabled state for its children.
    const options = await select.locator('option').evaluateAll(nodes => nodes.map(option => ({
      value:option.value, disabled:option.disabled, unavailable:option.matches(':disabled'),
    })));
    assert.deepEqual(options.map(option=>option.value).sort(), ['', 'EWJ','FXI','GLD','SPY','TLT']);
    for (const option of options) {
      const incompatible = option.value !== '' && option.value !== ticker;
      assert.equal(option.disabled, incompatible, `${ticker} / ${option.value} option.disabled`);
      assert.equal(option.unavailable, incompatible, `${ticker} / ${option.value} selectable`);
    }
    await select.selectOption(ticker);
  }
  await confirm.press('Enter');
  await page.locator('[data-pfl-module="risk"]').press('Enter');
  const risk = page.locator('[data-pfl-table="pfl-risk-contributions"]');
  const rows = records(await exportCsv(page, risk, 'pfl-risk-contributions'));
  const riskRows = rows.filter(r => ['GLD','TLT'].includes(Object.values(r)[0]));
  assert.equal(riskRows.length, 2);
  assert.ok(riskRows.every(r => Number(Object.values(r)[2]) > 0 && r.pfl_history_origin === 'PUBLIC_PROVIDER'));
  // Recompute annualized sample volatility directly from the actual delivered
  // native levels. This check is independent of the site's analytic engine.
  const snapshot = JSON.parse(bytes.toString('utf8'));
  for (const row of riskRows) {
    const [ticker, , volatilityPct] = Object.values(row);
    const levels = snapshot.series.find(asset => asset.ticker === ticker).tri.slice(-253);
    const returns = levels.slice(1).map((value, i) => value / levels[i] - 1);
    assert.equal(returns.length, 252);
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const sampleVariance = returns.reduce((a, b) => a + (b - mean) ** 2, 0) / (returns.length - 1);
    assert.ok(Math.abs(Number(volatilityPct) - 100 * Math.sqrt(252 * sampleVariance)) < 1e-8, ticker + ' public volatility');
  }
  const evidence = JSON.parse(riskRows[0].pfl_series_evidence);
  assert.equal(evidence.local_file_sha256, sha256);
  assert.equal(evidence.source_kind, 'PUBLIC_PROVIDER');
  assert.deepEqual([...evidence.public_listings].sort(), ['GLD','TLT']);
  assert.ok(evidence.attribution.every(a => a.publisher && a.edition && /^https:\/\/etfiq\.com\/funds\//.test(a.url)));
  await page.locator('[data-pfl-module="history-import"]').press('Enter');
  const reporting = page.locator('#pfl-reporting-currency');
  await reporting.selectOption('EUR');
  assert.equal(Number(await section.locator('[data-pfl-covered-capital]').getAttribute('data-pfl-covered-capital')),0);
  await page.locator('[data-pfl-module="risk"]').press('Enter');
  assert.equal(await risk.count(),0,'a USD series was interpreted as EUR in hypothetical mode');
  await page.locator('[data-pfl-module="history-import"]').press('Enter');
  await reporting.selectOption('');
  assert.equal(Number(await section.locator('[data-pfl-covered-capital]').getAttribute('data-pfl-covered-capital')),1);
  const audit = await auditPanel(page, 'public-market-history');
  if (capturePrefix) await page.locator('#history-import').screenshot({path:capturePrefix + '-public-history.png'});
  await cutoff.fill('2026-11-30');
  await section.locator('[data-pfl-public-vintage="blocked"]').waitFor();
  await page.locator('[data-pfl-module="risk"]').press('Enter');
  assert.equal(await risk.count(), 0, 'later source edition supplied historical risk before its acquisition date');
  await page.locator('[data-pfl-module="history-import"]').press('Enter');
  await cutoff.fill('2026-12-01');
  await section.getByRole('button', {name:/Clear history|Limpiar histórico/i}).click();
  assert.equal(await section.locator('[data-pfl-public-vintage]').count(), 0);
  await uniqueHistoryForms(page, 1);
  // Even well-formed JSON with a one-byte whitespace change fails the pinned digest.
  const alter = route => route.fulfill({status:200, contentType:'application/json',body:Buffer.concat([bytes,Buffer.from(' ')])});
  await page.route(url, alter);
  try {
    await load.press('Enter');
    await section.locator('[data-pfl-public-error]').waitFor();
    assert.equal(await section.locator('[data-pfl-public-vintage]').count(), 0);
    await page.locator('[data-pfl-module="risk"]').press('Enter');
    assert.equal(await risk.count(), 0, 'tampered snapshot activated market risk');
  } finally { await page.unroute(url, alter); }
  return {audit, receipt:{sha256, bytes:bytes.length, path, instruments:['GLD','TLT'], cutoff:'2026-12-01'}};
}
