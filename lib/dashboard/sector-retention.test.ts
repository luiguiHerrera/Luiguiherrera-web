import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createSectorPublicationReader,createSectorReadView,sectorSnapshotHash,SECTOR_RETAINED_NOTE} from './sector-retention.ts';
import {translateDashboardText} from './translate-dashboard-copy.ts';
import type {SectorPublication} from './sector-retention.ts';
import {buildSectorResult,buildUnavailableSectorResult,SECTOR_ETFS} from './adapters/sector-data-core.ts';
import {requireCompleteSectorSnapshot,SectorDataUnavailableError} from './adapters/sector-etfs.ts';
import {buildQuantRiskPresentation} from './quant-risk-presentation.ts';
import {buildRiskOverview} from './risk-overview.ts';
import type {SectorEtfsResult} from './adapters/sector-data-core.ts';

const recovery=JSON.parse(readFileSync(new URL('./sector-risk-published.json',import.meta.url),'utf8'));
const seed={...buildUnavailableSectorResult('No original rankings recovered'),quantRisk:recovery.quantRisk} as SectorEtfsResult;
const day=86_400_000,initial=Date.parse('2026-11-27T09:00:00Z');
function complete(cutoff='2026-11-25',now=initial){
 const end=Date.parse(cutoff+'T12:00:00Z');
 const histories=SECTOR_ETFS.map((etf,i)=>({...etf,closeConvention:'close' as const,latestDate:cutoff,
   prices:Array.from({length:100},(_,n)=>({date:new Date(end-(99-n)*day).toISOString().slice(0,10),close:100+i+0.1*n+Math.sin(n*.3+i)*2}))}));
 return buildSectorResult(histories,now);
}
function harness(){
 let clock=initial,record:{value:SectorPublication;etag:string}|null=null,version=0,writes=0,offline=false;
 class Conflict extends Error{}class StorageFailure extends Error{}
 const values=new Map<string,unknown>();
 const store={read:async()=>{if(offline)throw new StorageFailure();return structuredClone(record);},
   write:async(value:SectorPublication,etag?:string)=>{
     if(offline)throw new StorageFailure();
     if(record?record.etag!==etag:etag!==undefined)throw new Conflict();
     record={value:structuredClone(value),etag:String(++version)};writes++;return record.etag;
   },isConflict:(e:unknown)=>e instanceof Conflict,isUnavailable:(e:unknown)=>e instanceof StorageFailure};
 const cache={get:async(key:string)=>values.get(key),set:async(key:string,value:unknown)=>{values.set(key,structuredClone(value));}};
 const reader=(load:()=>Promise<SectorEtfsResult>,backup:SectorEtfsResult|null=seed)=>createSectorPublicationReader({store,cache,seed:backup,load,
   validate:requireCompleteSectorSnapshot,isSourceError:e=>e instanceof SectorDataUnavailableError,now:()=>clock});
 return {reader,record:()=>structuredClone(record!),writes:()=>writes,advance:(ms=day+1)=>{clock+=ms;},
   importRecord:(published:SectorPublication)=>{record={value:structuredClone(published),etag:String(++version)};values.clear();},
   cold:()=>values.clear(),offline:()=>{offline=true;},corrupt:()=>{record!.value.snapshot.rotation!.sectors.pop();}};
}
test('the recovered published output identifies eleven governed ETFs and keeps its original date and metrics',()=>{
 assert.deepEqual([...recovery.provenance.universe].sort(),SECTOR_ETFS.map(x=>x.symbol).sort());
 assert.equal(recovery.cutoffDate,'2026-11-25');assert.equal(seed.quantRisk.ewmaVolAnnualized,18.438774625801035);
 assert.equal(seed.quantRisk.garchVolForecast,17.490960941838164);
 assert.equal(seed.rotation,null,'a model result must not fabricate individual histories or rankings');
});
test('public sector reads keep their newest validated close when the archive goes backwards',async t=>{
  const now=Date.parse('2026-12-22T23:45:00Z');
  function record(cutoffDate:string):SectorPublication {
    const capturedAt=cutoffDate+'T23:45:00Z';
    const snapshot=complete(cutoffDate,Date.parse(capturedAt));
    return {schemaVersion:1,kind:'complete',cutoffDate,snapshot,capturedAt,lastAttemptAt:capturedAt,
      snapshotHash:sectorSnapshotHash(snapshot),state:'complete'};
  }
  const older=record('2026-12-18'), newer=record('2026-12-21'), latest=record('2026-12-22');
  for(const first of ['archive','cache']){
    await t.test(first,async()=>{
      let stored:SectorPublication|null=first==='archive'?newer:null;
      let cached=first==='cache'?newer:null;
      let archiveReads=0,cacheReads=0,cacheWrites=0;
      const read=createSectorReadView({seed,now:()=>now,validate:requireCompleteSectorSnapshot,
        isSourceError:e=>e instanceof SectorDataUnavailableError,
        store:{read:async()=>{archiveReads++;return stored&&{value:stored,etag:'local'};},
          write:async()=>assert.fail('public read wrote to archive'),isConflict:()=>false,isUnavailable:()=>false},
        cache:{get:async()=>{cacheReads++;return cached;},set:async(_key,value)=>{cacheWrites++;cached=value as SectorPublication;}}});
      const seen=await read();
      assert.equal(seen.quantRisk.sectorPublicationHash,newer.snapshotHash);
      stored=older;
      const [held,concurrent]=await Promise.all([read(),read()]);
      assert.deepEqual(concurrent,held);
      assert.equal(held.quantRisk.lastUpdated,seen.quantRisk.lastUpdated);
      assert.equal(held.quantRisk.sectorPublicationHash,newer.snapshotHash);
      assert.equal(held.quantRisk.refreshStatus,'retained');
      assert.equal(cached?.snapshotHash,newer.snapshotHash);
      assert.equal(cacheWrites,first==='archive'?1:0);
      stored=latest;
      const recovered=await read();
      assert.equal(recovered.quantRisk.sectorPublicationHash,latest.snapshotHash);
      assert.equal(recovered.quantRisk.refreshStatus,'current');
      assert.equal(archiveReads,3);assert.equal(cacheReads,first==='cache'?1:0);
    });
  }
});
test('sector retention notes distinguish a pending update from a provider response in both languages',()=>{
  assert.equal(SECTOR_RETAINED_NOTE,'Se conserva el último corte sectorial validado con su fecha original. Actualización pendiente.');
  assert.equal(translateDashboardText(SECTOR_RETAINED_NOTE),'The last validated sector snapshot is retained with its original date. Update pending.');
  const legacy='Se conserva el último corte sectorial validado con su fecha original. Actualización pendiente: la fuente no ha devuelto un nuevo corte completo válido.';
  assert.equal(translateDashboardText(legacy),'The last validated sector snapshot is retained with its original date. Update pending: the source has not returned a new complete valid snapshot.');
});
test('quota failure retains every validated metric and date across cold instances and both locales',async()=>{
 const h=harness();const expected=complete();let calls=0;
 const get=h.reader(async()=>{calls++;return expected;});await get();const original=h.record().value;
 h.advance();h.cold();
 const failed=h.reader(async()=>{calls++;return buildUnavailableSectorResult('Alpha Vantage XLK provider response');});
 const retained=await failed();assert.equal(calls,2);
 assert.equal(retained.quantRisk.refreshStatus,'retained');assert.equal(retained.quantRisk.dataStatus,'delayed');
 assert.equal(retained.quantRisk.lastUpdated,expected.quantRisk.lastUpdated);
 for(const key of ['ewmaVolAnnualized','garchVolForecast','averageCorrelation21d','averageCorrelation63d','sectorDispersion1w','sectorDispersion1m'] as const)
   assert.equal(retained.quantRisk[key],expected.quantRisk[key]);
 assert.equal(h.record().value.snapshotHash,original.snapshotHash);assert.deepEqual(h.record().value.snapshot,original.snapshot);
 h.cold();const cold=await h.reader(async()=>assert.fail('daily failure must not query again'))();
 assert.deepEqual(cold,retained);
 for(const locale of ['es','en'] as const){
   const p=buildQuantRiskPresentation(cold.quantRisk,locale);assert.ok(p.primaryMetrics.every(m=>m.available));
   assert.match(p.status,/conservado|retained/);assert.match(p.interpretation,/Actualización pendiente|Update pending/);
   const overview=buildRiskOverview({quantRisk:cold.quantRisk,vixSpot:null,vixTermStructure:null},locale);
   assert.equal(overview.find(x=>x.id==='ewma-garch')?.available,true);
   assert.match(overview.find(x=>x.id==='ewma-garch')!.detail!,/Corte conservado|Retained snapshot/);
 }
});
test('incomplete coverage, null models and backwards dates never replace a complete publication',async()=>{
 const h=harness();const original=complete();await h.reader(async()=>original)();
 const broken=structuredClone(original);broken.rotation!.sectors.pop();
 h.advance();await h.reader(async()=>broken)();assert.deepEqual(h.record().value.snapshot,original);
 const invalid=structuredClone(original);invalid.quantRisk.garchVolForecast=null;
 h.advance();await h.reader(async()=>invalid)();assert.deepEqual(h.record().value.snapshot,original);
 h.advance();await h.reader(async()=>complete('2026-11-24',Date.parse('2026-11-25T09:00:00Z')))();assert.deepEqual(h.record().value.snapshot,original);
});
test('a dated complete result remains visible after seven days and a recovered source replaces it',async()=>{
 const h=harness();const original=complete();await h.reader(async()=>original)();
 h.advance(9*day);const kept=await h.reader(async()=>buildUnavailableSectorResult('Provider quota'))();
 assert.equal(kept.quantRisk.ewmaVolAnnualized,original.quantRisk.ewmaVolAnnualized);
 assert.equal(kept.quantRisk.refreshStatus,'retained');assert.equal(kept.rotation!.sectors.length,11);
 h.advance();const fresh=complete('2026-12-04',initial+10*day);
 const recovered=await h.reader(async()=>fresh)();assert.equal(recovered.quantRisk.refreshStatus,'current');
 assert.equal(recovered.quantRisk.lastRefreshError,undefined);assert.equal(h.record().value.snapshotHash,sectorSnapshotHash(fresh));
});
test('the initial published model survives a quota response without inventing sector rankings',async()=>{
 const h=harness();const value=await h.reader(async()=>buildUnavailableSectorResult('Provider quota'))();
 assert.equal(value.quantRisk.ewmaVolAnnualized,seed.quantRisk.ewmaVolAnnualized);
 assert.equal(value.quantRisk.refreshStatus,'retained');assert.equal(value.rotation,null);
 assert.equal(h.record().value.kind,'published-risk');
 assert.equal(value.quantRisk.retrievedAt,undefined, 'recovery time is not a provider acquisition');
});
test('only the absence of every valid backup yields unavailable; storage failure preserves a known backup',async()=>{
 const empty=harness();empty.offline();
 const unavailable=await empty.reader(async()=>assert.fail('no unreadable archive overwrite'),null)();
 assert.equal(unavailable.quantRisk.dataStatus,'unavailable');
 const h=harness();h.offline();const kept=await h.reader(async()=>assert.fail('no overwrite while storage is unreadable'))();
 assert.equal(kept.quantRisk.refreshStatus,'retained');assert.equal(kept.quantRisk.garchVolForecast,seed.quantRisk.garchVolForecast);
});
test('a daily file reservation coalesces independent instances before any provider request',async()=>{
 const h=harness();let finish!:(value:SectorEtfsResult)=>void,calls=0;
 const slow=h.reader(()=>{calls++;return new Promise(resolve=>{finish=resolve;});});
 const first=slow();await new Promise(resolve=>setImmediate(resolve));h.cold();
 const second=await h.reader(async()=>{calls++;return complete();})();
 assert.equal(second.quantRisk.refreshStatus,'retained');assert.equal(calls,1);
 finish(complete());assert.equal((await first).quantRisk.refreshStatus,'current');
});
test('programming failures propagate, and a corrupt complete archive is never overwritten',async()=>{
 const h=harness();const failure=new TypeError('Programming bug');await assert.rejects(h.reader(async()=>{throw failure;})(),e=>e===failure);
 const other=harness();await other.reader(async()=>complete())();other.advance();other.cold();other.corrupt();
 const writes=other.writes();const value=await other.reader(async()=>assert.fail('corrupt archive must not be replaced'))();
 assert.equal(value.quantRisk.refreshStatus,'retained');assert.equal(other.writes(),writes);
});

