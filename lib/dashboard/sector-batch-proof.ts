import {createHash} from 'node:crypto';
import type {SectorBatch} from './adapters/sector-etfs.ts';
import {SECTOR_ETFS} from './adapters/sector-data-core.ts';
import {riskSessionDates} from './risk-history-source.ts';

const digest=(bytes:Uint8Array|string)=>createHash('sha256').update(bytes).digest('hex');
export class SectorProofError extends Error {}

// Recompute from original response bytes, independently of dashboard/math and buildQuantRiskData.
// The closed-form weighted sums also avoid reproducing the production recurrence.
export function proveSectorBatch(batch:SectorBatch){
  const dates=riskSessionDates(batch.start,batch.end);
  if(dates.length!==batch.observations || dates.length<64 || batch.sources.length!==SECTOR_ETFS.length)
    throw new SectorProofError('Sample mismatch');
  const legs=batch.sources.map((file,i)=>{
    const bytes=Buffer.from(file.raw,'base64');
    if(digest(Uint8Array.from(bytes))!==file.sha256 || file.symbol!==SECTOR_ETFS[i].symbol)throw new SectorProofError('Original identity or hash');
    const text=bytes.toString('utf8');
    // JSON.parse alone can silently collapse a duplicated date or closing-price member.
    const datedFields=text.match(/"\d{4}-\d{2}-\d{2}"\s*:/g)??[];
    if(datedFields.length!==100 || (text.match(/"4\. close"\s*:/g)??[]).length!==100
      || (text.match(/"2\. Symbol"\s*:/g)??[]).length!==1)throw new SectorProofError('Duplicate or absent source fields');
    const json=JSON.parse(text);
    const dated=Object.keys(json['Time Series (Daily)']??{}).sort();
    // All eleven long-listed ETFs predate the compact window. Detect a truncated prefix, which
    // calendar continuity alone cannot distinguish from a deliberately shorter sample.
    if(dated.length!==100 || dated.some(date=>date>batch.end) || file.observations!==100 || file.first!==dates[0])
      throw new SectorProofError('Incomplete finished compact source');
    if(json['Meta Data']?.['2. Symbol']!==file.symbol)throw new SectorProofError('Provider identity');
    const levels=dates.map(key=>Number(json['Time Series (Daily)']?.[key]?.['4. close']));
    if(!levels.every(x=>Number.isFinite(x)&&x>0))throw new SectorProofError('Missing closed-session quote');
    return levels.slice(1).map((next,j)=>(next-levels[j])/levels[j]);
  });
  const basket=legs[0].map((_,i)=>legs.reduce((s,leg)=>s+leg[i],0)/legs.length);
  const variance=(rows:number[])=>{
    const avg=rows.reduce((s,x)=>s+x,0)/rows.length;
    return rows.reduce((s,x)=>s+(x-avg)**2,0)/(rows.length-1);
  };
  const n=basket.length;
  const ewma=0.94**(n-21)*variance(basket.slice(0,21))+basket.slice(21).reduce((s,r,i)=>s+0.06*r*r*0.94**(n-22-i),0);
  const v=variance(basket);
  const garch=0.90**n*v+basket.reduce((s,r,i)=>s+(0.04*v+0.06*r*r)*0.90**(n-1-i),0);
  const model=batch.snapshot.quantRisk;
  const errors=[Math.abs(Math.sqrt(252*ewma)*100-(model.ewmaVolAnnualized??NaN)),
    Math.abs(Math.sqrt(252*garch)*100-(model.garchVolForecast??NaN))];
  if(!errors.every((error,i)=>Number.isFinite(error)&&error<=1e-10+1e-11*Math.abs(i?model.garchVolForecast!:model.ewmaVolAnnualized!)))
    throw new SectorProofError('Sector model outside independent tolerance');
  return {method:'original-closes-weighted-sums/1',annualization:252,observations:dates.length,
    ewmaAbsoluteErrorPct:errors[0],garchAbsoluteErrorPct:errors[1]};
}

export function sectorAcquisitionArchive(batch:SectorBatch,acquiredAt:string,commit:string,access:{reference:string;validThrough:string;requests:number}){
  const proof=proveSectorBatch(batch);
  const manifest={schema:'sector-acquisition/1' as const,source:'Alpha Vantage',endpoint:'TIME_SERIES_DAILY',
    outputsize:'compact',field:'4. close',currency:'USD',sessionCalendar:'NYSE',acquiredAt,commit,access,
    start:batch.start,end:batch.end,observations:batch.observations,proof,
    files:batch.sources.map(({symbol,sha256,first,last,observations})=>({symbol,sha256,first,last,observations}))};
  const manifestHash=digest(JSON.stringify(manifest));
  return {link:{schema:manifest.schema,manifestHash,sourceHashes:manifest.files.map(x=>x.sha256),
      start:manifest.start,end:manifest.end,observations:manifest.observations},
    body:JSON.stringify({manifest,originals:batch.sources.map(({symbol,raw})=>({symbol,base64:raw}))})};
}
