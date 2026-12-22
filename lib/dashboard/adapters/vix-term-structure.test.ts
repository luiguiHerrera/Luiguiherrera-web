import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildDataFromContracts,
  parseCboeDailyPublications,
  getVixTermStructureData,
  retainedPublicVx,
  runScheduledVx,
  parseCboeSettlements,
  selectMonthlyVixContracts,
  type CboeSettlementRow,
} from "./vix-term-structure.ts";

const monthlyRows: CboeSettlementRow[] = [
  ["VX/U6", "2026-09-16"],
  ["VX/V6", "2026-10-21"],
  ["VX/X6", "2026-11-18"],
  ["VX/Z6", "2026-12-16"],
  ["VX/F7", "2027-01-20"],
  ["VX/G7", "2027-02-17"],
  ["VX/H7", "2027-03-17"],
  ["VX/J7", "2027-04-21"],
  ["VX/K7", "2027-05-18"],
  ["VX/M7", "2027-06-16"],
  ["VX/N7", "2027-07-21"],
  ["VX/Q7", "2027-08-18"],
].map(([symbol, expirationDate], index) => ({
  expirationDate,
  price: 17 + index,
  product: "VX",
  symbol,
}));

test("A: selects exactly the first nine standard monthly contracts", () => {
  const selected = selectMonthlyVixContracts(monthlyRows, "2026-08-28");
  assert.equal(selected.length, 9);
  assert.deepEqual(
    selected.map((row) => row.symbol),
    monthlyRows.slice(0, 9).map((row) => row.symbol),
  );

  const data = buildDataFromContracts(selected, "2026-08-28");
  assert.deepEqual(data.points.map((point) => point.label), [
    "VX1", "VX2", "VX3", "VX4", "VX5", "VX6", "VX7", "VX8", "VX9",
  ]);
});

test("B: rolls forward automatically when the front monthly contract expires", () => {
  const expiredAndCurrent = [
    { product: "VX", symbol: "VX/Q6", expirationDate: "2026-08-19", price: 16 },
    ...monthlyRows,
  ];
  const beforeExpiry = selectMonthlyVixContracts(expiredAndCurrent, "2026-09-15");
  const onExpiry = selectMonthlyVixContracts(expiredAndCurrent, "2026-09-16");

  assert.equal(beforeExpiry[0]?.symbol, "VX/U6");
  assert.equal(onExpiry[0]?.symbol, "VX/V6");
});

test("C: excludes weekly VX contracts while retaining standard monthlies", () => {
  const rows = [
    { product: "VX", symbol: "VX35/U6", expirationDate: "2026-09-02", price: 16.2 },
    { product: "VX", symbol: "VX36/U6", expirationDate: "2026-09-09", price: 16.4 },
    monthlyRows[0],
    { product: "VX", symbol: "VX38/U6", expirationDate: "2026-09-23", price: 17.1 },
    monthlyRows[1],
  ];

  assert.deepEqual(
    selectMonthlyVixContracts(rows, "2026-08-28").map((row) => row.symbol),
    ["VX/U6", "VX/V6"],
  );
});

test("D: sorts mixed input and removes duplicate symbols and expirations", () => {
  const rows: CboeSettlementRow[] = [
    monthlyRows[2],
    { ...monthlyRows[1], price: null },
    monthlyRows[0],
    monthlyRows[1],
    { product: "VX", symbol: "VX/Z6", expirationDate: monthlyRows[2].expirationDate, price: 99 },
    { product: "VXT", symbol: "VX/F7", expirationDate: "2027-01-20", price: 20 },
  ];
  const selected = selectMonthlyVixContracts(rows, "2026-08-28");

  assert.deepEqual(selected.map((row) => row.symbol), ["VX/U6", "VX/V6", "VX/X6"]);
  assert.equal(selected[1]?.price, monthlyRows[1].price);
});

