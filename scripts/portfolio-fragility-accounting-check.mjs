import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import * as intake from '../lib/portfolio-fragility/intake.ts';
import { ledgerPerformance, ledgerReturn } from '../lib/portfolio-fragility/account-performance.ts';

const asOf = '2026-01-30';
const expectedCorpusSha256 = '8f490a2a34f407fcd5da810071f644842c9e137d4f0c8ee915309ca66bf64bd4';
const expectedCases = {ledger:10_000, twr:10_000, broker:700, rejected:1200, edge:12};
const tolerances = {
  cash: {absolute:1e-8, relative:2e-14},
  quantity: {absolute:1e-12, relative:2e-14},
  fraction: {absolute:1e-13, relative:2e-14},
};
const hash = data => createHash('sha256').update(data).digest('hex');
const operation = row => ({...intake.emptyOperation, ...row});
const position = row => ({...intake.emptyPosition, date:asOf, ...row});

export function metrics() {
  return {counts:{ledger:0,twr:0,broker:0,rejected:0,edge:0}, movements:0, checks:0,
    maximumAbsoluteErrors:{}, maximumRelativeErrors:{}, scenarios:{}, brokerStates:{}, rejectionReasons:{}};
}

function count(table, key) { table[key] = (table[key] ?? 0) + 1; }

function compare(report, label, actual, expected, tolerance) {
  // Decimal strings cross the language boundary solely for comparison with binary64 results.
  assert.ok(expected !== null && expected !== undefined && expected !== '', label+' missing expectation');
  const target = Number(expected);
  assert.ok(Number.isFinite(target) && Number.isFinite(actual), label+' expected '+target+', returned '+actual);
  const absolute = Math.abs(actual - target);
  report.maximumAbsoluteErrors[label] = Math.max(report.maximumAbsoluteErrors[label] ?? 0, absolute);
  if (target !== 0) report.maximumRelativeErrors[label] = Math.max(report.maximumRelativeErrors[label] ?? 0, absolute/Math.abs(target));
  ++report.checks;
  assert.ok(absolute <= tolerance.absolute + tolerance.relative*Math.abs(target), label+' expected '+expected+', returned '+actual);
}
function exactKeys(actual, expected) {
  assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort());
}
function reject(report, errors, reason) {
  assert.ok(errors.length > 0, reason+' was accepted');
  count(report.rejectionReasons, reason);
}

function checkLedger(item, report) {
  const {rows, expected} = item;
  const ledger = intake.reconstructLedger(rows.map(operation), true, asOf);
  assert.deepEqual(ledger.errors, []);
  const cash = Object.fromEntries(ledger.cash);
  const held = Object.fromEntries(ledger.hold.map(h => [h.asset+':'+h.currency,h.quantity]));
  exactKeys(cash, expected.cash);
  exactKeys(held, expected.units);
  for (const [k,v] of Object.entries(cash)) compare(report,'cash',v,expected.cash[k],tolerances.cash);
  for (const [k,v] of Object.entries(held)) compare(report,'quantity',v,expected.units[k],tolerances.quantity);
  const positions = ledger.hold.map(p => position({asset:p.asset,currency:p.currency,quantity:String(p.quantity),price:item.quotes[p.asset]}));
  for (const [currency,v] of ledger.cash) positions.push(position({asset:'CASH.'+currency,currency,marketValue:String(v)}));
  const result = intake.valueCurrentPositions(positions,asOf,'USD',item.fx,true);
  assert.deepEqual(result.errors,[]);
  assert.equal(result.normalized.status,'OK');
  compare(report,'converted_total',result.total,expected.total,tolerances.cash);
  const weights = Object.fromEntries(result.normalized.asset_ids.map((id,i)=>[id,result.normalized.normalized_weights[i]]));
  exactKeys(weights,expected.weights);
  for (const [k,v] of Object.entries(weights)) compare(report,'weight',v,expected.weights[k],tolerances.fraction);
  report.movements += rows.length;
}

