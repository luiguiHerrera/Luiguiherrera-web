import { createHash } from 'node:crypto';
import { btcFlowRefreshStatus, overnightFlowAvailability } from './capital-flows-source.mjs';
import { expectedEthFlowSession } from './eth-capital-flows-source.mjs';

function economicHash(archive) {
  if (!archive) return null;
  // Retrieval dates and transport hashes may change while economic data remain identical.
  const { model, history } = archive;
  const fields = [model.id, model.vehicles, model.cutoffDate, model.methodology, history.points,
    model.comparisons, model.referenceUniverses, model.comparisonUniverse, model.magnitudeReferences, model.coverage];
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}

function errorCategory(error) {
  const message = String(error?.message ?? '');
  if (/429/.test(message)) return 'RATE_LIMIT';
  if (/HTTP 40[13]/.test(message)) return 'AUTHORIZATION';
  if (/quota|rate limit/i.test(message)) return 'QUOTA';
  if (/timeout|timed out|abort/i.test(message)) return 'TIMEOUT';
  if (/fetch failed|network|offline|HTTP 5\d\d|transport/i.test(message)) return 'TRANSPORT';
  if (/identity|ticker|license|units/i.test(message)) return 'IDENTITY';
  if (/backwards|retained close/.test(message)) return 'STALE';
  return 'INVALID_DATA';
}

function availability(id, date, now) {
  if (id === 'btc') return btcFlowRefreshStatus(date, now);
  if (id === 'eth') {
    const {latestClosedSession, refreshStatus} = overnightFlowAvailability(date, now);
    if (refreshStatus === 'unavailable' || date === latestClosedSession) return refreshStatus;
    return date < expectedEthFlowSession(now) ? 'delayed' : 'pending';
  }
  return overnightFlowAvailability(date, now).refreshStatus;
}

// Observe the same acquisition, validation and conditional writes used by the production reader.
// A concurrent winner is never counted as a publication by this invocation.
export async function observeFlowPublication(options, makePublisher) {
  const {store, id} = options;
  const stages = {sourceChecked:false, acquired:false, validated:false, persisted:false, published:false, readBack:false};
  let previous, candidate, category;
  const instrumented = {
    ...options,
    async fetchSource() {
      stages.sourceChecked = true;
      try {
        const feed = await options.fetchSource();
        stages.acquired = true;
        return feed;
      } catch (error) {
        category = errorCategory(error);
        throw error;
      }
    },
    store: {
      ...store,
      async read() {
        try {
          const entry = await store.read();
          previous = entry?.value;
          return entry;
        } catch (error) {
          category = 'STORAGE';
          throw error;
        }
      },
      async write(value, etag) {
        // A failed refresh can also write diagnostic metadata on an old cut.
        stages.validated = !value.lastRefreshError;
        if (value.lastRefreshError && !category) category = errorCategory(new Error(value.lastRefreshError));
        try {
          await store.write(value, etag);
        } catch (error) {
          category = store.isConflict(error) ? 'CONFLICT' : 'STORAGE';
          throw error;
        }
        candidate = value;
        if (stages.validated) category = null;
        stages.persisted = stages.validated;
      },
    },
  };
  let refreshFailed = false;
  try {
    const model = await makePublisher(instrumented)(true);
    if (model.lastRefreshError) {
      refreshFailed = true;
      category ??= errorCategory(new Error(model.lastRefreshError));
    }
  } catch (error) {
    refreshFailed = true;
    category ??= stages.sourceChecked ? errorCategory(error) : 'INTEGRITY';
  }
  const facts = {previousDate:previous?.model?.cutoffDate ?? null, effectiveDate:null, dataHash:null, stages};
  try {
    const persisted = (await store.read())?.value;
    if (!persisted) {
      if (candidate || previous) return {...facts, status:'VERIFICATION_FAILED', error:'READER'};
      return {...facts, status:'UNAVAILABLE', error:category ?? 'STORAGE'};
    }
    const model = persisted.model;
    if (persisted.id !== id || model?.id !== id || !model.cutoffDate || !/^[a-f0-9]{64}$/.test(model.sourceHash ?? '')) {
      return {...facts, status:'VERIFICATION_FAILED', error:'INTEGRITY'};
    }
    const durableHash = economicHash(persisted);
    stages.readBack = true;
    facts.effectiveDate = model.cutoffDate;
    facts.dataHash = model.sourceHash;
    if (refreshFailed) return {...facts, status:'RETAINED', error:category ?? 'UNKNOWN'};
    if (!candidate || candidate.checkedAt !== persisted.checkedAt || candidate.model.sourceHash !== model.sourceHash ||
        economicHash(candidate) !== durableHash || Boolean(candidate.lastRefreshError) !== Boolean(persisted.lastRefreshError)) {
      return {...facts, status:'VERIFICATION_FAILED', error:'CONFLICT'};
    }
    stages.published = durableHash !== economicHash(previous);
    const instant = new Date((options.now ?? Date.now)()).toISOString();
    const freshness = availability(id, model.cutoffDate, instant);
    if (freshness === 'unavailable') return {...facts, status:'VERIFICATION_FAILED', error:'INVALID_DATA'};
    if (freshness === 'delayed') return {...facts, status:stages.published ? 'PARTIAL' : 'RETAINED', error:'STALE'};
    if (freshness === 'pending') return {...facts, status:'PENDING_SOURCE'};
    return {...facts, status:stages.published ? 'PUBLISHED' : 'UNCHANGED'};
  } catch {
    return {...facts, status:'VERIFICATION_FAILED', error:'READER'};
  }
}
