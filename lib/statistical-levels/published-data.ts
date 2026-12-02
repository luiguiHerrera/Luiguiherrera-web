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
type VerifiedReceipt = { digest: string; validUntil: number };
type VerifiedPublication = Publication & { receipt: VerifiedReceipt; provenanceHash: string };
type ReceiptArtifact = { name: string; expires_at?: string; expired: boolean; digest: string; workflow_run: { id: number; head_sha: string }; };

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
  receiptDigest: "sha256:b9a08fccc5c944a57284f7da51b54bba7e34f3b79235c5b3e89da40112d7a36d",
  sourceRevision: "f6ccff3354d4f586f6f502b489fb5e90d28410d1",
  producerStartedAt: "2026-11-28T17:01:20Z",
  attempt: 1,
};
// Only successfully read and verified publications enter this bounded, process-local
// index. Recovery still validates the current receipt and every file by SHA-256.
let verified: VerifiedPublication[] = [];
// Removing authority must not erase the expected immutable hashes. Otherwise an
// unchanged bad receipt would be accepted on the very next successful HTTP request.
type OriginalProof = { runId: number; attempt: number; digest: string; provenanceHash: string; publishedAt: number; rejected: boolean };
const originalProofs = new Map<string,OriginalProof>();
let checkpointDenied = false;
const corruptFiles = new Map<string, Map<string,string>>();
function forget(revision: string) {
  verified = verified.filter(item => item.revision !== revision);
  const proof = originalProofs.get(revision);
  if (proof) proof.rejected = true;
  if (revision === lastCheckpoint.revision) checkpointDenied = true;
}
const hashPattern = /^[a-f0-9]{64}$/;

function liveDataEnabled() {
  return (process.env.STAT_LEVELS_LIVE_DATA ?? (process.env.VERCEL === "1" ? "true" : "false")) === "true";
}

async function publications() {
  // An outage in one index must not hide a contradictory record in the other.
  const [runIndex, pushIndex] = await Promise.allSettled([
    readText(runsUrl,600).then(text => {
      const rows = JSON.parse(text).workflow_runs;
      if (!Array.isArray(rows)) throw new Error("Invalid producer run index");
      return rows as ProducerRun[];
    }),
    readText(activityUrl,600).then(text => {
      const rows = JSON.parse(text);
      if (!Array.isArray(rows)) throw new Error("Invalid producer activity index");
      return rows as Push[];
    }),
  ]);
  const errors = [runIndex,pushIndex].flatMap(result => result.status === "rejected" ? [result.reason as unknown] : []);
  const failure = errors.length ? publishedReadFailure(errors[0]) : null;
  const recoverable = errors.every(error => error instanceof PublishedReadError && error.transient);
  const runs = runIndex.status === "fulfilled" ? runIndex.value : [];
  const pushes = pushIndex.status === "fulfilled" ? pushIndex.value : [];
  if (failure) console.error("Statistical Levels release list unavailable.",failure);
  const authorized = runs.filter(run => run.workflow_id === 306145344 &&
    ["schedule","workflow_dispatch"].includes(run.event) && run.head_branch === "vercel-deployment" &&
    run.repository?.id === 1263772150 && run.head_repository?.id === 1263772150 && Number.isSafeInteger(run.id) &&
    Number.isFinite(Date.parse(run.run_started_at)) && Number.isFinite(Date.parse(run.updated_at)));
  const successful = authorized.filter(run => run.conclusion === "success");
  const latest = authorized.toSorted((a, b) => Date.parse(b.run_started_at) - Date.parse(a.run_started_at))[0];
  const latestCompletedRun: RunSummary | null = latest
    ? { id: latest.id, completedAt: latest.updated_at, conclusion: latest.conclusion } : null;
  // The committed checkpoint has independently pinned producer evidence even before
  // this process has served it. A contradictory live record invalidates that fallback.
  const checkpointPush = pushes.find(push => push.after === lastCheckpoint.revision);
  const checkpointRun = runs.find(run => run.id === lastCheckpoint.producerRunId);
  const checkpointPushMatches = !checkpointPush || (checkpointPush.actor?.id === 41898282 &&
    checkpointPush.activity_type === "push" && checkpointPush.ref === "refs/heads/vercel-deployment" &&
    checkpointPush.before === lastCheckpoint.sourceRevision && checkpointPush.timestamp === lastCheckpoint.publishedAt);
  const checkpointRunMatches = !checkpointRun || (successful.includes(checkpointRun) &&
    checkpointRun.head_sha === lastCheckpoint.sourceRevision && checkpointRun.run_attempt === lastCheckpoint.attempt &&
    checkpointRun.run_started_at === lastCheckpoint.producerStartedAt && checkpointRun.updated_at === lastCheckpoint.producerCompletedAt);
  if (!checkpointPushMatches || !checkpointRunMatches) forget(lastCheckpoint.revision);
  const releases: Publication[] = [];
  for (const push of pushes) {
    if (push.actor?.id !== 41898282 || push.ref !== "refs/heads/vercel-deployment" || push.activity_type !== "push" ||
        !/^[a-f0-9]{40}$/.test(push.after)) continue;
    const timestamp = Date.parse(push.timestamp);
    const run = successful.find(r => r.head_sha === push.before && Date.parse(r.run_started_at) <= timestamp && timestamp <= Date.parse(r.updated_at));
    if (push.after === lastCheckpoint.revision && (!checkpointPushMatches || !checkpointRunMatches ||
        run?.id !== lastCheckpoint.producerRunId)) continue;
    if (run) releases.push({ revision: push.after, push, run });
  }
  // The two mutable indices can refresh independently. A later stored publication
  // can bridge a demonstrably older index, never a conflicting push or failed run.
  const latestPush = Math.max(...pushes.map(push => Date.parse(push.timestamp)));
  const latestStart = latest ? Date.parse(latest.run_started_at) : -Infinity;
  let behind = false;
  for (const known of [...verified]) {
    const push = pushes.find(row => row.after === known.revision);
    const run = runs.find(row => row.id === known.run.id);
    const matchingRun = successful.find(row => row.id === known.run.id && row.run_attempt === known.run.run_attempt &&
      row.head_sha === known.run.head_sha && row.run_started_at === known.run.run_started_at && row.updated_at === known.run.updated_at);
    if ((run && !matchingRun) || (push && (push.actor?.id !== known.push.actor.id || push.ref !== known.push.ref ||
      push.activity_type !== known.push.activity_type || push.before !== known.push.before || push.timestamp !== known.push.timestamp))) {
      forget(known.revision);
      continue;
    }
    if (releases.some(item => item.revision === known.revision)) continue;
    const olderPush = !push && pushes.length > 0 && latestPush < Date.parse(known.push.timestamp);
    const olderRun = !run && authorized.length > 0 && latestStart < Date.parse(known.run.run_started_at);
    if (recoverable && (matchingRun || olderRun || runIndex.status === "rejected") &&
        (push || olderPush || pushIndex.status === "rejected")) {
      releases.push(known);
      behind = true;
    }
  }
  return { releases: releases.sort((a,b) => Date.parse(b.push.timestamp) - Date.parse(a.push.timestamp)),
    latestCompletedRun: behind ? null : latestCompletedRun, failure: failure ?? (behind ? "DISCOVERY_BEHIND_VERIFIED_RELEASE" : null) };
}

