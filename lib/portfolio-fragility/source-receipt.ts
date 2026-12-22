import { isIsoDate } from './engine.ts';
import { HISTORY_CATALOG, R1_REGISTRY, R1_BASIS, R1_PROFILE } from './history-catalog.ts';
export const REGISTRY = R1_REGISTRY;
// Exact output bytes of the two independent local R1 operations in the acquisition report.
const controlledCaptures = new Set([
  'f2e0bd8d3ff0805167c9281309665b72715b343209382358e7ecba90e73871c5',
  '86957dbb27b24935a58e4977bf70013a782f437469c2ac62f0a8ddfb8c8aa912',
]);
const method = '04d99e5184f99e8b05769df32654d64151dc5a9b62ab23149554b967289943e6';
const ranges = {
  '1Y': {start:'2025-01-30',sessions:252,calendar:'cc9c2816186c8e90f87d1f34fe254412c661c2aad0a4638b7486ed2d16cc42ac'},
  MAX: {start:'2023-12-28',sessions:524,calendar:'c2f821e02ad35ac43c9b3d9328583452b973a1e263fee8d39ea5911f12d9a720'},
};
const listings = new Map(HISTORY_CATALOG.filter(row=>row.profile === R1_PROFILE).map(row=>[row.id,row]));
const basis = R1_BASIS, profile = R1_PROFILE;
function object(value:unknown): Record<string,unknown> {
  if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('schema');
  return value as Record<string,unknown>;
}
const r1Stack = {python:'3.12.13',curl_cffi:'0.16.3',pandas:'3.0.5',numpy:'2.5.3',yfinance:'1.6.0'};
const authorities = {methodology_canonical_sha256:method,authority_manifest_sha256:'21b5287b529f97aa14da264d5d38c64d22b951473acc005f794156709858cb21',
  source_contract_sha256:'7abb7ea0bd1a64539f79aeea663aa52c77425bb15710fae2858609ddcc566032',incorporated_contract_sha256:'debcc76c318b8807e131b192305f67ada679d95f0e0d3a93aafcd409c6b00851'};
