import "server-only";
import { unstable_cache } from "next/cache";
import { hostedCacheLoader } from "./hosted-cache-loader";

// The old OFR and breadth Data Cache use a bound loader whose identity is
// independent of its closure. Read their old entries without invoking a source.
// Missing legacy storage falls back only to a previously qualified bundled cut.
export async function legacySlot<T>(keys: string[], tag: string) {
  class EmptySlot extends Error {}
  try {
    return await unstable_cache(hostedCacheLoader(async (): Promise<T> => { throw new EmptySlot(); }), keys,
      {revalidate:false,tags:[tag]})();
  } catch (error) {
    if (error instanceof EmptySlot) return null;
    throw error;
  }
}
