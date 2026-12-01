import "server-only";
import { createHash } from "node:crypto";
import { bundledStatisticalLevels, getStatisticalLevelsPageData } from "./get-statistical-levels-data";
import { createRuntimeSnapshot, runtimeDigest, SNAPSHOT_SCHEMA } from "./runtime-snapshot";
import { readPublishedText as readText, PublishedReadError, publishedReadFailure } from "./published-fetch";
import type { RuntimeSnapshot } from "./runtime-snapshot";
import type { AssetStatRecord, DailySeasonalityData, StatisticalLevelsManifest } from "./types";

type Source = typeof bundledStatisticalLevels;
type Selection = Parameters<typeof getStatisticalLevelsPageData>[0];
type FileEntry = { FILE: string; SNAPSHOT_SHA256: string; SCHEMA_VERSION: string };
type ProducerRun = {
  id: number; run_attempt: number; workflow_id: number; event: string; conclusion: string; head_branch: string; head_sha: string;
  repository: { id: number }; head_repository: { id: number }; run_started_at: string; updated_at: string;
};
type Push = { actor: { id: number }; ref: string; activity_type: string; before: string; after: string; timestamp: string };
type Publication = { revision: string; push: Push; run: ProducerRun };
type RunSummary = { id: number; completedAt: string; conclusion: string };
export type PublishedOperationalEvidence = {
  publishedAt: string | null;
  producerCompletedAt: string | null;
  producerRunId: number | null;
  latestCompletedRun: RunSummary | null;
  readFailure: string | null;
  producerFailureAt: string | null;
};
type ReceiptArtifact = { name: string; expired: boolean; digest: string; workflow_run: { id: number; head_sha: string }; };

const repo = "luiguiHerrera/Luiguiherrera-web";
const api = "https://api.github.com/repos/" + repo;
const runsUrl = api + "/actions/workflows/306145344/runs?branch=vercel-deployment&status=completed&per_page=50";
const activityUrl = api + "/activity?ref=refs%2Fheads%2Fvercel-deployment&actor=github-actions%5Bbot%5D&activity_type=push&per_page=50";
// Independently recovered from the hosted producer receipt for run 44139982306.
// Keep its immutable URL readable for existing tabs.
const seed = "c4bb2047ed54fd3c1fdd40f6fddd99ec187b31ce";
const seedHash = "d996f9e9d03f45e1612b951c3db58789a8cebae0d813cc5251300c382c116826";
const seedCutoff = "2026-11-17T17:47:55.286Z";
// Read back from sl-published-46168231488-1. Retains the audited November 28 cut
// during cold-start discovery outages. Each later cut still requires the live chain.
const lastCheckpoint = {
  revision: "d5aab59a96b45805fa2a8f9239886ea2992c6fd7",
  hash: "df004eba57b1425a38d7ee382fd212dae6b83415c23a6f5157636717e97da2b8",
  cutoff: "2026-11-28T17:06:11.829Z",
  publishedAt: "2026-11-28T17:10:12Z",
  producerCompletedAt: "2026-11-28T17:11:40Z",
  producerRunId: 46168231488,
};
// Only successfully read and verified publications enter this bounded, process-local
// index. Recovery still validates the current receipt and every file by SHA-256.
let verified: Publication[] = [];
const hashPattern = /^[a-f0-9]{64}$/;

function liveDataEnabled() {
  return (process.env.STAT_LEVELS_LIVE_DATA ?? (process.env.VERCEL === "1" ? "true" : "false")) === "true";
}

async function publications() {
  const [runsText, pushesText] = await Promise.all([readText(runsUrl, 600), readText(activityUrl, 600)]);
  const runs: ProducerRun[] = JSON.parse(runsText).workflow_runs;
  const pushes: Push[] = JSON.parse(pushesText);
  const authorized = runs.filter(run => run.workflow_id === 306145344 &&
    ["schedule","workflow_dispatch"].includes(run.event) && run.head_branch === "vercel-deployment" &&
    run.repository?.id === 1263772150 && run.head_repository?.id === 1263772150 && Number.isSafeInteger(run.id) &&
    Number.isFinite(Date.parse(run.run_started_at)) && Number.isFinite(Date.parse(run.updated_at)));
  const successful = authorized.filter(run => run.conclusion === "success");
  const latest = authorized.toSorted((a, b) => Date.parse(b.run_started_at) - Date.parse(a.run_started_at))[0];
  const latestCompletedRun: RunSummary | null = latest
    ? { id: latest.id, completedAt: latest.updated_at, conclusion: latest.conclusion } : null;
  const releases: Publication[] = [];
  for (const push of pushes) {
    if (push.actor?.id !== 41898282 || push.ref !== "refs/heads/vercel-deployment" || push.activity_type !== "push" ||
        !/^[a-f0-9]{40}$/.test(push.after)) continue;
    const timestamp = Date.parse(push.timestamp);
    const run = successful.find(r => r.head_sha === push.before && Date.parse(r.run_started_at) <= timestamp && timestamp <= Date.parse(r.updated_at));
    if (run) releases.push({ revision: push.after, push, run });
  }
  return { releases: releases.sort((a,b) => Date.parse(b.push.timestamp) - Date.parse(a.push.timestamp)), latestCompletedRun };
}

