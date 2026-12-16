import { latestClosedFlowSession } from './capital-flows-source.mjs';
import { sessionDates } from '../research/mcclellan-core.mjs';

// Read-only migration of the previously published SPY date slots. The durable
// publisher consults them only before its first confirmed conditional write.
export async function readPreviousSpyCut(cache, seed, asOf) {
  const lower = new Date(Date.parse(asOf) - 90 * 86_400_000).toISOString().slice(0, 10);
  const dates = sessionDates(lower > seed.cutoffDate ? lower : seed.cutoffDate, latestClosedFlowSession(asOf)).reverse();
  for (const date of dates) {
    const model = await cache.get(`cut:${date}`);
    if (model?.id === 'sp500' && model.cutoffDate === date && model.points?.length === 400
      && model.sourceHash && model.retrievedAt) return model;
  }
  return seed;
}
