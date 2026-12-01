import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

export const privateAccount = "ACCOUNT_PRIVATE_PFL_772938";
export const privateStatement = "statement-private-ccd82319";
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
    monitor(globalThis.Cache?.prototype,"add");
    monitor(globalThis.Cache?.prototype,"put");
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

export function statement(marker, extra = [], nav = "250") {
  return [
    "Statement,Header,Field Name,Field Value",
    'Statement,Data,Period,"November 1, 2026 - November 27, 2026"',
    "Account Information,Header,Field Name,Field Value",
    "Account Information,Data,Account," + privateAccount,
    "Account Information,Data,Base Currency,USD",
    "Net Asset Value,Header,Asset Class,Prior Total,Current Total",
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
  const sameSymbol=statement(marker,["Open Positions,Data,Summary,Stocks,USD,"+marker+",3,1,25,30,90,565656,ARCA"],"340");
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
