import { cache } from "react";
import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache.js";

import { getBtcEtfFlowsData } from "@/lib/dashboard/adapters/btc-etf-flows";
import { getGldFlowPressure } from "@/lib/dashboard/adapters/gld-flow-pressure";
import { getRadarRows } from "@/lib/dashboard/adapters/radar";
import { getSectorEtfsData } from "@/lib/dashboard/adapters/sector-etfs";
import { getVixData } from "@/lib/dashboard/adapters/vix";
import { getVixTermStructureData } from "@/lib/dashboard/adapters/vix-term-structure";
import { buildRegimeSummary } from "@/lib/dashboard/regime-scoring";
import type { DashboardData } from "@/lib/dashboard/types";
import { getMcClellanData } from "./get-mcclellan-data";
import { getPublishedCapitalFlows } from "./get-published-capital-flows";

async function loadCommonDashboardSnapshot() {
  const [btcEtfFlows, vixData, vixTermStructure, gldFlowPressure, breadth, publishedFlows] = await Promise.all([
    getBtcEtfFlowsData(),
    getVixData(),
    getVixTermStructureData(),
    getGldFlowPressure(),
    getMcClellanData(),
    getPublishedCapitalFlows(),
  ]);
  return {btcEtfFlows,vixData,vixTermStructure,gldFlowPressure,breadth,publishedFlows,capturedAt:new Date().toISOString()};
}

const captureLifetimeSeconds = 300;
type MarketCapture = Awaited<ReturnType<typeof loadCommonDashboardSnapshot>>;
let lastCapture: MarketCapture | undefined;
let refreshing: Promise<MarketCapture> | undefined;

function captureMarketSources() {
  // The stale read and Next's background refresh can arrive together in this
  // instance. Both must observe the same set of source results.
  refreshing ??= loadCommonDashboardSnapshot().then(capture => {
    lastCapture = capture;
    return capture;
  }).finally(() => { refreshing = undefined; });
  return refreshing;
}

const readSharedCapture = unstable_cache(captureMarketSources.bind(undefined),
  ['dashboard-shared-market-snapshot-v8-capture-age'], {
    revalidate: captureLifetimeSeconds, tags: ['dashboard-shared-market-snapshot'],
  });

function isRecentCapture(capture: MarketCapture | undefined): capture is MarketCapture {
  const age = Date.now() - Date.parse(capture?.capturedAt ?? '');
  return age >= 0 && age < captureLifetimeSeconds * 1000;
}

async function getSharedDashboardSnapshot() {
  const shared = await readSharedCapture();
  if (isRecentCapture(shared)) return shared;
  // Next can serve an expired aggregate on the first request after inactivity.
  // Its embedded availability flags were evaluated at its capture time.
  return isRecentCapture(lastCapture) ? lastCapture : captureMarketSources();
}

export const getDashboardData=cache(async():Promise<DashboardData>=>{
  const [common,sectorEtfs]=await Promise.all([getSharedDashboardSnapshot(),getSectorEtfsData()]);
  const {btcEtfFlows,vixData,vixTermStructure,gldFlowPressure,breadth,publishedFlows,capturedAt}=common;
  const regimeSummary=buildRegimeSummary({btcEtfFlows,sectorRotation:sectorEtfs.rotation,vix:vixData});
  const data:DashboardData={
    dashboardModules:[sectorEtfs.module,vixData.module,btcEtfFlows.module],
    crossSignalRadar:getRadarRows(),regimeSummary,sectorModule:sectorEtfs.module,
    sectorRotation:sectorEtfs.rotation,quantRisk:sectorEtfs.quantRisk,vix:vixData,vixTermStructure,
    btcEtfFlows,ethEtfFlows:null,gldFlowPressure,
  };
  const flows=publishedFlows;
  const id=createHash("sha256").update(JSON.stringify({data,breadth,flows})).digest("hex");
  return {...data,marketContext:{id,capturedAt,breadth,flows}};
});

