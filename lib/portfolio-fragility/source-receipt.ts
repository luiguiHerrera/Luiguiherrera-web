export const REGISTRY = 'b42ff24463e798a1c8c6427ccd054c9d08225ce4c0dd49e96db52d4ed1c4e380';
const method = '04d99e5184f99e8b05769df32654d64151dc5a9b62ab23149554b967289943e6';
const ranges = {
  '1Y': {start:'2025-01-30',sessions:252,calendar:'cc9c2816186c8e90f87d1f34fe254412c661c2aad0a4638b7486ed2d16cc42ac'},
  MAX: {start:'2023-12-28',sessions:524,calendar:'c2f821e02ad35ac43c9b3d9328583452b973a1e263fee8d39ea5911f12d9a720'},
};
const listings = new Map([
  ['PFL:US:US78462F1030','SPY'],['PFL:US:US46090E1038','QQQ'],['PFL:US:US4642874329','TLT'],
  ['PFL:US:US78463V1070','GLD'],['PFL:US:US4642868487','EWJ'],['PFL:US:US4642871846','FXI'],
]);
const basis = 'YAHOO_ADJUSTED_RETURN_LEVEL';
const profile = 'pfl-yahoo-adjusted-source/1.0.0';
function object(value:unknown): Record<string,unknown> {
  if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('schema');
  return value as Record<string,unknown>;
}
async function sha256(value:string) {
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash),b => b.toString(16).padStart(2,'0')).join('');
}
function asBinary64(value:number) {
  const bytes=new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0,value,false);
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
export async function inspectSourceReceipt(text:string) {
  if (new TextEncoder().encode(text).length > 2_000_000) throw new Error('size');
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
    const ticker=typeof a.asset_id === 'string' ? listings.get(a.asset_id) : undefined;
    if (!ticker || seen.has(ticker) || a.display_ticker !== ticker || a.source !== 'YAHOO' || a.currency !== 'USD' ||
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
    return {ticker,count:values.length,first:values[0].value,last:values[values.length-1].value};
  }));
  return {start:range.start,end,series,fileHash:await sha256(text),basis,profile,method};
}
