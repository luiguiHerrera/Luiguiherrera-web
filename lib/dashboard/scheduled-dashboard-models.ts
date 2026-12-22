import "server-only";
import { legacySlot } from "./legacy-operation-slot";
import { buildMcClellanData, fetchMcClellanSource } from "./mcclellan-source.mjs";
import { fetchHistoricalRiskSource, metricsFromRiskHistory } from "./risk-history-source";
import { compareOfrHistory, ofrHandover, refreshOfrFsiSnapshot } from "./ofr-fsi-source";
import { ofrSeed, OFR_FSI_CACHE_TAG } from "./get-ofr-fsi-data";
import { MCCLELLAN_CACHE_TAG } from "./get-mcclellan-data";
import { readRetainedRiskHistory } from "./get-historical-risk";
import type { HistoricalRiskMetrics } from "./risk-metric-types";
import { type RiskHistorySource } from "./risk-history-source";
import { type McClellanSource } from "./mcclellan-source.mjs";
import type { McClellanPreviewData } from "./mcclellan-preview-types";
import type { OfrFsiSnapshot } from "./ofr-fsi";
import type { OperationalOutcome } from "../operations/receipts";
import { productionEditionStore } from "./private-operation-edition";
import { DataAttemptError, hashData, publishEdition, type Edition } from "./operation-edition";
import { ofrWithinReleaseWindow } from "./operations-targets";

function ofrEdition(snapshot: OfrFsiSnapshot): Edition<OfrFsiSnapshot> {
  const latest = snapshot.dataset.observations.filter(point => point.fsi !== null).at(-1);
  if (!latest || !snapshot.sourceHash) throw new DataAttemptError("INVALID_DATA", true);
  return {value:snapshot,date:latest.date,hash:snapshot.sourceHash,acquiredAt:snapshot.retrievedAt};
}
export function runScheduledOfr(target: string, asOf: string) {
  return publishEdition(productionEditionStore("ofr-fsi"), {
    target,
    initial:async () => {
      const legacy = await legacySlot<OfrFsiSnapshot>([OFR_FSI_CACHE_TAG,"full-history"],OFR_FSI_CACHE_TAG);
      return ofrEdition(ofrHandover(ofrSeed, legacy, asOf));
    },
    async fetch(previous) {
      const model = await refreshOfrFsiSnapshot(previous?.value ?? ofrSeed,fetch,() => new Date(asOf),(reason,acquired) => { throw new DataAttemptError(reason,acquired); });
      return ofrEdition(model);
    },
    continuous:(a,b) => compareOfrHistory(a.dataset,b.dataset) !== null,
    allowPending:cut => ofrWithinReleaseWindow(cut,asOf),
  });
}

function breadthEdition(source: McClellanSource, asOf: string): Edition<McClellanPreviewData> {
  const model = buildMcClellanData(source,asOf);
  // sourceBlob attests to all original bytes; ignore acquisition time when
  // comparing economic editions, but distinguish revisions to historical counts.
  const hash = hashData(JSON.stringify([model.points,model.declaredTotal,model.closedCandidates]));
  return {date:model.cutoffDate,acquiredAt:source.retrievedAt ?? model.sourceGeneratedAt,hash,
    revision:model.sourceCommit,value:{...model,publicationHash:hash}};
}
export function runScheduledBreadth(target: string, asOf: string): Promise<OperationalOutcome> {
  return publishEdition(productionEditionStore("mcclellan"), {
    target,
    initial:async () => {
      const old = await legacySlot<McClellanSource>([MCCLELLAN_CACHE_TAG,"closed-sessions"],MCCLELLAN_CACHE_TAG);
      return old ? breadthEdition(old,asOf) : null;
    },
    async fetch() {
      try { return breadthEdition(await fetchMcClellanSource({asOf}),asOf); }
      catch (error) {
        if (error && typeof error === "object" && "validatedSource" in error && error.validatedSource) {
          throw new DataAttemptError("STALE",true);
        }
        throw error;
      }
    },
    continuous:(a,b) => {
      const surviving = new Set(b.points.map(p=>p.date));
      const first = b.points[0]?.date;
      const newDates = b.points.filter(p => p.date > a.cutoffDate).length;
      if (!first || a.points.filter(p => p.date < first).length > newDates) return false;
      return a.points.every(p=>p.date < first || surviving.has(p.date));
    },
  });
}

function riskEdition(source: RiskHistorySource, value: HistoricalRiskMetrics) {
  if (value.absorption.status !== "available" || value.spy.status !== "available") throw new DataAttemptError("PARTIAL_SOURCE",true);
  const hash = hashData(JSON.stringify([source.cutoffDate,source.spy,source.sectors]));
  return {date:source.cutoffDate,acquiredAt:source.acquiredAt,hash,value:{...value,publicationHash:hash,
    // Preserve identities/hashes, not the underlying licensed quote arrays.
    inputs:source.provenance.map(({symbol,sha256})=>({symbol,sha256})),
  }};
}
export function runScheduledAdjustedRisk(target: string, asOf: string) {
  return publishEdition(productionEditionStore("historical-risk"), {
    target,
    initial:async () => {
      const prior = await readRetainedRiskHistory(asOf);
      return prior ? riskEdition(prior.source,prior.metrics) : null;
    },
    fetch:async () => {
      const current = await fetchHistoricalRiskSource({asOf});
      return riskEdition(current,metricsFromRiskHistory(current,asOf));
    },
  });
}

export async function publishedBreadthBlob(hash: string | null, revision: string | null): Promise<string | null> {
  if (!hash || !revision) return null;
  try {
    const current = (await productionEditionStore("mcclellan").read())?.edition;
    return current?.hash === hash && current.revision === revision ? current.value.sourceBlob : null;
  } catch { return null; }
}
