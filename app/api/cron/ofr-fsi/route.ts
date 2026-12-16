import { authorizeProductionCron, executeHostedProcess } from "@/lib/operations/hosted";
import { statusHttpCode } from "@/lib/operations/receipts";
import { expectedOfrObservation } from "@/lib/dashboard/operations-targets";
import { runScheduledOfr } from "@/lib/dashboard/scheduled-dashboard-models";
import { invalidatePublishedModel } from "@/lib/dashboard/model-cache-invalidation";

import { recoverScheduledFlows } from "@/lib/dashboard/scheduled-flows";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET(request: Request) {
  const denied = authorizeProductionCron(request);
  if (denied) return denied;
  const asOf = new Date().toISOString(), target = expectedOfrObservation(asOf);
  const primary = executeHostedProcess("ofr-fsi",target,request,async () => {
    const result = await runScheduledOfr(target,asOf);
    return invalidatePublishedModel("ofr-fsi",result);
  });
  const [receipt, recovery] = await Promise.all([primary, recoverScheduledFlows(request).catch(() => ({
    process:"capital-flows",status:"VERIFICATION_FAILED",error:"UNKNOWN",receiptPersisted:false,
  }))]);
  return Response.json(recovery ? {...receipt,flowRecovery:recovery} : receipt,{status:statusHttpCode(receipt.status),headers:{"Cache-Control":"no-store"}});
}
