import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { metricsFromRiskHistory } from '../dashboard/risk-history-source.ts';
import { blankStages, type OperationJournal, type OperationReceipt } from './receipts.ts';
import { operationalCheck, plannedSlot } from './supervisor.ts';
import { readPublicDashboard, readVisibilityMarker, visibilityMarker, type PublicObservations } from './supervisor-visible.ts';

const sha = 'a'.repeat(64), commit = 'e'.repeat(40), now = new Date('2026-12-03T09:47:00Z'), since = new Date('2026-12-01T10:00:00Z');
const keys = ['ofr-fsi','mcclellan','historical-risk','sector-models','cboe-vx','sp500','btc','eth','ewj','gold'];
const data = Object.fromEntries(keys.map(id => [id, {date:'2026-12-02',hash:sha,
  values: id === 'historical-risk' ? [1,2,3] : ['sector-models','cboe-vx','mcclellan'].includes(id) ? [1,2] : [1]}])) as PublicObservations;
const good: OperationReceipt = {version:1,process:'mcclellan',runId:'1234',commit,environment:'production',
  trigger:'authenticated-cron-request',schedulerClaim:true,source:'DeanFI',scheduledDate:'2026-12-02',targetSession:'2026-12-02',
  startedAt:'2026-12-02T23:37:00.000Z',finishedAt:'2026-12-02T23:38:00.000Z',status:'PUBLISHED',previousDate:'2026-12-01',
  effectiveDate:'2026-12-02',dataHash:sha,sourceRevision:null,stages:{...blankStages(),sourceChecked:true,validated:true,persisted:true,published:true,readBack:true},error:null};
