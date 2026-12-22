import { novemberOfrFixture } from "./qa-ofr-november-fixture.mjs";
// Populate a disposable financial test build. No route is added to a tracked checkout.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,readFile,realpath,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const [treeArg] = process.argv.slice(2);
const tree = await realpath(treeArg);
const temporary = await realpath(process.env.RUNNER_TEMP || tmpdir());
assert.ok(tree.startsWith(temporary + path.sep) && !existsSync(path.join(tree,'.git')), 'Use a temporary source archive.');
const load = name => import(pathToFileURL(path.join(tree,'lib/dashboard',name)).href);
const {refreshOfrFsiSnapshot, OFR_FSI_SOURCE_URL} = await load('ofr-fsi-source.ts');
const {parseOfrFsiCsv, exportOfrFsiCsv} = await load('ofr-fsi.ts');
const {ofrFsiCopy} = await load('ofr-fsi-copy.ts');
const seed = novemberOfrFixture(JSON.parse(await readFile(path.join(tree,'lib/dashboard/ofr-fsi-published.json'),'utf8')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
assert.equal(hash(seed.csv),seed.sourceHash);
const clock = () => new Date('2026-12-02T18:00:00Z');
const rows = seed.csv.trimEnd().split(/\r?\n/);
assert.match(rows.at(-1),/^2026-11-27,/);
const next = rows.at(-1).split(',');
next[0] = '2026-11-30';
next[1] = (Number(next[1]) + 0.125).toFixed(3);
const restoredRows = [...rows,next.join(',')];
const revisedRows = [...restoredRows];
const correction = revisedRows.at(-2).split(',');
correction[1] = (Number(correction[1]) - 0.125).toFixed(3);
revisedRows[revisedRows.length-2] = correction.join(',');
const cases = [
  ['verified',seed.csv,200], ['outage',seed.csv,503],
  ['recovery',restoredRows.join('\n')+'\n',200], ['revision',revisedRows.join('\n')+'\n',200],
];
const folder = path.join(tree,'qa-ofr-private');
await mkdir(folder,{recursive:true});
let prior = {dataset:parseOfrFsiCsv(seed.csv),retrievedAt:seed.retrievedAt,sourceHash:seed.sourceHash,refreshStatus:'current'};
const oracle = {};
for (const [phase, csv, status] of cases) {
  const rejections = [];
  const snapshot = await refreshOfrFsiSnapshot(prior, async (url) => {
    assert.equal(url,OFR_FSI_SOURCE_URL);
    return new Response(status===200 ? csv : '', {status});
  },clock,(category,acquired)=>rejections.push({category,acquired}));
  const last = snapshot.dataset.observations.at(-1);
  assert.equal(snapshot.refreshStatus, phase==='outage' ? 'retained' : 'current');
  assert.equal(snapshot.sourceHash, hash(csv));
  assert.deepEqual(rejections, phase==='outage' ? [{category:'TRANSPORT',acquired:false}] : []);
  if (phase==='outage') {
    assert.equal(snapshot.sourceHash,prior.sourceHash);
    assert.equal(snapshot.retrievedAt,prior.retrievedAt);
  }
  if (phase==='recovery') assert.equal(snapshot.changes?.added,1);
  if (phase==='revision') assert.equal(snapshot.changes?.revised,1);
  const bytes = Buffer.from('\uFEFF'+exportOfrFsiCsv(snapshot.dataset));
  const {dataset,...metadata} = snapshot;
  oracle[phase] = {last:last.date,value:last.fsi,rows:dataset.observations.length, sourceHash:snapshot.sourceHash,
    status:snapshot.refreshStatus,retrievedAt:snapshot.retrievedAt,sha256:hash(bytes),bytes:bytes.length,
    retainedNotice:{es:ofrFsiCopy.es.retained,en:ofrFsiCopy.en.retained}};
  await writeFile(path.join(folder,phase+'.json'),JSON.stringify({csv,metadata}));
  prior=snapshot;
}
// An outage at a later clock instant must keep the actual prior acquisition time.
const later = await refreshOfrFsiSnapshot(prior,async()=>new Response('',{status:503}),
  ()=>new Date('2026-12-03T19:00:00Z'));
assert.equal(later.retrievedAt,prior.retrievedAt);
assert.equal(later.sourceHash,prior.sourceHash);
assert.equal(later.dataset,prior.dataset);
assert.equal(oracle.outage.sha256,oracle.verified.sha256);
assert.equal(oracle.revision.last,oracle.recovery.last);
assert.notEqual(oracle.revision.sha256,oracle.recovery.sha256);
await writeFile(path.join(folder,'oracle.json'),JSON.stringify(oracle,null,2));
const packed=existsSync(path.join(tree,'lib/dashboard/ofr-fsi-wire.ts'));
for (const locale of ['es','en']) {
const routeDir=path.join(tree,locale==='es'?'app/(es)':'app/en','qa-web031-state/[phase]');
await mkdir(routeDir,{recursive:true});
const page=`import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {notFound} from 'next/navigation';
import {parseOfrFsiCsv, type OfrFsiSnapshot} from '@/lib/dashboard/ofr-fsi';
${packed ? "import {packOfr} from '@/lib/dashboard/ofr-fsi-wire';\nimport {PackedFinancialEnvironmentCard} from '@/components/dashboard/FinancialEnvironmentCard';"
          : "import FinancialEnvironmentCard from '@/components/dashboard/FinancialEnvironmentCard';"}
export const dynamic = 'force-dynamic';
export default async function Fixture({params}:{params:Promise<{phase:string}>}) {
  const {phase} = await params;
  const locale = '${locale}';
  if (!['verified','outage','recovery','revision'].includes(phase)) notFound();
  const data=JSON.parse(await readFile(path.join(process.cwd(),'qa-ofr-private',phase+'.json'),'utf8'));
  const snapshot: OfrFsiSnapshot={...data.metadata,dataset:parseOfrFsiCsv(data.csv)};
  return <main lang={locale}>${packed ? '<PackedFinancialEnvironmentCard locale={locale} snapshot={packOfr(snapshot)} />' : '<FinancialEnvironmentCard locale={locale} snapshot={snapshot} />'}</main>;
}
`;
await writeFile(path.join(routeDir,'page.tsx'),page,{flag:'wx'});
}
console.log(JSON.stringify({fixture:'OFR real producer, controlled source',phases:Object.keys(oracle),packed}));