test("E: the UI consumes every selected point for both chart marks and table rows", () => {
  const data = buildDataFromContracts(
    selectMonthlyVixContracts(monthlyRows, "2026-08-28"),
    "2026-08-28",
  );
  const componentSource = readFileSync(new URL(
    "../../../components/dashboard/VixTermStructureModule.tsx",
    import.meta.url,
  ), "utf8");

  assert.equal(data.points.length, 9);
  assert.match(componentSource, /plottedPoints\.map/);
  assert.match(componentSource, /data\.points\.map/);
  assert.match(componentSource, /formatAxisExpiration\(point/);
  assert.doesNotMatch(componentSource, /VX1 \/ VX2 \/ VX3/);
  assert.doesNotMatch(componentSource, /slice\(0,\s*3\)/);
});

test("E2: VIX chart points expose a 24px target around the unchanged 16px marker", () => {
  const componentSource = readFileSync(new URL(
    "../../../components/dashboard/VixTermStructureModule.tsx",
    import.meta.url,
  ), "utf8");

  assert.match(componentSource, /data-vix-point=\{point\.label\}/);
  assert.match(componentSource, /inline-flex h-6 w-6/);
  assert.match(componentSource, /block h-4 w-4 rounded-full/);
  assert.match(componentSource, /data-vix-point-marker/);
});

test("F: exposes the corrected public Cboe settlement link", () => {
  const data = buildDataFromContracts(monthlyRows.slice(0, 3), "2026-08-28");
  assert.equal(
    data.sourceUrl,
    "https://www.cboe.com/markets/us/futures/market-statistics/settlement/futures/daily/",
  );

  const adapterSource = readFileSync(new URL("./vix-term-structure.ts", import.meta.url), "utf8");
  assert.doesNotMatch(
    adapterSource,
    /https:\/\/www\.cboe\.com\/us\/futures\/market_statistics\/settlement\/futures\/daily\//,
  );
});

test("G: keeps a monthly contract with a missing settlement as null", () => {
  const csv = [
    "Product,Symbol,Expiration Date,Price",
    "VX,VX/U6,2026-09-16,16.90",
    "VX,VX/V6,2026-10-21,",
    "VX,VX/X6,2026-11-18,19.10",
  ].join("\n");
  const selected = selectMonthlyVixContracts(parseCboeSettlements(csv), "2026-08-28");
  const data = buildDataFromContracts(selected, "2026-08-28");

  assert.equal(selected.length, 3);
  assert.equal(data.points[1]?.value, null);
  assert.equal(data.m1m2Spread, null);
  assert.equal(data.m1m3Spread, 19.1 - 16.9);
  assert.equal(data.classification, "Pendiente");
});

test("H: shows only the real available monthly contracts when fewer than nine exist", () => {
  const selected = selectMonthlyVixContracts(monthlyRows.slice(0, 2), "2026-08-28");
  const data = buildDataFromContracts(selected, "2026-08-28");

  assert.equal(data.points.length, 2);
  assert.deepEqual(data.points.map((point) => point.label), ["VX1", "VX2"]);
  assert.equal(data.points.some((point) => point.symbol === null), false);
});

test("preserves VX1-VX2 classification and VX1-VX3 metrics after extending the curve", () => {
  const selected = selectMonthlyVixContracts(monthlyRows, "2026-08-28");
  const shortCurve = buildDataFromContracts(selected.slice(0, 3), "2026-08-28");
  const fullCurve = buildDataFromContracts(selected, "2026-08-28");

  assert.equal(fullCurve.classification, shortCurve.classification);
  assert.equal(fullCurve.m1m2Spread, shortCurve.m1m2Spread);
  assert.equal(fullCurve.m1m2SlopePct, shortCurve.m1m2SlopePct);
  assert.equal(fullCurve.m1m3Spread, shortCurve.m1m3Spread);
  assert.equal(fullCurve.m1m3SlopePct, shortCurve.m1m3SlopePct);
});

function datedPublication(date:string,linkDate=date) {
  const rows=[['VX48/Z6','2026-12-01',25.0258],['VX/Z6','2026-12-16',25.0258],['VX/F7','2027-01-20',24.2921],['VX/G7','2027-02-17',23.9679]];
  return `<h3>Settlement Prices for <!-- -->${date}</h3>
    <a href="https://www-api.cboe.com/us/futures/market_statistics/settlement/csv?dt=${linkDate}">Download this as CSV</a>
    <h4>VX<!-- --> - <!-- -->Cboe Volatility Index (VX) Futures</h4>
    <table><tbody><tr><th>Symbol - Expiration Date</th><th>Settlement Price</th></tr>
    ${rows.map(([symbol,expiry,price])=>`<tr><td>${symbol}<!-- --> - <!-- -->${expiry}</td><td>${price}</td></tr>`).join('')}</tbody></table>`;
}

test('the public VX backup preserves the nine reviewed contracts and never marks the close as fresh',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw new Error('No network on cold read');});
  const view=retainedPublicVx();
  assert.ok(view);
  const {publicationHash,refreshStatus,...curve}=view;
  assert.equal(refreshStatus,'retained');
  assert.equal(publicationHash,'d470e453f38100f1d7517fc0f32e22793f99db336e47daede2861beb8de5c4e4');
  assert.equal(curve.settlementDate,'2026-12-21');
  assert.equal(curve.retrievedAt,'2026-12-21T21:08:27.483Z');
  assert.equal(curve.points.length,9);
  assert.equal(curve.points[0].value,19.2039);
  assert.equal(curve.points[8].value,22.275);
  const {readVerifiedVx}=await import('../vx-publication.ts');
  const record={schema:2 as const,curve,sha256:publicationHash};
  const store={read:async()=>({value:record,etag:'"test"'})};
  assert.equal(await readVerifiedVx(store),record);
  curve.points[0].value=19.2;
  assert.equal(await readVerifiedVx(store),null);
  assert.equal(retainedPublicVx()?.points[0].value,19.2039);
});