test('a same-close partial revision cannot erase a complete history even with all eleven symbols',async()=>{
 const h=harness();const original=complete();
 await h.reader(async()=>original)();
 // Both weekend reads expect Friday's closing session after the daily retry interval.
 h.advance();const friday=complete('2026-11-27',initial+day);await h.reader(async()=>friday)();
 h.advance();
 const shortened=structuredClone(friday);shortened.rotation!.sectors[0].dailyReturns.shift();
 const value=await h.reader(async()=>shortened)();
 assert.equal(value.quantRisk.refreshStatus,'retained');
 assert.deepEqual(h.record().value.snapshot,friday);
});

test('full publications require the model, module and rotation dates to identify the eleven closing observations', () => {
  const snapshot = complete();
  for (const component of ['module','rotation','quantRisk'] as const) {
    for (const label of ['', '2026-11-24', '2026-12-01', '2026-02-30', '2026-11-25 and 2026-11-24']) {
      const altered = structuredClone(snapshot);
      altered[component]!.lastUpdated = label;
      for (const allowStale of [false,true]) {
        assert.throws(() => requireCompleteSectorSnapshot(altered, initial, allowStale), SectorDataUnavailableError);
      }
    }
  }
  assert.equal(requireCompleteSectorSnapshot(snapshot, initial), snapshot);
  assert.equal(requireCompleteSectorSnapshot(snapshot, initial + 12 * day, true), snapshot);
});