const journal = (...recent:OperationReceipt[]):OperationJournal => ({version:1,process:'mcclellan',recent,lastPublished:null,lastVerified:null,openIncident:null,recoveries:[]});
const pages = {es:data,en:data};
const evaluate = (r:OperationReceipt, at=now, p=pages) => operationalCheck(r.process,at,since,journal(r),p);
test('latest completed slot and overnight crossing keep their expected execution date', () => {
  assert.equal(new Date(plannedSlot('historical-risk',new Date('2026-12-03T00:19:00Z')).matured).toISOString(),'2026-12-01T23:15:00.000Z');
  assert.equal(new Date(plannedSlot('historical-risk',new Date('2026-12-03T00:20:00Z')).matured).toISOString(),'2026-12-02T23:15:00.000Z');
  const r={...good,process:'historical-risk' as const,startedAt:'2026-12-03T00:10:00.000Z'};
  const result=evaluate(r);
  assert.equal(result.checks?.scheduledDate,'2026-12-02');
  assert.equal(result.checks?.lateStartSeconds,600);
});
test('absent slot, denied read and initialization are distinct; manual evidence cannot satisfy a scheduled slot', () => {
  assert.equal(operationalCheck('mcclellan',now,since,null,pages).status,'MISSED');
  assert.equal(operationalCheck('mcclellan',now,since,undefined,pages).status,'VERIFICATION_FAILED');
  assert.equal(operationalCheck('mcclellan',now,now,null,pages).status,'PENDING_SOURCE');
  assert.equal(evaluate({...good,schedulerClaim:false}).cause,'SCHEDULER_ORIGIN_UNVERIFIED');
  assert.equal(evaluate(good).checks?.nativeSchedulerIdentityVerified,false);
});
test('late genuine receipt retains its success and lateness separately', () => {
  const r=evaluate({...good, startedAt:'2026-12-03T02:11:00.000Z',finishedAt:'2026-12-03T02:12:00.000Z'});
  assert.equal(r.status,'PUBLISHED');
  assert.equal(r.checks?.lateStartSeconds,7860);
});
test('in progress lease and interrupted acquisition have different outcomes', () => {
  const r={...good,status:'RUNNING' as const,finishedAt:null};
  assert.equal(evaluate(r,new Date('2026-12-02T23:40:00Z')).status,'RUNNING');
  assert.equal(evaluate(r,new Date('2026-12-02T23:43:00Z')).cause,'INTERRUPTED');
});
test('consistent cut and hash prove the current public reading; cache and locale drift remain independent', () => {
  const r=evaluate(good);
  assert.equal(r.status,'PUBLISHED'); assert.equal(r.checks?.visibleEdition,true); assert.equal(r.checks?.visibleParity,true);
  const old={...data,mcclellan:{...data.mcclellan,date:'2026-12-01'}};
  assert.equal(evaluate(good,now,{es:old,en:old}).cause,'PUBLIC_EDITION_MISMATCH');
  const revised={...data,mcclellan:{...data.mcclellan,hash:'b'.repeat(64)}};
  assert.equal(evaluate(good,now,{es:revised,en:revised}).cause,'PUBLIC_EDITION_MISMATCH');
  assert.equal(evaluate(good,now,{es:old,en:data}).cause,'LOCALE_MISMATCH');
  const wrongValue={...data,mcclellan:{...data.mcclellan,values:[0,0]}};
  assert.equal(evaluate(good,now,{es:data,en:wrongValue}).cause,'LOCALE_MISMATCH');
  assert.equal(operationalCheck(good.process,now,since,journal(good),{es:null,en:data}).cause,'PUBLIC_READ_UNAVAILABLE');
  const unknown={...data,mcclellan:{...data.mcclellan,hash:null}};
  assert.equal(evaluate(good,now,{es:unknown,en:unknown}).cause,'PUBLIC_EDITION_UNPROVEN');
});
test('a later public edition cannot prove the identity of an earlier publication', () => {
  const later={...data,mcclellan:{...data.mcclellan,date:'2026-12-03'}};
  assert.equal(evaluate(good,now,{es:later,en:later}).cause,'PUBLIC_EDITION_UNPROVEN');
});
test('pending does not conceal two missing mature sessions or an empty visible cut', () => {
  const old={...data,mcclellan:{...data.mcclellan,date:'2026-11-25'}};
  const r={...good,status:'PENDING_SOURCE' as const,effectiveDate:'2026-11-25'};
  assert.equal(evaluate(r,now,{es:old,en:old}).cause,'STALE');
  const empty={...data,mcclellan:{date:null,hash:null,values:[null,null]}};
  assert.equal(evaluate(r,now,{es:empty,en:empty}).status,'VERIFICATION_FAILED');
});
test('Thanksgiving and weekend targets use economic sessions; an early close remains admissible', () => {
  for (const [at,expected] of [['2026-11-27T09:47:00Z','2026-11-25'],['2026-11-28T09:47:00Z','2026-11-27'],
    ['2026-11-29T09:47:00Z','2026-11-27']]) {
    const row=operationalCheck('mcclellan',new Date(at),new Date('2026-10-01'),null,pages);
    assert.equal(row.expected,expected);
  }
});
test('producer rejection is preserved even if its cold page is unreadable', () => {
  const r={...good,status:'RETAINED' as const,error:'QUOTA' as const};
  const v=operationalCheck(good.process,now,since,journal(r),{es:null,en:null});
  assert.equal(v.status,'RETAINED'); assert.equal(v.cause,'QUOTA'); assert.equal(v.checks?.visibleParity,null);
});
test('partial flow receipt identifies the failed vehicle', () => {
  const facts={previousDate:null,effectiveDate:'2026-12-02',dataHash:sha,sourceRevision:null,stages:blankStages(),error:null};
  const r={...good,process:'capital-flows' as const,status:'PARTIAL' as const,scheduledDate:'2026-12-03',
    startedAt:'2026-12-03T07:25:00.000Z',finishedAt:'2026-12-03T07:26:00.000Z',
    items:[{...facts,id:'ewj' as const,status:'RETAINED' as const,error:'TRANSPORT' as const},
      {...facts,id:'eth' as const,status:'UNCHANGED' as const}]};
  const v=evaluate(r);
  assert.equal(v.status,'PARTIAL');assert.deepEqual(v.affected,['ewj']);
});
test('public marker is unique and attached to the expected language and deployment; no calendar date forgery', async () => {
  const tag=(locale:string, observations=data) => '<div data-operations-observations="'+Buffer.from(JSON.stringify({locale,commit,observations})).toString('base64url')+'">';
  assert.deepEqual(readVisibilityMarker(tag('es'),'es',commit),data);
  assert.throws(()=>readVisibilityMarker(tag('es')+tag('es'),'es',commit));
  assert.throws(()=>readVisibilityMarker(tag('en'),'es',commit));
  assert.throws(()=>readVisibilityMarker(tag('es'),'es','f'.repeat(40)));
  assert.throws(()=>readVisibilityMarker(tag('en',{...data,mcclellan:{...data.mcclellan,date:'2026-02-31'}}),'en',commit));
  const result=await readPublicDashboard('en',commit,async(url, init)=>{
    assert.equal(url,'https://www.luiguiherrera.com/en/dashboard');
    assert.equal(new Headers(init?.headers).get('authorization'),null);
    assert.equal(init?.redirect,'error');
    return new Response(tag('en'),{headers:{'content-type':'text/html'}});
  });
  assert.deepEqual(result,data);
  await assert.rejects(readPublicDashboard('es',commit,async()=>new Response('no',{status:503})));
});