test('the effective date belongs to the official publication, independently of query day and unchanged prices',()=>{
  const publications=parseCboeDailyPublications(datedPublication('2026-11-25')+datedPublication('2026-11-24'),'2026-11-27T02:00:00Z');
  assert.deepEqual(publications.map(p=>p.settlementDate),['2026-11-25','2026-11-24']);
  const model=buildDataFromContracts(selectMonthlyVixContracts(publications[0].rows,publications[0].settlementDate),'2026-11-25','2026-11-27T02:00:00Z');
  assert.equal(model.settlementDate,'2026-11-25');assert.equal(model.retrievedAt,'2026-11-27T02:00:00Z');
  assert.equal(model.points[0].value,25.0258);assert.equal(model.points[1].value,24.2921);
  assert.match(model.lastUpdated!,/25/);assert.doesNotMatch(model.lastUpdated!,/27/);
});
test('future, invalid or mismatched publication dates are not accepted',()=>{
  const asOf='2026-11-27T02:00:00Z';
  assert.deepEqual(parseCboeDailyPublications(datedPublication('2026-11-28'),asOf),[]);
  assert.deepEqual(parseCboeDailyPublications(datedPublication('2026-02-30'),asOf),[]);
  assert.deepEqual(parseCboeDailyPublications(datedPublication('2026-11-27','2026-11-25'),asOf),[]);
  assert.deepEqual(parseCboeDailyPublications(datedPublication('2026-11-25').replace('www-api.cboe.com','example.com'),asOf),[]);
});
test('the actual adapter uses the dated publication rather than probing CSVs with invented dates',async t=>{
  const calls:string[]=[];
  t.mock.method(globalThis,'fetch',async(url:string|URL|Request)=>{
    calls.push(String(url));return new Response(datedPublication('2026-11-25'),{headers:{'Content-Type':'text/html'}});
  });
  const model=await getVixTermStructureData();
  assert.equal(model.settlementDate,'2026-11-25');assert.ok(model.retrievedAt);
  assert.equal(calls.length,1);assert.equal(calls[0],'https://www.cboe.com/markets/us/futures/market-statistics/settlement/futures/daily/');
});

