import {revalidateTag} from 'next/cache.js';
import {operationStatusTag} from './status-tag.ts';
import {createHash, timingSafeEqual} from 'node:crypto';
import { BlobError, BlobPreconditionFailedError } from '@vercel/blob';
import { get, put, withProducerWrites } from './production-blob.ts';
import {JournalIntegrityError, isOperationJournal, makeInitialReceipt, recoverOperationalFlows, runOperationalProcess, unverified} from './journal.ts';
import type {FlowRecoveryWork, OperationStore} from './journal.ts';
import {operationProcesses, scheduledDateFor, statusHttpCode, withinOperationSlot} from './receipts.ts';
import type {OperationJournal, OperationalOutcome, OperationReceipt, ProcessId, RunResult} from './receipts.ts';

const digest = (s:string) => createHash('sha256').update(s).digest('hex');
const maxBytes = 512_000;
const journalPath = (process:ProcessId) => {
  if(!operationProcesses.includes(process)) throw new Error('Unknown operational producer');
  return `dashboard-operations/production/v1/${process}.json`;
};

export function matchesBearer(request: Request, secret:string | undefined):boolean {
  if(!secret) return false;
  const header = request.headers.get('authorization');
  if(!header || header.length>8192) return false;
  const hash = (value:string)=>new TextEncoder().encode(digest(value));
  return timingSafeEqual(hash(header),hash(`Bearer ${secret}`));
}
const json = (body:unknown, status:number) => Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export function authorizeProductionCron(request:Request):Response | null {
  if(process.env.VERCEL_ENV!=='production') return json({error:'Producer disabled in this environment'},403);
  if(process.env.CRON_SECRET === process.env.OPERATIONS_READ_SECRET || !matchesBearer(request,process.env.CRON_SECRET)) return json({error:'Unauthorized'},401);
  return null;
}
export function encodeJournal(journal:OperationJournal): string {
  const sha256=digest(JSON.stringify(journal));
  const body=JSON.stringify({sha256,journal});
  if(Buffer.byteLength(body)>maxBytes) throw new Error('Operational journal exceeds limit');
  return body;
}
export function decodeJournal(body:string, owner:ProcessId): OperationJournal {
  if(Buffer.byteLength(body)>maxBytes) throw new Error('Operational journal exceeds limit');
  let stored;
  try { stored=JSON.parse(body); } catch { throw new JournalIntegrityError('Malformed operational journal'); }
  if(!stored || !isOperationJournal(stored.journal,owner) || stored.sha256!==digest(JSON.stringify(stored.journal))) {
    throw new JournalIntegrityError('Operational journal failed integrity checks');
  }
  return stored.journal;
}
function strongEtag(value:string | null): boolean {
  return typeof value === 'string' && /^"[!#-~]+"$/.test(value);
}
export function createOperationStore(transport = {get,put}):OperationStore { return {
  async read(id){
    const value=await transport.get(journalPath(id),{access:'private',useCache:false,headers:{'Accept-Encoding':'identity'},abortSignal:AbortSignal.timeout(3500)});
    if(!value) return null;
    if(value.statusCode!==200 || !value.stream || !strongEtag(value.blob.etag) || value.blob.size>maxBytes) throw new Error('Unreadable journal');
    const reader=value.stream.getReader();
    const chunks:Uint8Array[]=[];
    let size=0;
    try {
      while(true) {
        const part=await reader.read();
        if(part.done) break;
        size+=part.value.byteLength;
        if(size>maxBytes) {await reader.cancel(); throw new Error('Journal exceeds read limit');}
        chunks.push(part.value);
      }
    } finally {reader.releaseLock();}
    return {journal:decodeJournal(Buffer.concat(chunks).toString('utf8'),id),etag:value.blob.etag};
  },
  async write(id,journal,etag){
    if(!isOperationJournal(journal,id)) throw new Error('Invalid operational journal');
    if(etag!==null && !strongEtag(etag)) throw new Error('Unusable operation journal version');
    await transport.put(journalPath(id),encodeJournal(journal),{access:'private',allowOverwrite:etag!==null,
      ...(etag!==null?{ifMatch:etag}:{}),addRandomSuffix:false,contentType:'application/json',
      cacheControlMaxAge:60,abortSignal:AbortSignal.timeout(3500)});
  },
  isConflict(e){return e instanceof BlobPreconditionFailedError || e instanceof BlobError && /already exists/i.test(e.message);},
}; }
const store=createOperationStore();
export async function readHostedJournal(id:ProcessId):Promise<OperationJournal|null> {
  if(process.env.VERCEL_ENV!=='production') throw new Error('Hosted journal restricted to production');
  return (await store.read(id))?.journal??null;
}
type Work = (started:OperationReceipt)=>Promise<OperationalOutcome>;
export async function executeHostedProcess(id:ProcessId,targetSession:string|null,request:Request,work:Work):Promise<RunResult> {
  const sha=process.env.VERCEL_GIT_COMMIT_SHA;
  const options={process:id,targetSession,commit:sha && /^[a-f0-9]{40}$/.test(sha)?sha:null,
    schedulerClaim:request.headers.get('user-agent')==='vercel-cron/1.0'};
  if(authorizeProductionCron(request)) return unverified(makeInitialReceipt(options),'AUTHORIZATION',new Date());
  const result = await withProducerWrites(id, () => runOperationalProcess({...options,store},work));
  expirePublicStatus(result);
  return result;
}
export async function runHostedProcess(id:ProcessId,targetSession:string|null,request:Request,work:Work):Promise<Response> {
  const denied=authorizeProductionCron(request);
  if(denied) return denied;
  const result=await executeHostedProcess(id,targetSession,request,work);
  return json(result,statusHttpCode(result.status));
}

/** Invoked inside the existing OFR slot. Never creates a primary flows receipt. */
export async function recoverHostedFlows(request:Request, work:FlowRecoveryWork):Promise<RunResult|null> {
  const now=new Date();
  const sha=process.env.VERCEL_GIT_COMMIT_SHA;
  const options={process:'capital-flows' as const,targetSession:null,commit:sha && /^[a-f0-9]{40}$/.test(sha)?sha:null,
    schedulerClaim:request.headers.get('user-agent')==='vercel-cron/1.0'};
  if(authorizeProductionCron(request)) return unverified(makeInitialReceipt(options),'AUTHORIZATION',now);
  const day=scheduledDateFor('capital-flows',now);
  if(!options.schedulerClaim || !withinOperationSlot('ofr-fsi', day, now.getTime())) return null;
  try {
    const first=(await readHostedJournal('capital-flows'))?.recent.find(r=>r.scheduledDate===day);
    const result = first ? await withProducerWrites('capital-flows', () => recoverOperationalFlows({...options,store},first.runId,work)) : null;
    if (result) expirePublicStatus(result);
    return result;
  } catch (e) {
    return unverified(makeInitialReceipt(options),e instanceof JournalIntegrityError?'INTEGRITY':'STORAGE',now);
  }
}

function expirePublicStatus(result: RunResult) {
  if (result.duplicate) return;
  try { revalidateTag(operationStatusTag(result.process), {expire:0}); }
  catch {
    // The durable receipt already exists. Cache delivery is verified separately by the supervisor.
    console.warn('[dashboard:operations] Public status cache invalidation failed', {process:result.process});
  }
}