test('a later model date cannot enter a cold archive or replace a validated publication', async () => {
  const altered = complete();
  altered.quantRisk.lastUpdated = '2026-12-01';
  const empty = harness();
  const unavailable = await empty.reader(async () => altered, null)();
  assert.equal(unavailable.quantRisk.dataStatus, 'unavailable');
  assert.equal(empty.writes(), 0);

  const withBackup = harness();
  const good = complete();
  await withBackup.reader(async () => good)();
  withBackup.advance();
  const next = complete('2026-11-27', initial + day);
  next.quantRisk.lastUpdated = '2026-12-01';
  const retained = await withBackup.reader(async () => next)();
  assert.equal(retained.quantRisk.refreshStatus, 'retained');
  assert.equal(retained.quantRisk.lastUpdated, good.quantRisk.lastUpdated);
  assert.deepEqual(withBackup.record().value.snapshot, good);
});

test('an intact legacy archive with inconsistent dates is replaced only by a fresh complete acquisition', async () => {
  for (const publishedDate of ['2026-12-01', 'date unavailable']) {
    const h = harness();
    const good = complete();
    await h.reader(async () => good)();
    const bad = h.record().value;
    bad.snapshot.quantRisk.lastUpdated = publishedDate;
    bad.snapshotHash = sectorSnapshotHash(bad.snapshot);
    if (publishedDate === 'date unavailable') Reflect.deleteProperty(bad, 'cutoffDate');
    else bad.cutoffDate = publishedDate;
    h.importRecord(bad);
    const writes = h.writes();
    const failed = await h.reader(async () => buildUnavailableSectorResult('source failure'))();
    assert.equal(failed.quantRisk.refreshStatus, 'retained');
    assert.equal(failed.quantRisk.lastUpdated, seed.quantRisk.lastUpdated);
    assert.deepEqual(h.record().value.snapshot, bad.snapshot);
    assert.equal(h.record().value.snapshotHash, bad.snapshotHash);
    assert.equal(h.record().value.cutoffDate, bad.cutoffDate);
    const failedWrites = h.writes();
    assert.equal(failedWrites, writes + 2, 'reserve and finish the daily attempt');
    h.cold();
    await h.reader(async () => assert.fail('separate instance must respect the failed daily attempt'))();
    assert.equal(h.writes(), failedWrites);

    h.advance(); h.cold();
    const replacement = complete('2026-11-27', initial + day);
    let release!: () => void;
    let acquired!: () => void;
    const sourceStarted = new Promise<void>(resolve => {acquired = resolve;});
    const sourceGate = new Promise<void>(resolve => {release = resolve;});
    const recovering = h.reader(async () => {
      acquired();
      await sourceGate;
      return replacement;
    })();
    await sourceStarted;
    h.cold();
    const competing = await h.reader(async () => assert.fail('an active repair already reserved these eleven requests'))();
    assert.equal(competing.quantRisk.lastUpdated, seed.quantRisk.lastUpdated);
    assert.equal(competing.quantRisk.refreshStatus, 'retained');
    release();
    const recovered = await recovering;
    assert.equal(recovered.quantRisk.refreshStatus, 'current');
    assert.equal(recovered.quantRisk.lastUpdated, replacement.quantRisk.lastUpdated);
    assert.equal(h.writes(), failedWrites + 2);
    assert.deepEqual(h.record().value.snapshot, replacement);
    h.cold();
    const reread = await h.reader(async () => assert.fail('fresh archive must be reused'))();
    assert.deepEqual(reread, recovered);
  }
});

test('a cold read predating the published model cannot present its future values as retained', async () => {
  const h = harness();
  h.advance(-3 * day); h.offline();
  const model = await h.reader(async () => assert.fail('storage is unavailable'))();
  assert.equal(model.quantRisk.dataStatus, 'unavailable');
  assert.equal(model.quantRisk.ewmaVolAnnualized, null);
  assert.equal(model.quantRisk.garchVolForecast, null);
  assert.equal(h.writes(), 0);
});