test("a timeout, partial curve and backwards publication preserve the authenticated last good curve", async () => {
  const {keepVerifiedVx} = await import('../vx-publication.ts');
  type Stored = import('../vx-publication.ts').VxRecord;
  let current: Stored | null = null, writes = 0;
  const store = {read:async () => current ? {value:current, etag:'t'} : null,
    write:async (record: Stored) => {writes++;current=record;}, conflict:()=>false, unavailable:()=>false};
  const day = '2026-11-25';
  const good = buildDataFromContracts(monthlyRows.slice(3,12),day,day+'T23:00:00Z');
  const bad = {...good,sourceStatus:'unavailable' as const,points:[]};
  const read = (curve:typeof good) => keepVerifiedVx(async()=>curve,store);
  assert.equal((await read(bad)).sourceStatus, 'unavailable'); assert.equal(writes,0);
  await read(good); assert.equal(writes,1);
  for(const candidate of [bad,{...good,points:good.points.slice(0,2)},{...good,settlementDate:'2026-11-24'}]) {
    const kept=await read(candidate);assert.equal(kept.refreshStatus,'retained');assert.equal(kept.settlementDate,day);assert.deepEqual(kept.points,good.points);
  }
  assert.equal(writes,1);
  const recovered=await read({...good,settlementDate:'2026-11-27',retrievedAt:'2026-11-27T23:00:00Z'});
  assert.equal(writes,2);assert.equal(recovered.refreshStatus,undefined);
});

test('a concurrent newer official revision wins over an earlier read of the same settlement day', async () => {
  const {keepVerifiedVx} = await import('../vx-publication.ts');
  type Stored = import('../vx-publication.ts').VxRecord;
  const day = '2026-11-25';
  const contracts = monthlyRows.slice(3,12);
  const old = buildDataFromContracts(contracts,day,day+'T22:00:00Z');
  const revision = buildDataFromContracts(contracts.map(p=>({...p,price:p.price!+1})),day,day+'T22:05:00Z');
  let file:Stored|null=null, writeCount=0;
  const conflict=new Error('Conditional write failed');
  const store={read:async()=>file?{value:file,etag:'v2'}:null,write:async(record:Stored)=>{file=record;writeCount++;},unavailable:()=>false,conflict:(err:unknown)=>err===conflict};
  await keepVerifiedVx(async()=>revision,store);
  let reads=0;
  const result=await keepVerifiedVx(async()=>old,{...store,read:async()=>++reads===1?null:store.read(),write:async()=>{throw conflict;}});
  assert.equal(writeCount,1);assert.deepEqual(result.points,revision.points);assert.equal(result.retrievedAt,revision.retrievedAt);
});

function datedCurve(rows: CboeSettlementRow[], date: string) {
  return buildDataFromContracts(rows,date,date+'T23:00:00Z');
}

function memoryStore() {
  let record: import('../vx-publication.ts').VxRecord | null = null;
  let writes = 0;
  return { get writes() {return writes;}, read:async () => record ? {value:record,etag:'saved'} : null,
    write:async (next: import('../vx-publication.ts').VxRecord) => {record=next;writes++;},
    conflict:()=>false, unavailable:()=>false };
}

test('absent front, middle or third row leaves that economic slot empty and cannot shift either slope', () => {
  const full = datedCurve(monthlyRows,'2026-08-28');
  for (const gap of [0,1,2]) {
    const model = datedCurve(monthlyRows.filter((_,i)=>i!==gap),'2026-08-28');
    for (let i=0;i<9;i++) {
      assert.equal(model.points[i].label,`VX${i+1}`);
      assert.equal(model.points[i].symbol,i===gap?null:monthlyRows[i].symbol);
    }
    assert.equal(model.m1m2SlopePct,gap===2?full.m1m2SlopePct:null);
    assert.equal(model.m1m3SlopePct,gap===1?full.m1m3SlopePct:null);
    assert.equal(model.m1m2Spread,gap===2?full.m1m2Spread:null);
    assert.equal(model.m1m3Spread,gap===1?full.m1m3Spread:null);
  }
});

