import { authorizeProductionCron, executeHostedProcess } from "@/lib/operations/hosted";
import { statusHttpCode } from "@/lib/operations/receipts";
import { latestRiskSession } from "@/lib/dashboard/risk-history-source";
import { runScheduledAdjustedRisk } from "@/lib/dashboard/scheduled-dashboard-models";
import { invalidatePublishedModel } from "@/lib/dashboard/model-cache-invalidation";
import { runScheduledVx } from "@/lib/dashboard/adapters/vix-term-structure";
import { runScheduledSectorRefresh } from "@/lib/dashboard/sector-scheduled";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  const denied = authorizeProductionCron(request);
  if (denied) return denied;
  const asOf = new Date().toISOString(), target = latestRiskSession(asOf);
  // Separate receipts and data stores. One failure cannot certify or suppress the other task.
  const [adjusted, sector, vx] = await Promise.all([
    executeHostedProcess("historical-risk",target,request,async () => {
      const result = await runScheduledAdjustedRisk(target,asOf);
      return invalidatePublishedModel("historical-risk",result);
    }),
    executeHostedProcess("sector-models",target,request,() => runScheduledSectorRefresh()),
    executeHostedProcess("cboe-vx",target,request,() => runScheduledVx(target)),
  ]);
  return Response.json({adjusted,sector,vx},{status:Math.max(...[adjusted,sector,vx].map(r=>statusHttpCode(r.status))),
    headers:{"Cache-Control":"no-store"}});
}