function checkTwr(item, report) {
  const {flows,ending,before,expected} = item;
  const records = flows.map(({date,amount}) => operation({date,currency:'USD',kind:amount.startsWith('-')?'withdraw':'deposit',amount:amount.replace(/^-/,'')}));
  const evidence = ledgerPerformance(records, 'USD', asOf, Number(ending));
  assert.equal(evidence?.kind,'COMPLETE_LEDGER');
  const result = ledgerReturn(evidence, before.map(v=>v === null ? null : Number(v)));
  compare(report,'net_funding',result.funding,expected.funding,tolerances.cash);
  compare(report,'monetary_gain',result.gain,expected.gain,tolerances.cash);
  if (expected.fraction === null) {
    assert.equal(result.fraction,null);
    count(report.rejectionReasons,'link:'+item.scenario);
  } else compare(report,'TWR',result.fraction,expected.fraction,tolerances.fraction);
  if (expected.segments) {
    assert.equal(result.periods?.length,expected.segments.length);
    result.periods.forEach((p,i)=>{
      assert.equal(p.closing,expected.segments[i].closing);
      compare(report,'capital_spell_TWR',p.fraction,expected.segments[i].fraction,tolerances.fraction);
    });
  }
}

function checkBroker(item, report) {
  const parsed = intake.interpretBrokerCsv(intake.readBrokerCsv(item.csv));
  assert.equal(parsed.kind,'ibkr');
  const {audit} = parsed;
  assert.ok(audit && Array.isArray(audit.rows));
  const result = intake.reconcileBroker(audit,parsed.positions,parsed.asOf,parsed.baseCurrency,audit.fx);
  count(report.brokerStates, result.status);
  const {scenario,expected} = item;
  const economicLines = intake.readBrokerCsv(item.csv).flatMap(([s,t],i) =>
    ['Cash Report','Open Positions','Net Asset Value'].includes(s) && t==='Data' ? [i+1] : []);
  for (const line of economicLines) assert.ok(audit.rows.some(r=>r.line===line && r.status && r.reason),'unclassified line '+line);
  if (scenario === 'homonyms') {
    const ids = new Set(audit.identities.map(id=>id.conid).filter(Boolean).map(String));
    assert.deepEqual([...ids].sort(),['10001','10002']);
    if (result.completeEligible) assert.equal(new Set(parsed.positions.filter(p=>p.identity?.ticker==='ALFA').map(p=>p.asset)).size,2);
  }
  if (scenario === 'incomplete_cash' || scenario === 'unknown_discriminator') {
    assert.ok(result.blockingRows.length && !result.completeEligible);
    if (scenario === 'incomplete_cash') assert.equal(parsed.cashDeclared,false);
    count(report.rejectionReasons,scenario);
    return;
  }
  if (expected.declared === null) {
    assert.equal(result.status,'NAV_UNAVAILABLE');
    assert.equal(result.declared,null);
    return;
  }
  compare(report,'broker_NAV',result.declared,expected.declared,tolerances.cash);
  compare(report,'broker_reconstructed',result.reconstructed,expected.reconstructed,tolerances.cash);
  compare(report,'broker_difference',result.difference,expected.difference,tolerances.cash);
  compare(report,'broker_relative_difference',result.relative,Number(expected.difference)/Number(expected.declared),tolerances.fraction);
  if (scenario === 'material_mismatch') {
    assert.equal(result.status,'DIFFERENCE');
    assert.equal(result.completeEligible,false);
    count(report.rejectionReasons,scenario);
  } else {
    // These frozen statements contain a total NAV and no independent class controls.
    assert.equal(result.navStatus,'RECONCILED');
    assert.equal(result.classStatus,'INSUFFICIENT');
    assert.equal(result.status,'INSUFFICIENT');
    assert.equal(result.completeEligible,false);
  }
}

