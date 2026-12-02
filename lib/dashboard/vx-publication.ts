import { createHash } from 'node:crypto';
import type { VixTermStructureData } from './types.ts';

type Curve = VixTermStructureData;
export type VxRecord = {schema: 1; curve: Curve; sha256: string};
type Store = {
  read(): Promise<{value: VxRecord; etag: string} | null>;
  write(record: VxRecord, etag?: string): Promise<void>;
  conflict(error: unknown): boolean;
  unavailable(error: unknown): boolean;
};
const digest = (curve: Curve) => createHash('sha256').update(JSON.stringify(curve)).digest('hex');
function publishable(curve: Curve) {
  return curve?.sourceStatus === 'automated' && /^\d{4}-\d{2}-\d{2}$/.test(curve.settlementDate ?? '') && !!curve.settlementDate && !!curve.retrievedAt &&
    Number.isFinite(Date.parse(curve.retrievedAt)) && curve.settlementDate <= curve.retrievedAt.slice(0, 10) &&
    Array.isArray(curve.points) && curve.points.length >= 2 && curve.points.length <= 9 &&
    curve.points.every((point, index) => point?.label === `VX${index + 1}` && !!point.symbol &&
      /^VX\/[FGHJKMNQUVXZ]\d$/.test(point.symbol) && !!point.expirationDate && point.expirationDate > curve.settlementDate! &&
      (index === 0 || point.expirationDate > curve.points[index - 1].expirationDate!) &&
      point.value !== null && Number.isFinite(point.value) && point.value > 0) &&
    curve.m1m2SlopePct !== null && Number.isFinite(curve.m1m2SlopePct);
}
function verified(value: VxRecord) {
  return value?.schema === 1 && value.curve && publishable(value.curve) && digest(value.curve) === value.sha256;
}
const retained = (curve: Curve): Curve => ({...curve, refreshStatus:'retained'});

// Preserve the official dated publication. Monthlies that legitimately expire
// can leave the curve on a later day; a shorter result on the SAME day cannot
// discard settlements already verified for that session.
export async function keepVerifiedVx(load: () => Promise<Curve>, store: Store): Promise<Curve> {
  const fresh = await load();
  let archived;
  try { archived = await store.read(); }
  catch (error) { if (store.unavailable(error)) return fresh; throw error; }
  if (archived && !verified(archived.value)) return fresh;
  for (let attempt = 0; attempt < 2; attempt++) {
    const old = archived?.value.curve;
    if (!publishable(fresh)) return old ? retained(old) : fresh;
    if (old) {
      if (fresh.settlementDate! < old.settlementDate!) return retained(old);
      if (fresh.settlementDate === old.settlementDate) {
        const observed = new Set(fresh.points.map(p => p.symbol));
        if (old.points.some(p => !observed.has(p.symbol))) return retained(old);
        if (JSON.stringify(fresh.points) === JSON.stringify(old.points)) return old;
        if (Date.parse(fresh.retrievedAt!) <= Date.parse(old.retrievedAt!)) return retained(old);
      }
    }
    try {
      await store.write({schema:1,curve:fresh,sha256:digest(fresh)}, archived?.etag);
      return fresh;
    } catch (error) {
      if (store.unavailable(error)) return fresh;
      if (!store.conflict(error)) throw error;
      try { archived = await store.read(); }
      catch (readError) { if (store.unavailable(readError)) return fresh; throw readError; }
      if (!archived || !verified(archived.value)) return fresh;
    }
  }
  return retained(archived!.value.curve);
}