async function discover() {
  try { return await publications(); }
  catch (error) {
    const failure = publishedReadFailure(error);
    console.error("Statistical Levels release list unavailable.", failure);
    return { releases: [], latestCompletedRun: null, failure };
  }
}

function remember(publication: Publication, receipt: VerifiedReceipt, provenanceHash: string) {
  if (publication.revision === lastCheckpoint.revision) checkpointDenied = false;
  originalProofs.delete(publication.revision);
  originalProofs.set(publication.revision, { runId:publication.run.id, attempt:publication.run.run_attempt,
    digest:receipt.digest, provenanceHash, publishedAt:Date.parse(publication.push.timestamp), rejected:false });
  if (originalProofs.size > 6) originalProofs.delete(originalProofs.keys().next().value!);
  verified = [...verified.filter(entry => entry.revision !== publication.revision), { ...publication, receipt, provenanceHash }]
    .sort((a,b) => Date.parse(b.push.timestamp) - Date.parse(a.push.timestamp)).slice(0, 3);
}

async function verifyReceipt(publication: Publication) {
  const { run } = publication;
  const result = JSON.parse(await readText(api + "/actions/runs/" + run.id + "/artifacts", 600));
  const named = result.artifacts.filter((a: ReceiptArtifact) => a.name === "sl-published-" + run.id + "-" + run.run_attempt &&
    !a.expired && a.workflow_run?.id === run.id && a.workflow_run.head_sha === run.head_sha && /^sha256:[a-f0-9]{64}$/.test(a.digest));
  if (named.length !== 1) throw new Error("Missing successful producer readback receipt");
  const artifact: ReceiptArtifact = named[0];
  // Without an explicit artifact expiry, only use the normal ten-minute index lifetime.
  const validUntil = artifact.expires_at === undefined ? Date.now() + 600_000 : Date.parse(artifact.expires_at);
  if (!Number.isFinite(validUntil) || validUntil <= Date.now()) throw new Error("Expired producer readback receipt");
  return { digest: artifact.digest, validUntil };
}

function checkHash(text: string, expected: string) {
  if (createHash("sha256").update(text).digest("hex") !== expected) throw new Error("Statistical Levels checksum mismatch");
}