function requireDeclaredFields(raw:unknown, expected:Record<string,string|number|boolean>) {
  if (raw === undefined) return;
  const data=object(raw);
  if (Object.entries(expected).some(([k,v])=>data[k]!==v)) throw new Error('inconsistent acquisition');
}
function utcInstant(value:unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(value) ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,19) !== value.slice(0,19)) throw new Error('vintage');
  return value;
}
async function sha256(value:string | ArrayBuffer) {
  const hash = await crypto.subtle.digest('SHA-256',typeof value === 'string' ? new TextEncoder().encode(value) : value);
  return Array.from(new Uint8Array(hash),b => b.toString(16).padStart(2,'0')).join('');
}
function asBinary64(value:number) {
  const bytes=new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0,value,false);
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
export async function inspectSourceReceipt(input:string | ArrayBuffer) {
  const size=typeof input === 'string' ? new TextEncoder().encode(input).length : input.byteLength;
  if (size > 2_000_000) throw new Error('size');
  const text=typeof input === 'string' ? input : new TextDecoder('utf-8',{fatal:true}).decode(input);
  const p = object(JSON.parse(text));
  if (p.status !== 'PREVIEW_READY' || p.methodology_id !== 'pfl-methodology/1.1.0' || p.methodology_digest !== method ||
      p.basis_id !== basis || p.source_profile_id !== profile || p.weights_transmitted !== false ||
      object(p.registry).registry_digest !== REGISTRY || (p.range !== 'MAX' && p.range !== '1Y')) throw new Error('profile');
  const range = ranges[p.range], end = '2026-01-30';
  const requested = object(p.requested), layers = object(p.layers);
  if (requested.start !== range.start || requested.end !== end || layers.production_source_profile_activated !== false ||
      layers.production_methodology_runtime_activated !== false || layers.local_candidate_runtime_admission !== true || layers.connector_conformance !== 'PASS' || layers.source_behavior !== 'PASS') throw new Error('scope');
  if (!Array.isArray(p.assets) || p.assets.length < 1 || p.assets.length > listings.size) throw new Error('assets');
  const seen = new Set<string>();
  const series = await Promise.all(p.assets.map(async (value:unknown) => {
    const a=object(value), q=object(a.qualification), acq=object(a.acquisition), coverage=object(a.coverage);
    const identity = typeof a.asset_id === 'string' ? listings.get(a.asset_id) : undefined;
    const ticker=identity?.ticker;
    if (!identity || !ticker || seen.has(ticker) || a.display_ticker !== ticker || a.source !== 'YAHOO' || a.currency !== 'USD' ||
        a.acquisition_status !== 'ACQUIRED' || a.basis_id !== basis || a.source_profile_id !== profile || acq.returned_symbol !== ticker ||
        q.profile_conformance_for_attachment !== 'QUALIFIED_CANDIDATE_EVIDENCE' || q.connector_evidence_status !== 'COMPLETE' ||
        q.listing_qualification !== 'PASS' || q.calendar_inception_qualification !== 'PASS' || !['PASS','PASS_WITH_LIMITATION'].includes(String(q.action_qualification)) ||
        !Array.isArray(q.qualification_gaps) || q.qualification_gaps.length || !Array.isArray(a.levels) || a.levels.length !== range.sessions ||
        coverage.actual_start !== range.start || coverage.actual_end !== end || coverage.observation_count !== range.sessions) throw new Error('series');
    seen.add(ticker);
    const values=a.levels.map((row:unknown) => {
      const level=object(row);
      if (typeof level.value !== 'number' || !Number.isFinite(level.value) || level.value <= 0 || typeof level.date !== 'string') throw new Error('level');
      return {date:level.date,value:level.value};
    });
    const dates=values.map(row=>row.date);
    const [calendar,dateHash,levelHash]=await Promise.all([
      sha256(dates.join('\n')),
      sha256(JSON.stringify(['a',dates.map(date=>['s',date])])),
      sha256(JSON.stringify(['a',values.map(row=>['n',asBinary64(row.value)])])),
    ]);
    if (calendar !== range.calendar || dateHash !== acq.native_date_list_sha256 || levelHash !== acq.native_adj_close_sha256) throw new Error('integrity');
    const claimed = {provider:'YAHOO',requested_symbol:ticker,interval:'1d',methodology_id:'pfl-methodology/1.1.0',basis_id:basis,source_profile_id:profile};
    if (Object.entries(claimed).some(([key,expected]) => key in acq && acq[key] !== expected) ||
        (acq.endpoint!==undefined && !['query1','query2'].some(host=>acq.endpoint==='https://'+host+'.finance.yahoo.com/v8/finance/chart/'+ticker))) throw new Error('identity');
    requireDeclaredFields(q.capture_stack,r1Stack); requireDeclaredFields(acq.stack,r1Stack);
    requireDeclaredFields(acq.authority_digests,authorities); requireDeclaredFields(q.authority_digests,authorities);
    requireDeclaredFields(acq.actual_bounds,{first:range.start,last:end,count:range.sessions});
    requireDeclaredFields(acq.request_bounds,{start_inclusive:range.start,end_inclusive:end});
    requireDeclaredFields(acq.request_flags,{interval:'1d',auto_adjust:false,back_adjust:false,actions:true,repair:false,rounding:false});
    const acquired = acq.capture_completed_at===undefined ? null : utcInstant(acq.capture_completed_at);
    if (acquired && (acquired.slice(0,10) < end || Date.parse(acquired)>Date.now())) throw new Error('vintage');
    if (acq.capture_started_at!==undefined && (!acquired || Date.parse(utcInstant(acq.capture_started_at))>Date.parse(acquired))) throw new Error('vintage');
    for (const digest of [a.source_vintage, acq.raw_response_sha256]) {
      if (digest !== undefined && (typeof digest !== 'string' || !/^[0-9a-f]{64}$/.test(digest))) throw new Error('digest');
    }
    return {ticker,identity,count:values.length,first:values[0].value,last:values[values.length-1].value, values,
      acquired: typeof acquired === 'string' ? acquired : null, priceHash:levelHash,
      rawHash:typeof acq.raw_response_sha256==='string' ? acq.raw_response_sha256 : null,
      vintage:typeof a.source_vintage==='string' ? a.source_vintage : null};
  }));
  const fileHash=await sha256(input);
  return {start:range.start,end,series,fileHash,basis,profile,method, controlledCapture:controlledCaptures.has(fileHash),
    synthetic:p.data_nature==='SYNTHETIC' || p.synthetic===true};
}

export type SourceReceiptEvidence = Awaited<ReturnType<typeof inspectSourceReceipt>>;

export function receiptAtDate(receipt:SourceReceiptEvidence, asOf?: string | null) {
  const valid = asOf != null && isIsoDate(asOf);
  return receipt.series.map(({ values, ...series }) => {
    const eligible=asOf == null ? values : valid ? values.filter(row=>row.date<=asOf) : [];
    return {...series, count:eligible.length, start:eligible.at(0)?.date ?? null, end:eligible.at(-1)?.date ?? null,
      first:eligible.at(0)?.value ?? null,last:eligible.at(-1)?.value ?? null};
  });
}