test('later truncated, malformed, contradictory and missing-price curves preserve all surviving contracts',async()=>{
  const {keepVerifiedVx}=await import('../vx-publication.ts');
  const store=memoryStore(),before='2026-11-25',after='2026-11-27';
  const nine=monthlyRows.slice(3);
  const old=datedCurve(nine,before);
  await keepVerifiedVx(async()=>old,store);
  const cases=[
    nine.slice(1),nine.filter((_,i)=>i!==1),nine.filter((_,i)=>i!==2),nine.slice(0,8),nine.slice(0,2),
    nine.map((p,i)=>i===1?{...p,price:null}:p),
    nine.map((p,i)=>i===0?{...p,symbol:'VX/Z7'}:p),
    nine.map((p,i)=>i===2?{...p,expirationDate:'2027-02-16'}:p),
    [...nine,{...nine[2],price:99}],
  ];
  for (const rows of cases) {
    const result=await keepVerifiedVx(async()=>datedCurve(rows,after),store);
    assert.equal(result.refreshStatus,'retained');
    assert.equal(result.settlementDate,before);
    assert.deepEqual(result.points,old.points);
    assert.equal(result.m1m2SlopePct,old.m1m2SlopePct);
    assert.equal(store.writes,1);
  }
  const recovered=await keepVerifiedVx(async()=>datedCurve(nine,after),store);
  assert.equal(recovered.settlementDate,after);
  assert.equal(store.writes,2);
});

test('a roll can publish eight surviving monthlies; a second missing live contract cannot disappear',async()=>{
  const {keepVerifiedVx,coldVxPublication}=await import('../vx-publication.ts');
  const nine=monthlyRows.slice(2,11),old=datedCurve(nine,'2026-11-17'),roll=datedCurve(nine,'2026-11-18');
  assert.equal(old.points[0].symbol,'VX/X6');assert.equal(roll.points.length,8);
  assert.deepEqual(roll.points.slice(0,3).map(p=>p.symbol),['VX/Z6','VX/F7','VX/G7']);
  // Nine actual listings, including the expiring standard November contract.
  assert.deepEqual(coldVxPublication(roll),roll);
  const store=memoryStore();await keepVerifiedVx(async()=>old,store);
  const withoutProof=datedCurve(nine.slice(1),'2026-11-18');
  assert.equal(coldVxPublication(withoutProof).sourceStatus,'pending');
  assert.deepEqual(await keepVerifiedVx(async()=>withoutProof,store),withoutProof);
  const later=await keepVerifiedVx(async()=>datedCurve(nine.slice(1,8),'2026-11-19'),store);
  assert.equal(later.settlementDate,'2026-11-18');assert.equal(later.refreshStatus,'retained');
  assert.equal(store.writes,2);
  assert.equal((await keepVerifiedVx(async()=>datedCurve(monthlyRows,'2026-11-19'),store)).points.length,9);
});

test('a short cold curve stays pending, including when private storage is unavailable',async()=>{
  const {keepVerifiedVx}=await import('../vx-publication.ts');
  const partial=datedCurve(monthlyRows.slice(3,5),'2026-11-25');
  const missing=memoryStore();
  const unavailable={...missing,read:async()=>{throw new Error('archive offline');},unavailable:()=>true};
  for (const store of [missing,unavailable]) {
    const result=await keepVerifiedVx(async()=>partial,store);
    assert.equal(result.sourceStatus,'pending');
    assert.deepEqual(result.points,[]);
    assert.equal(result.m1m2SlopePct,null);assert.equal(result.m1m3SlopePct,null);
  }
  assert.equal(missing.writes,0);
  assert.equal((await keepVerifiedVx(async()=>datedCurve(monthlyRows,'2026-11-25'),unavailable)).points.length,9);
});

test('a hash-valid legacy archive that relabelled its second contract cannot be served or block a valid repair',async()=>{
  const {createHash}=await import('node:crypto');
  const {keepVerifiedVx}=await import('../vx-publication.ts');
  const nine=monthlyRows.slice(3),good=datedCurve(nine,'2026-11-25');
  const forged={...good,points:good.points.filter((_,i)=>i!==1).map((p,i)=>({...p,label:good.points[i].label}))};
  const store=memoryStore();
  await store.write({schema:1,curve:forged,sha256:createHash('sha256').update(JSON.stringify(forged)).digest('hex')});
  const short=await keepVerifiedVx(async()=>datedCurve(nine.slice(0,3),'2026-11-27'),store);
  assert.equal(short.sourceStatus,'pending');assert.equal(short.m1m2SlopePct,null);assert.equal(store.writes,1);
  const fresh=datedCurve(nine,'2026-11-27');
  assert.deepEqual(await keepVerifiedVx(async()=>fresh,store),fresh);
  assert.equal(store.writes,2);assert.equal((await store.read())?.value.schema,2);
});

