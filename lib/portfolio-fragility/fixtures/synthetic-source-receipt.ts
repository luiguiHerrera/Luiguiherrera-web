import { createHash } from 'node:crypto';
import { REGISTRY } from '../source-receipt.ts';

// A constructed series exercises the independently pinned one-year session grid.
const closures = new Set('2025-02-17 2025-04-18 2025-05-26 2025-06-19 2025-07-04 2025-09-01 2025-11-27 2025-12-25 2026-01-01 2026-01-19'.split(' '));
const dates:string[]=[];
for(let time=Date.parse('2025-01-30T12:00Z');time<=Date.parse('2026-01-30T12:00Z');time+=86400000) {
  const day=new Date(time), iso=day.toISOString().slice(0,10);
  if(day.getUTCDay()!==0 && day.getUTCDay()!==6 && !closures.has(iso)) dates.push(iso);
}
const digest=(array:unknown[])=>createHash('sha256').update(JSON.stringify(['a',array])).digest('hex');
const levels=dates.map((date,i)=>({date,value:100+i}));
const profile='pfl-yahoo-adjusted-source/1.0.0', basis='YAHOO_ADJUSTED_RETURN_LEVEL';
const requested={start:dates[0],end:dates.at(-1)};
export function syntheticSourceReceipt(){return {data_nature:'SYNTHETIC',methodology_id:'pfl-methodology/1.1.0',methodology_digest:'04d99e5184f99e8b05769df32654d64151dc5a9b62ab23149554b967289943e6',status:'PREVIEW_READY',weights_transmitted:false,source_profile_id:profile,basis_id:basis,range:'1Y',requested,registry:{registry_digest:REGISTRY},layers:{source_behavior:'PASS',connector_conformance:'PASS',local_candidate_runtime_admission:true,production_source_profile_activated:false,production_methodology_runtime_activated:false},
  assets:[{asset_id:'PFL:US:US78462F1030',display_ticker:'SPY',source:'YAHOO',currency:'USD',acquisition_status:'ACQUIRED',basis_id:basis,source_profile_id:profile,
    qualification:{profile_conformance_for_attachment:'QUALIFIED_CANDIDATE_EVIDENCE',connector_evidence_status:'COMPLETE',listing_qualification:'PASS',calendar_inception_qualification:'PASS',action_qualification:'PASS_WITH_LIMITATION',qualification_gaps:[]},coverage:{actual_start:requested.start,actual_end:requested.end,observation_count:252},
    acquisition:{returned_symbol:'SPY',native_date_list_sha256:digest(dates.map(date=>['s',date])),native_adj_close_sha256:digest(levels.map(({value})=>{const b=Buffer.alloc(8);b.writeDoubleBE(value);return ['n',b.toString('hex')];}))},levels:structuredClone(levels)}]};}