async function discover() {
  try {
    const result = await publications();
    // Independently cached GitHub responses may come from an older successful read.
    // Recover only demonstrably later proofs; an explicit current rejection wins.
    const latest = result.latestCompletedRun;
    const ahead = latest ? verified.filter(entry => Date.parse(entry.run.updated_at) > Date.parse(latest.completedAt) &&
      !result.releases.some(candidate => candidate.revision === entry.revision)) : [];
    if (ahead.length) {
      return { releases: [...ahead, ...result.releases], latestCompletedRun: null, failure: "DISCOVERY_BEHIND_VERIFIED_RELEASE" };
    }
    return { ...result, failure: null as string | null };
  } catch (error) {
    const failure = publishedReadFailure(error);
    console.error("Statistical Levels release list unavailable.", failure);
    return { releases: verified, latestCompletedRun: null, failure };
  }
}

function remember(publication: Publication) {
  verified = [...verified.filter(entry => entry.revision !== publication.revision), publication]
    .sort((a,b) => Date.parse(b.push.timestamp) - Date.parse(a.push.timestamp)).slice(0, 3);
}

async function verifyReceipt(publication: Publication) {
  const { run } = publication;
  const result = JSON.parse(await readText(api + "/actions/runs/" + run.id + "/artifacts", 600));
  const named = result.artifacts.filter((a: ReceiptArtifact) => a.name === "sl-published-" + run.id + "-" + run.run_attempt &&
    !a.expired && a.workflow_run?.id === run.id && a.workflow_run.head_sha === run.head_sha && /^sha256:[a-f0-9]{64}$/.test(a.digest));
  if (named.length !== 1) throw new Error("Missing successful producer readback receipt");
}

function checkHash(text: string, expected: string) {
  if (createHash("sha256").update(text).digest("hex") !== expected) throw new Error("Statistical Levels checksum mismatch");
}

async function hostedSource(revision: string, publication?: Publication) {
  const base = "https://raw.githubusercontent.com/" + repo + "/" + revision + "/lib/statistical-levels/generated";
  const [bytes] = await Promise.all([readText(base + "-provenance.json", 86400), publication && verifyReceipt(publication)]);
  if (revision === seed) checkHash(bytes, seedHash);
  if (revision === lastCheckpoint.revision) checkHash(bytes, lastCheckpoint.hash);
  const meta = JSON.parse(bytes);
  if (meta.SCHEMA_VERSION !== "statistical-levels.provenance.v1" || meta.RAW_ARCHIVE_ACCESS_CLASS !== "PRIVATE_S3_DURABLE" ||
      meta.SOURCE_STATE !== "COMMITTED" || !hashPattern.test(meta.CONFIG?.RAW_ARCHIVE_SEAL_SHA256) ||
      !Number.isFinite(Date.parse(meta.GENERATED_AT)) || meta.snapshots?.length !== 81) throw new Error("Invalid production provenance");
  if (publication && (meta.GENERATOR_COMMIT !== publication.push.before ||
      Date.parse(meta.GENERATED_AT) > Date.parse(publication.push.timestamp) ||
      meta.GENERATED_AT.slice(0, 10) !== publication.push.timestamp.slice(0, 10))) throw new Error("Snapshot does not belong to producer run");
  const hashes = new Map<string, string>();
  for (const entry of meta.snapshots as FileEntry[]) {
    if (!hashPattern.test(entry.SNAPSHOT_SHA256) || entry.SCHEMA_VERSION !== "statistical-levels.snapshot.v3" || hashes.has(entry.FILE)) {
      throw new Error("Invalid snapshot file inventory");
    }
    hashes.set(entry.FILE, entry.SNAPSHOT_SHA256);
  }
  async function file<T>(name: string): Promise<T> {
    const expected = hashes.get(name);
    if (!expected) throw new Error("Missing snapshot file");
    const data = await readText(base + "/" + name, 86400);
    checkHash(data, expected);
    return JSON.parse(data);
  }
  const manifest = await file<StatisticalLevelsManifest>("manifest.json");
  if (manifest.catalog.length !== 40 || !manifest.baseline || manifest.baseline.id !== meta.BASELINE_ID ||
      manifest.baseline?.cutoff !== meta.GENERATED_AT) throw new Error("Invalid snapshot manifest");
  const records: RuntimeSnapshot["records"] = {};
  for (const {ticker} of manifest.catalog) {
    const asset = hashes.get("assets/" + ticker + ".json"), seasonality = hashes.get("seasonality/" + ticker + ".json");
    if (!/^[A-Z0-9.-]{1,12}$/.test(ticker) || Object.hasOwn(records,ticker) || !asset || !seasonality) throw new Error("Invalid ticker inventory");
    records[ticker] = { asset, seasonality };
  }
  const descriptor = { schema: SNAPSHOT_SCHEMA, revision, manifest_sha256: hashes.get("manifest.json")!, records } as const;
  const snapshot = { ...descriptor, id: await runtimeDigest(descriptor) };
  const source: Source = { getManifest: async () => manifest,
    getAsset: ticker => file<AssetStatRecord>("assets/" + ticker + ".json"),
    getSeasonality: ticker => file<DailySeasonalityData>("seasonality/" + ticker + ".json") };
  return { source, snapshot, cutoff: manifest.baseline.cutoff };
}