async function hostedSource(revision: string, publication?: Publication) {
  const base = "https://raw.githubusercontent.com/" + repo + "/" + revision + "/lib/statistical-levels/generated";
  const known = verified.find(entry => entry.revision === revision && entry.run.id === publication?.run.id && entry.run.run_attempt === publication?.run.run_attempt);
  let readFailure: string | null = null;
  const proof = publication && verifyReceipt(publication).catch(error => {
    if (error instanceof PublishedReadError && error.transient) {
      if (known && known.receipt.validUntil > Date.now()) {
        readFailure = error.code;
        return known.receipt;
      }
    } else { forget(revision); }
    throw error;
  });
  const [bytes, receipt] = await Promise.all([readText(base + "-provenance.json", 86400), proof]);
  const provenanceHash = createHash("sha256").update(bytes).digest("hex");
  const original = originalProofs.get(revision);
  if ((publication && original && (original.provenanceHash !== provenanceHash || original.digest !== receipt?.digest ||
      original.runId !== publication.run.id || original.attempt !== publication.run.run_attempt)) ||
      (revision === lastCheckpoint.revision && receipt && receipt.digest !== lastCheckpoint.receiptDigest)) {
    forget(revision);
    throw new Error("Changed immutable publication or receipt");
  }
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
    try { checkHash(data, expected); }
    catch (error) {
      forget(revision);
      const damaged = corruptFiles.get(revision) ?? new Map<string,string>();
      damaged.set(name, expected);
      corruptFiles.set(revision, damaged);
      if (corruptFiles.size > 3) corruptFiles.delete(corruptFiles.keys().next().value!);
      throw error;
    }
    return JSON.parse(data);
  }
  // An immutable file known to be corrupt blocks every ticker in that revision
  // until that particular file can again be read with its original checksum.
  const damaged = corruptFiles.get(revision);
  if (damaged) {
    for (const [name, expected] of damaged) {
      if (hashes.get(name) !== expected) throw new Error("Changed expected hash of a damaged file");
      await file(name);
    }
    corruptFiles.delete(revision);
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
  return { source, snapshot, cutoff: manifest.baseline.cutoff, receipt, provenanceHash, readFailure: readFailure as string | null };
}

async function bundledSource() {
  const source = bundledStatisticalLevels;
  const snapshot = await createRuntimeSnapshot(await source.getManifest(), source.getAsset, source.getSeasonality);
  return { source, snapshot };
}

export function loadPublishedPage(selection: Selection) {
  return loadPublishedPageOrProjection(selection);
}

export async function loadPublishedPageOrProjection<T = never>(
  selection: Selection,
  readBundledProjection?: (evidence: PublishedOperationalEvidence) => Promise<T | null>,
) {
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
    const selectedTime = publishedAt ? Date.parse(publishedAt) : bundledCutoff;
    const rejectedLaterRelease = (checkpointDenied && Date.parse(lastCheckpoint.publishedAt) > selectedTime) ||
      [...originalProofs.values()].some(proof => proof.rejected && proof.publishedAt > selectedTime);
    return { publishedAt, producerCompletedAt, producerRunId, latestCompletedRun: latest, producerFailureAt,
      readFailure: readFailure ?? (rejectedLaterRelease ? "RELEASE_AUTHORITY_MISMATCH" : null) };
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
    for (const entry of recent) {
      try {
        const { source, snapshot, cutoff, receipt, provenanceHash, readFailure: proofFailure } = await hostedSource(entry.revision, entry);
        if (cutoff >= seedCutoff && newerThanBundled(cutoff)) {
          const data = await getStatisticalLevelsPageData(selection, source);
          if (receipt) remember(entry, receipt, provenanceHash);
          readFailure ??= proofFailure;
          return { data, snapshot, publication: evidence(entry.push.timestamp, entry.run.updated_at, entry.run.id) };
        }
      } catch (error) {
        if (!(error instanceof PublishedReadError) || !error.transient) forget(entry.revision);
        readFailure ??= publishedReadFailure(error);
        console.error("Statistical Levels could not read verified release", entry.revision, publishedReadFailure(error));
      }
    }
    // Live proof takes precedence. A rejected new release cannot self-authorize as a checkpoint.
    if (newerThanBundled(lastCheckpoint.cutoff) && !checkpointDenied) try {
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
  const publication = evidence(null, null, null);
  // A dashboard projection may serve only this already-selected bundled fallback.
  // Hosted discovery, producer-receipt checks and checkpoint priority precede it.
  if (readBundledProjection) {
    const projection = await readBundledProjection(publication);
    if (projection !== null) return projection;
  }
  const { source, snapshot } = await bundledSource();
  return { data: await getStatisticalLevelsPageData(selection, source), snapshot, publication };
}

export async function sourceForSnapshot(id: string, revision: string | null) {
  if (revision) {
    if (!liveDataEnabled()) return null;
    const discovery = revision === seed ? null : await discover();
    const entry = discovery?.releases.find(p => p.revision === revision);
    const checkpoint = revision === seed || (revision === lastCheckpoint.revision && !checkpointDenied);
    if (!entry && !checkpoint) {
      if (discovery?.failure) throw new PublishedReadError(discovery.failure);
      return null;
    }
    let hosted;
    try { hosted = await hostedSource(revision, entry); }
    catch (error) {
      if (!entry || !checkpoint || !(error instanceof PublishedReadError) || !error.transient) throw error;
      hosted = await hostedSource(revision);
    }
    return hosted.snapshot.id === id ? hosted : null;
  }
  const local = await bundledSource();
  return local.snapshot.id === id ? local : null;
}
