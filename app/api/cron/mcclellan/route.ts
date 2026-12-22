import { authorizeProductionCron, executeHostedProcess } from "@/lib/operations/hosted";
import { statusHttpCode } from "@/lib/operations/receipts";
import { latestRiskSession } from "@/lib/dashboard/risk-history-source";
import { publishedBreadthBlob, runScheduledBreadth } from "@/lib/dashboard/scheduled-dashboard-models";
import { invalidatePublishedModel } from "@/lib/dashboard/model-cache-invalidation";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const denied = authorizeProductionCron(request);
  if (denied) return denied;
  const asOf = new Date().toISOString(), target = latestRiskSession(asOf);
  const receipt = await executeHostedProcess("mcclellan",target,request,async () => {
    const result = await runScheduledBreadth(target,asOf);
    return invalidatePublishedModel("mcclellan",result);
  });
  const result = {status:receipt.status,runId:receipt.runId,refreshRequested:["PUBLISHED","UNCHANGED"].includes(receipt.status) && receipt.stages.validated === true,
    cutoffDate:receipt.effectiveDate,sourceCommit:receipt.sourceRevision,retainedPrevious:receipt.status === "RETAINED",
    dataHash:receipt.dataHash,receiptPersisted:receipt.receiptPersisted};
  const sourceBlob = await publishedBreadthBlob(receipt.dataHash,receipt.sourceRevision);
  console.info("[dashboard:mcclellan:cron]", {...result,sourceBlob,scheduledUserAgent:receipt.schedulerClaim});
  return Response.json(result,{status:statusHttpCode(receipt.status),headers:{"Cache-Control":"no-store"}});
}