async function bundledSource() {
  const source = bundledStatisticalLevels;
  const snapshot = await createRuntimeSnapshot(await source.getManifest(), source.getAsset, source.getSeasonality);
  return { source, snapshot };
}

export async function loadPublishedPage(selection: Selection) {
  // The approved archive replay can include a fuller explorer at the same cutoff.
  // Keep that immutable dataset until a genuinely newer producer release exists.
  const bundledCutoff = Date.parse((await bundledStatisticalLevels.getManifest()).baseline?.cutoff ?? '');
  const newerThanBundled = (cutoff: string) => !Number.isFinite(bundledCutoff) || Date.parse(cutoff) > bundledCutoff;
  let readFailure: string | null = null;
  let latestCompletedRun: RunSummary | null = null;
  function evidence(publishedAt: string | null, producerCompletedAt: string | null, producerRunId: number | null): PublishedOperationalEvidence {
    const latest = latestCompletedRun;
    const producerFailureAt = latest && ["failure", "timed_out", "cancelled"].includes(latest.conclusion) &&
      Date.parse(latest.completedAt) > (producerCompletedAt ? Date.parse(producerCompletedAt) : bundledCutoff)
      ? latest.completedAt : null;
    return { publishedAt, producerCompletedAt, producerRunId, latestCompletedRun: latest, producerFailureAt, readFailure };
  }
  if (liveDataEnabled()) {
    const discovery = await discover();
    readFailure = discovery.failure;
    latestCompletedRun = discovery.latestCompletedRun;
    const candidates = discovery.releases.filter(entry => Date.parse(entry.push.timestamp) > Date.parse(seedCutoff));
    const recent = candidates.slice(0, 3);
    // If three later publications are unusable, a previously verified older cut from
    // this same authorized index is preferable to the deployment's recovery copy.
    const prior = candidates.slice(3).find(entry => verified.some(item => item.revision === entry.revision));
    if (prior) recent.push(prior);
    let checkpointRejected = false;
    for (const entry of recent) {
      try {
        const { source, snapshot, cutoff } = await hostedSource(entry.revision, entry);
        if (cutoff >= seedCutoff && newerThanBundled(cutoff)) {
          const data = await getStatisticalLevelsPageData(selection, source);
          remember(entry);
          return { data, snapshot, publication: evidence(entry.push.timestamp, entry.run.updated_at, entry.run.id) };
        }
      } catch (error) {
        if (!(error instanceof PublishedReadError)) {
          verified = verified.filter(item => item.revision !== entry.revision);
          if (entry.revision === lastCheckpoint.revision) checkpointRejected = true;
        }
        readFailure ??= publishedReadFailure(error);
        console.error("Statistical Levels could not read verified release", entry.revision, publishedReadFailure(error));
      }
    }
    // Live proof takes precedence. A rejected new release cannot self-authorize as a checkpoint.
    if (newerThanBundled(lastCheckpoint.cutoff) && !checkpointRejected) try {
      const { source, snapshot } = await hostedSource(lastCheckpoint.revision);
      return { data: await getStatisticalLevelsPageData(selection, source), snapshot,
        publication: evidence(lastCheckpoint.publishedAt, lastCheckpoint.producerCompletedAt, lastCheckpoint.producerRunId) };
    } catch (error) {
      readFailure ??= publishedReadFailure(error);
      console.error("Statistical Levels checkpoint unavailable.", publishedReadFailure(error));
    }
    if (newerThanBundled(seedCutoff)) try {
      const { source, snapshot } = await hostedSource(seed);
      return { data: await getStatisticalLevelsPageData(selection, source), snapshot, publication: evidence(null, null, null) };
    } catch (error) {
      readFailure ??= publishedReadFailure(error);
      console.error("Statistical Levels archive unavailable. Using bundled snapshot.", publishedReadFailure(error));
    }
  }
  const { source, snapshot } = await bundledSource();
  return { data: await getStatisticalLevelsPageData(selection, source), snapshot, publication: evidence(null, null, null) };
}

export async function sourceForSnapshot(id: string, revision: string | null) {
  if (revision) {
    if (!liveDataEnabled()) return null;
    const checkpoint = revision === seed || revision === lastCheckpoint.revision;
    const discovery = checkpoint ? null : await discover();
    const entry = discovery?.releases.find(p => p.revision === revision);
    if (!entry && !checkpoint) {
      if (discovery?.failure) throw new PublishedReadError(discovery.failure);
      return null;
    }
    const hosted = await hostedSource(revision, entry);
    return hosted.snapshot.id === id ? hosted : null;
  }
  const local = await bundledSource();
  return local.snapshot.id === id ? local : null;
}