test('marker uses the economic date of the archived sector model even with its legacy display label', () => {
  const historical=JSON.parse(readFileSync(new URL('../dashboard/sector-risk-published.json',import.meta.url),'utf8'));
  const risk=metricsFromRiskHistory(JSON.parse(readFileSync(new URL('../dashboard/risk-history-seed.json',import.meta.url),'utf8')));
  for (const locale of ['es','en'] as const) {
    const rendered=visibilityMarker(locale,commit,null,null,[],risk,{...historical.quantRisk,sectorPublicationHash:sha});
    const p=readVisibilityMarker('<div data-operations-observations="'+rendered+'">',locale,commit);
    assert.deepEqual(p['sector-models'],{date:historical.cutoffDate,hash:sha,values:[18.44,17.49]});
    assert.equal(p['historical-risk'].date,'2026-11-20');
  }
});
test('NOT_DUE with missing visible values or hash cannot hide broken delivery', () => {
  const sector={...good,process:'sector-models' as const,status:'PENDING_SOURCE' as const,error:'NOT_DUE' as const};
  const broken={...data,'sector-models':{date:'2026-12-02',hash:null,values:[null,null]}};
  assert.equal(evaluate(sector,now,{es:broken,en:broken}).cause,'PUBLIC_EDITION_UNPROVEN');
  assert.match(evaluate(sector).impact,/No new session is due/);
});
test('selective evening retry preserves morning slot identity and never creates a missing primary', () => {
  const facts={previousDate:null,effectiveDate:'2026-12-01',dataHash:sha,sourceRevision:null,stages:good.stages,error:null};
  const checkedAt=new Date('2026-12-02T18:30:00Z');
  const first={...good,process:'capital-flows' as const,runId:'early',startedAt:'2026-12-02T07:33:00.000Z',
    finishedAt:'2026-12-02T07:34:00.000Z',effectiveDate:'2026-12-01',status:'PARTIAL' as const};
  const retry={...first,runId:'evening',retryOf:'early',retriedItems:['ewj' as const],status:'PUBLISHED' as const,
    startedAt:'2026-12-02T17:35:00.000Z',finishedAt:'2026-12-02T17:36:00.000Z',
    items:(['sp500','gold','btc','eth','ewj'] as const).map(id=>({...facts,id,status:'PUBLISHED' as const}))};
  const obs=Object.fromEntries(Object.entries(data).map(([k,p])=>[k,{...p,date:'2026-12-01'}])) as PublicObservations;
  const visible={es:obs,en:obs};
  const result=operationalCheck(first.process,checkedAt,since,journal(first,retry),visible);
  assert.equal(result.status,'PUBLISHED');
  assert.equal(result.checks?.initialRunId,'early');
  assert.equal(result.checks?.retryOf,'early');
  assert.equal(result.checks?.lateStartSeconds,0);
  assert.equal(operationalCheck(first.process,checkedAt,since,journal(retry),visible).cause,'PRIMARY_EXECUTION_UNVERIFIED');
});

