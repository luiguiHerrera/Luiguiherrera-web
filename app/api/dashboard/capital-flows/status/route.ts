import { getPublishedCapitalFlows } from '@/lib/dashboard/get-published-capital-flows';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET() {
  const models = await getPublishedCapitalFlows();
  return Response.json({ checkedAt: new Date().toISOString(), assets: models.map(model => ({
    asset: model.id, universe: model.vehicles, cutoffDate: model.cutoffDate,
    latestClosedSession: model.latestClosedSession ?? null, closedSessionsBehind: model.closedSessionsBehind ?? null,
    status: model.refreshStatus, refreshMode: model.refreshMode ?? null, retrievedAt: model.retrievedAt ?? null,
    ...(model.operationStatus ? {operationStatus:model.operationStatus} : {}),
    ...(model.id === 'eth' && model.coverage ? {latestPartial:model.coverage.latestPartial} : {}),
    sourceHash: model.sourceHash ?? null, methodology: model.methodology ?? null, sessions: model.points.length,
    lastRefreshError: model.lastRefreshError ?? null,
    comparisons: model.comparisons?.map(({ sessions, current, average }) => ({ sessions, current, average })),
  })) }, { headers: { 'Cache-Control': 'no-store' } });
}