test('CFE adjusted May expiry rolls on the Tuesday before the June 2027 observed holiday',()=>{
  const before=datedCurve(monthlyRows,'2027-05-17');
  const expired=datedCurve(monthlyRows,'2027-05-18');
  assert.equal(before.points[0].symbol,'VX/K7');assert.equal(before.points[1].symbol,'VX/M7');
  assert.equal(expired.points[0].symbol,'VX/M7');assert.equal(expired.points[1].symbol,'VX/N7');
});

test('wrong contract month, wrong year digit and non-numeric settlement suffix cannot provide a VX quote',()=>{
  const invalid=parseCboeSettlements('Product,Symbol,Expiration Date,Price\nVX,VX/Z6,2026-12-16,19.5 pending\nVX,VX/Z7,2027-01-20,20\nVX,VX/G6,2027-02-17,21');
  const model=datedCurve(invalid,'2026-12-01');
  assert.deepEqual(model.points.map(p=>p.value),[null]);
  assert.equal(model.m1m2SlopePct,null);
});

test('overlap after a long interruption and consecutive rolls cannot shrink the last good roster',async()=>{
  const {keepVerifiedVx}=await import('../vx-publication.ts');
  const store=memoryStore();
  const nine=monthlyRows.slice(2,11),old=datedCurve(nine,'2026-11-17');
  await keepVerifiedVx(async()=>old,store);
  const oldSurvivors=nine.filter(row=>row.expirationDate>'2027-04-22');
  assert.equal(oldSurvivors.length,3);
  assert.equal((await keepVerifiedVx(async()=>datedCurve(oldSurvivors,'2027-04-22'),store)).settlementDate,'2026-11-17');
  const roll=await keepVerifiedVx(async()=>datedCurve(nine,'2026-11-18'),store);
  assert.equal(roll.points.length,8);
  for (const date of ['2026-11-19','2026-12-16']) {
    assert.equal((await keepVerifiedVx(async()=>datedCurve(nine.slice(1),date),store)).settlementDate,'2026-11-18');
  }
  assert.equal(store.writes,2);
});

test('an unchecked future options calendar leaves the economic front and slopes unavailable',()=>{
  const rows=monthlyRows.map(p=>({...p,expirationDate:p.expirationDate.replace('2026','2036').replace('2027','2037')}));
  const curve=datedCurve(rows,'2036-11-28');
  assert.deepEqual(curve.points,[]);assert.equal(curve.m1m2SlopePct,null);
});