test('Hobby may invoke before the configured minute within the specified hour', () => {
  for (const [process,hour] of [['ofr-fsi','17'],['historical-risk','23'],['sector-models','23']] as const) {
    const startedAt='2026-12-02T'+hour+':02:00.000Z';
    const at=new Date('2026-12-02T'+hour+':04:00.000Z');
    const r={...good,process,startedAt,finishedAt:null,status:'RUNNING' as const};
    const row=operationalCheck(process,at,since,journal(r),pages);
    assert.equal(row.status,'RUNNING');
    assert.equal(row.checks?.scheduledDate,'2026-12-02');
    assert.equal(row.checks?.lateStartSeconds,0);
  }
});

test('BTC waiting before second sync, missing after deadline, and unresolved incident in next cycle', () => {
  const priorDay='2026-12-01', currentDay='2026-12-02';
  const items=(['sp500','gold','btc','eth','ewj'] as const).map(id=>({
    id,previousDate:priorDay,effectiveDate:id==='btc'?priorDay:currentDay,dataHash:sha,
    sourceRevision:null,stages:good.stages,error:null,status:id==='btc'?'PENDING_SOURCE' as const:'PUBLISHED' as const,
  }));
  const r:OperationReceipt={...good,process:'capital-flows',runId:'today',scheduledDate:'2026-12-03',targetSession:currentDay,
    startedAt:'2026-12-03T07:25:00.000Z',finishedAt:'2026-12-03T07:26:00.000Z',items,status:'PENDING_SOURCE'};
  const obs={...data,btc:{...data.btc,date:priorDay}}, pages={es:obs,en:obs};
  const earlier:OperationReceipt={...r,runId:'yesterday',scheduledDate:currentDay,targetSession:priorDay,
    startedAt:'2026-12-02T17:15:00.000Z',finishedAt:'2026-12-02T17:16:00.000Z',
    status:'PARTIAL',error:'TRANSPORT',items:items.map(i=>i.id==='ewj'?{...i,status:'RETAINED',error:'TRANSPORT'}:i)};
  const check=(at:string,openIncident:OperationReceipt|null,current=r)=>operationalCheck(r.process,new Date(at),since,
    {...journal(earlier,current),openIncident},pages);
  assert.equal(check('2026-12-03T09:59:59Z',null).intervention,false);
  const overdue=check('2026-12-03T10:00:00Z',null);
  assert.equal(overdue.cause,'STALE');assert.deepEqual(overdue.affected,['btc']);
  for (const current of [r,{...r,status:'RUNNING' as const,finishedAt:null}]) {
    const row=check('2026-12-03T07:27:00Z',earlier,current);
    assert.equal(row.cause,'TRANSPORT');assert.deepEqual(row.affected,['ewj']);assert.equal(row.intervention,true);
    assert.equal(row.checks?.producerStatus,current.status);
    assert.equal(row.checks?.openIncident?.runId,earlier.runId);
  }
  const schedule=readFileSync(new URL('../../.github/workflows/dashboard-operations-watch.yml',import.meta.url),'utf8');
  const match=schedule.match(/cron: '(\d+) (\d+) \* \* \*'/);
  assert.ok(match);
  const scanMinute=Number(match[2])*60+Number(match[1]);
  assert.ok(scanMinute>18*60+20 && scanMinute<23*60,'single daily check after recovery window and before the next night slot');
});

test('one retained receipt can coexist with stale data, a different edition and locale drift', () => {
  const held={...good,status:'RETAINED' as const,error:'TRANSPORT' as const};
  const old={...data,mcclellan:{...data.mcclellan,date:'2026-11-25'}};
  const row=evaluate(held,now,{es:old,en:data});
  assert.deepEqual([row.status,row.cause],['RETAINED','TRANSPORT']);
  assert.deepEqual(row.checks?.deliveryIssues,['LOCALE_MISMATCH','PUBLIC_EDITION_MISMATCH','STALE']);
  assert.deepEqual(operationalCheck(good.process,now,since,journal(held),{es:null,en:data}).checks?.deliveryIssues,
    ['PUBLIC_READ_UNAVAILABLE']);
  assert.deepEqual(evaluate(good).checks?.deliveryIssues,[]);
});