function checkEdge(id, report) {
  const base = {currency:'USD', fee:'0'};
  const dep = operation({...base,kind:'deposit',date:'2026-01-02',amount:'100'});
  const buy = operation({...base,kind:'buy',asset:'A',date:'2026-01-03',price:'1',quantity:'200'});
  const last = {...dep,date:'2026-01-04'};
  const ledgers = {
    intermediate_financing:[dep,buy,last],
    oversell:[dep,{...buy,kind:'sell',quantity:'1'}],
    fee_currency_unfunded:[dep,{...buy,quantity:'1',fee:'2',feeCurrency:'EUR'}],
    future:[dep,{...buy,date:'2026-02-01',quantity:'1'}],
  };
  if (id in ledgers) {
    reject(report,intake.reconstructLedger(ledgers[id],true,asOf).errors,id);
    return;
  }
  if (id.startsWith('comma_')) {
    const raw = id==='comma_mixed' ? '1.23' : '1,23';
    const rows = intake.assignGenericCsv([['A',raw,'USD']],{asset:0,value:1,currency:2},'positions','comma').positions;
    const result = intake.valueCurrentPositions(rows,asOf,'USD',{},true);
    if (id==='comma_mixed') reject(report,result.errors,id);
    else { assert.deepEqual(result.errors,[]); compare(report,'decimal_convention',result.total,'1.23',tolerances.cash); }
    return;
  }
  const extreme = {
    fx_underflow:['1e-300','1e-40','1'],
    fx_overflow:['1e250','1e100','1'],
    normalization_underflow:['1e-300','1','1e200'],
    sum_overflow:['1e308','1','1e308'],
    positive_extreme:['1e-250','1e240','1'],
    unknown_fx:['1','','1'],
  }[id];
  assert.ok(extreme,'unknown edge '+id);
  const [foreign,rate,local]=extreme;
  const result=intake.valueCurrentPositions([position({asset:'A',currency:'EUR',marketValue:foreign}),
    position({asset:'B',currency:'USD',marketValue:local})],asOf,'USD',{EUR:rate},true);
  if(id==='positive_extreme') {
    assert.deepEqual(result.errors,[]);
    compare(report,'positive_extreme_total',result.total,'1.0000000001',tolerances.fraction);
    assert.ok(result.normalized.normalized_weights.every(v=>Number.isFinite(v)&&v>0));
  } else reject(report,result.errors,id);
}

export function checkCase(item, report) {
  assert.ok(Object.hasOwn(expectedCases,item.type),'unexpected case type');
  switch(item.type) {
  case 'ledger': checkLedger(item,report); break;
  case 'twr': checkTwr(item,report); break;
  case 'broker': checkBroker(item,report); break;
  case 'rejected': {
    const ledger=intake.reconstructLedger(item.rows.map(operation),true,asOf);
    assert.ok(ledger.errors.some(e=>e.code===item.scenario),'missing expected rejection '+item.scenario);
    count(report.rejectionReasons,'invalid_ledger:'+item.scenario);
    break;
  }
  case 'edge': checkEdge(item.id,report); break;
  }
  count(report.counts,item.type);
  if (item.scenario) count(report.scenarios,item.type+':'+item.scenario);
}

export function validateSize(report) {
  assert.deepEqual(report.counts,expectedCases,'Missing or additional accounting corpus records');
  assert.ok(report.movements>=100_000,'Insufficient synthetic movements');
}
async function run(path) {
  assert.ok(path,'Supply the independent Decimal corpus');
  const report=metrics(), seen=new Set(), divergences=[];
  let failures=0;
  const input=createReadStream(path);
  const digest=createHash('sha256');
  input.on('data',chunk=>digest.update(chunk));
  for await (const line of createInterface({input,crlfDelay:Infinity})) {
    const item=JSON.parse(line);
    const key=item.type+':'+item.id;
    try {
      assert.ok(!seen.has(key),'Duplicate record');
      seen.add(key);
      checkCase(item,report);
    } catch(error) {
      failures++;
      if (divergences.length<20) divergences.push({case:key,reason:error.message});
    }
  }
  const actualHash=digest.digest('hex');
  if (actualHash!==expectedCorpusSha256) {
    failures++;
    divergences.push({case:'corpus',reason:'Corpus SHA-256 differs from the versioned synthetic distribution'});
  }
  try { validateSize(report); } catch(error) {failures++; divergences.push({case:'counts',reason:error.message});}
  const hashFile=relative=>hash(readFileSync(new URL(relative,import.meta.url)));
  console.log(JSON.stringify({version:1, nature:'SYNTHETIC', oracle:'Python Decimal (70 significant digits)',
    seed:20261201, web:process.env.GITHUB_SHA ?? null,auditedWeb:'bdc280e17a2dc251bab820186057326ce6999898',
    expectedCases, expectedCorpusSha256, tolerances,sha256:{corpus:actualHash,generator:hashFile('./portfolio-fragility-accounting-oracle.py'),
      comparator:hashFile('./portfolio-fragility-accounting-check.mjs')},...report,failures,divergences},null,2));
  if(failures) process.exitCode=1;
}
if(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run(process.argv[2]);