test('the dated HTML and exact CSV roster jointly admit eight real maturities and detect a missing newly listed ninth',async t=>{
  const heading='https://www.cboe.com/markets/us/futures/market-statistics/settlement/futures/daily/';
  const download='https://www-api.cboe.com/us/futures/market_statistics/settlement/csv?dt=';
  const nine=monthlyRows.slice(3,12);
  const eight=nine.slice(0,8);
  let date='2026-11-20', linkDate=date, attachment=date, csvRows=eight, fail=false;
  const calls:string[]=[];
  t.mock.method(globalThis,'fetch',async(input: string|URL|Request)=>{
    const url=String(input);calls.push(url);
    if(url===heading) return new Response(`<h3>Settlement Prices for ${date}</h3>
      <a href="${download}${linkDate}">Download this as CSV</a>
      <h4>VX - Cboe Volatility Index (VX) Futures</h4>
      <table>${eight.map(p=>`<tr><td>${p.symbol} - ${p.expirationDate}</td><td>${p.price}</td></tr>`).join('')}</table>`);
    assert.equal(url,download+date);
    if(fail)return new Response('unavailable',{status:503});
    return new Response(['Product,Symbol,Expiration Date,Price',...csvRows.map(p=>[p.product,p.symbol,p.expirationDate,p.price].join(','))].join('\n'),
      {headers:{'Content-Disposition':`attachment; filename="FuturesSettlements_${attachment}.csv"`}});
  });
  const friday=await getVixTermStructureData();
  assert.equal(friday.sourceStatus,'automated');assert.equal(friday.points.length,8);
  assert.equal(friday.rosterConfirmation?.settlementDate,date);
  assert.match(friday.rosterConfirmation!.csvSha256,/^[a-f0-9]{64}$/);
  assert.deepEqual(calls.splice(0),[heading,download+date]);
  const {keepVerifiedVx}=await import('../vx-publication.ts');
  const store=memoryStore();await keepVerifiedVx(async()=>friday,store);
  // On Monday August entered the series. Friday's eight prices would be
  // individually valid in a shortened Monday table; Cboe CSV lists all nine.
  date='2026-11-23';linkDate=date;attachment=date;csvRows=nine;
  const monday=await getVixTermStructureData();
  assert.equal(monday.sourceStatus,'pending');assert.equal(monday.m1m2SlopePct,null);
  assert.equal((await keepVerifiedVx(async()=>monday,store)).settlementDate,'2026-11-20');assert.equal(store.writes,1);
  csvRows=eight.map((p,i)=>i===0?{...p,price:p.price!+1}:p);
  assert.equal((await getVixTermStructureData()).sourceStatus,'pending');
  csvRows=eight;attachment='2026-11-20';
  assert.equal((await getVixTermStructureData()).sourceStatus,'pending');
  attachment=date;fail=true;
  assert.equal((await getVixTermStructureData()).sourceStatus,'pending');
  calls.length=0;fail=false;linkDate='2026-11-20';
  assert.equal((await getVixTermStructureData()).sourceStatus,'pending');assert.deepEqual(calls,[heading]);
});

test("VX receipt binds acknowledged storage, readback, target date and recoveries independently", async () => {
  const {recordedOutcome} = await import("../../operations/receipts.ts");
  const {readVerifiedVx} = await import("../vx-publication.ts");
  const day = "2026-11-25";
  const first = datedCurve(monthlyRows,day);
  const revised = buildDataFromContracts(monthlyRows.map(r=>({...r,price:r.price!+1})),day,day+"T23:10:00Z");
  const store = memoryStore();
  const run = async (target: string, source: typeof first) =>
    recordedOutcome(await runScheduledVx(target,store,async()=>source),"cboe-vx");
  const initial = await run(day,first);
  assert.equal(initial.status,"PUBLISHED");
  assert.equal(initial.dataHash,(await readVerifiedVx(store))?.sha256);
  const again = await run(day,first);
  assert.equal(again.status,"UNCHANGED");
  assert.equal(store.writes,1);
  const revision = await run(day,revised);
  assert.equal(revision.status,"PUBLISHED");
  assert.notEqual(revision.dataHash,initial.dataHash);
  assert.notEqual(revision.sourceRevision,initial.sourceRevision);
  const delayed = await run("2026-11-27",revised);
  assert.equal(delayed.error,"STALE");
  const outage = await run(day,{...revised,sourceStatus:"unavailable"});
  assert.equal(outage.status,"RETAINED");
  assert.equal(outage.error,"TRANSPORT");
  assert.equal(outage.dataHash,revision.dataHash);
  assert.equal(store.writes,2);
  const valid = (await store.read())!;
  const bad = {...store,read:async()=>({...valid,value:{...valid.value,sha256:"0".repeat(64)}})};
  assert.equal(await readVerifiedVx(bad),null);
  const corrupted = await runScheduledVx(day,bad,async()=>first);
  assert.equal(corrupted.status,"VERIFICATION_FAILED");
  assert.equal(corrupted.stages?.readBack,false);
  const dropped = {...memoryStore(),write:async()=>{}};
  const missing = await runScheduledVx(day,dropped,async()=>first);
  assert.equal(missing.status,"VERIFICATION_FAILED");
  assert.equal(missing.stages?.readBack,false);
});
