import {runScheduledFlows} from '@/lib/dashboard/scheduled-flows';
import {authorizeProductionCron} from '@/lib/operations/hosted';
import {statusHttpCode} from '@/lib/operations/receipts';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  const denied = authorizeProductionCron(request);
  if (denied) return denied;
  const receipt = await runScheduledFlows(request);
  const results = receipt.items?.map(item => item.stages.validated && item.stages.readBack
    ? {asset:item.id, validated:true, cutoffDate:item.effectiveDate}
    : {asset:item.id, validated:false, retainedPrevious:item.status === 'RETAINED'}) ?? [];
  console.info('[dashboard:capital-flows:cron]', {results, scheduledUserAgent:receipt.schedulerClaim});
  return Response.json({refreshRequested:results.some(item => item.validated), results, receipt},
    {status:statusHttpCode(receipt.status), headers:{'Cache-Control':'no-store'}});
}