test('a partial check keeps independent vehicle causes and dates without private source fields', () => {
  const item={previousDate:null,dataHash:sha,sourceRevision:'not-for-display',stages:blankStages(),status:'RETAINED' as const};
  const row=evaluate({...good,process:'capital-flows',status:'PARTIAL',error:'STALE',scheduledDate:'2026-12-03',
    startedAt:'2026-12-03T07:25:00.000Z',finishedAt:'2026-12-03T07:26:00.000Z',
    items:[{...item,id:'ewj',effectiveDate:'2026-11-25',error:'TRANSPORT'},
      {...item,id:'eth',effectiveDate:'2026-12-01',error:'PARTIAL_SOURCE'}]});
  assert.deepEqual(row.checks?.vehicles,[
    {id:'ewj',status:'RETAINED',effectiveDate:'2026-11-25',error:'TRANSPORT'},
    {id:'eth',status:'RETAINED',effectiveDate:'2026-12-01',error:'PARTIAL_SOURCE'}]);
  assert.deepEqual(row.affected,['ewj','eth']);
});

test('spot is observed through both existing pages without treating the market close as a FRED deadline', async () => {
  const {inspectVixSpot}=await import('./supervisor.ts');
  const at=new Date('2027-01-01T18:49:00Z');
  const sector=JSON.parse(readFileSync(new URL('../dashboard/sector-risk-published.json',import.meta.url),'utf8'));
  const risk=metricsFromRiskHistory(JSON.parse(readFileSync(new URL('../dashboard/risk-history-seed.json',import.meta.url),'utf8')));
  const read=async (locale:'es'|'en')=>{
    const tag=visibilityMarker(locale,commit,null,null,[],risk,sector.quantRisk,null,
      {latestVix:16.82,lastObservationDate:'2026-12-30',dataStatus:'automated'});
    const html='<div data-operations-observations="'+tag+'">';
    assert.equal(readVisibilityMarker(html,locale,commit).vixSpot,undefined);
    return readPublicDashboard(locale,commit,async()=>new Response(html,{headers:{'content-type':'text/html'}}));
  };
  const [es,en]=await Promise.all([read('es'),read('en')]);
  assert.deepEqual(es.vixSpot,{date:'2026-12-30',level:16.82,status:'automated'});
  assert.deepEqual(inspectVixSpot(at,{es,en}),{es:'2026-12-30',en:'2026-12-30',parity:true,
    marketClose:'2026-12-31',gap:1,status:'BEHIND_CLOSE'});
  const current={...es,vixSpot:{...es.vixSpot!,date:'2026-12-31'}};
  assert.equal(inspectVixSpot(at,{es:current,en:current}).status,'ALIGNED');
  for (const [spot,status] of [[{status:'delayed'},'DELAYED'],[{level:null},'UNAVAILABLE'],
    [{date:'2027-01-01'},'UNVERIFIED']] as const) {
    const page={...current,vixSpot:{...current.vixSpot,...spot}};
    assert.equal(inspectVixSpot(at,{es:page,en:page}).status,status);
    assert.equal(inspectVixSpot(at,{es:current,en:page}).status,'LOCALE_MISMATCH');
  }
  assert.equal(inspectVixSpot(at,{es,en:{...en,vixSpot:{...en.vixSpot!,level:19}}}).status,'LOCALE_MISMATCH');
  assert.equal(inspectVixSpot(at,{es:null,en}).status,'UNVERIFIED');
  assert.equal(inspectVixSpot(at,pages).status,'UNVERIFIED');
  const withSpot={...data,vixSpot:es.vixSpot};
  assert.deepEqual(evaluate(good,now,{es:withSpot,en:data}),evaluate(good));
});
