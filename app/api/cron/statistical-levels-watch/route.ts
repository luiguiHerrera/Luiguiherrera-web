import { timingSafeEqual } from 'node:crypto';
import { inspectProducerSlot } from '@/lib/statistical-levels/producer-watch';
import { loadPublishedPage } from '@/lib/statistical-levels/published-data';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';
const headers = {'Cache-Control':'private, no-store'};

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const actual = new TextEncoder().encode(request.headers.get('authorization') ?? '');
  const expected = new TextEncoder().encode(`Bearer ${secret ?? ''}`);
  if (!secret || actual.length !== expected.length || !timingSafeEqual(expected, actual)) {
    return Response.json({error:'Unauthorized'}, {status:401, headers});
  }
  try {
    const observation = await inspectProducerSlot(new Date().toISOString(), async () => {
      const {data, snapshot, publication} = await loadPublishedPage({asset:'SPY'});
      return {...publication, revision:snapshot.revision, summaries:data.manifest.summaries};
    });
    if (!observation.ok) console.warn('Statistical Levels monitor', observation.day, observation.state);
    return Response.json(observation, {status:observation.ok ? 200 : 503, headers});
  } catch (error) {
    const reason = error instanceof Error && /^(?:RUN_INDEX_HTTP_[0-9]{3}|UNEXPECTED_PRODUCER_RUN|INCOMPLETE_RUN_INDEX|INCOMPLETE_VISIBLE_UNIVERSE)$/.test(error.message)
      ? error.message : 'OPERATIONAL_CHECK_UNAVAILABLE';
    console.warn('Statistical Levels monitor', reason);
    return Response.json({ok:false, state:reason}, {status:503, headers});
  }
}
