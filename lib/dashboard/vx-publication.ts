import { createHash } from 'node:crypto';
import type { VixTermStructureData } from './types.ts';
import { firstVxMonth, isVxDate, vxContractSlot, VX_DEPTH } from './vx-monthlies.ts';

type Curve = VixTermStructureData;
type RollWitness = {symbol: string; expirationDate: string};
export type VxRecord = {schema: 1 | 2; curve: Curve; sha256: string; rollWitness?: RollWitness};
type Store = {
  read(): Promise<{value: VxRecord; etag: string} | null>;
  write(record: VxRecord, etag?: string): Promise<void>;
  conflict(error: unknown): boolean;
  unavailable(error: unknown): boolean;
};
const digest = (curve: Curve, witness?: RollWitness) => createHash('sha256')
  .update(JSON.stringify(witness ? {curve, rollWitness:witness} : curve)).digest('hex');

function identified(curve: Curve) {
  if (curve?.sourceStatus !== 'automated' || !isVxDate(curve.settlementDate) || !curve.retrievedAt ||
      !Number.isFinite(Date.parse(curve.retrievedAt)) || curve.settlementDate > curve.retrievedAt.slice(0, 10) ||
      !Array.isArray(curve.points) || curve.points.length < VX_DEPTH - 1 || curve.points.length > VX_DEPTH) return false;
  const first = firstVxMonth(curve.settlementDate);
  return curve.points.every((p,i) => p?.label === `VX${i + 1}` && p.expirationDate && p.expirationDate > curve.settlementDate! &&
    vxContractSlot(p.symbol, p.expirationDate, first) === i && typeof p.value === 'number' && Number.isFinite(p.value) && p.value > 0) &&
    Number.isFinite(curve.m1m2SlopePct) && Number.isFinite(curve.m1m3SlopePct);
}

export function vxContractsDigest(curve: Curve) {
  return createHash('sha256').update(JSON.stringify(curve.points.map(p => [p.symbol, p.expirationDate, p.value]))).digest('hex');
}

function fullRoster(curve: Curve, witness?: RollWitness) {
  if (curve.points.length === VX_DEPTH) return true;
  if (curve.points.length === VX_DEPTH - 1 && curve.rosterConfirmation) {
    const evidence = curve.rosterConfirmation;
    if (evidence.settlementDate === curve.settlementDate && /^[a-f0-9]{64}$/.test(evidence.csvSha256) &&
        evidence.contractsSha256 === vxContractsDigest(curve)) return true;
  }
  const expiring = curve.expiringMonthly ?? witness, date = curve.settlementDate;
  if (curve.points.length !== VX_DEPTH - 1 || !expiring || !date || expiring.expirationDate !== date) return false;
  const previous = new Date(Date.parse(date) - 86_400_000).toISOString().slice(0, 10);
  const oldFront = firstVxMonth(previous);
  return oldFront !== null && firstVxMonth(date) === oldFront + 1 && vxContractSlot(expiring.symbol, date, oldFront) === 0;
}

function verified(record: VxRecord) {
  return record && (record.schema === 1 || record.schema === 2) && identified(record.curve) &&
    fullRoster(record.curve, record.schema === 2 ? record.rollWitness : undefined) &&
    digest(record.curve, record.schema === 2 ? record.rollWitness : undefined) === record.sha256;
}

export async function readVerifiedVx(store: Pick<Store, "read">): Promise<VxRecord | null> {
  const entry = await store.read();
  return entry && verified(entry.value) ? entry.value : null;
}

function preservesLiveContracts(old: Curve, fresh: Curve) {
  const remaining = old.points.filter(point => point.expirationDate! > fresh.settlementDate!);
  if (!remaining.length) return fullRoster(fresh);
  return remaining.every(p => fresh.points.some(q => q.symbol === p.symbol && q.expirationDate === p.expirationDate));
}

export function coldVxPublication(curve: Curve): Curve {
  if (curve.sourceStatus !== 'automated' || identified(curve) && fullRoster(curve)) return curve;
  return {...curve, sourceStatus:'pending', points:[], classification:'Pendiente',
    interpretation:'Estructura VIX pendiente de fuente automatizada estable.',
    m1m2Spread:null, m1m2SlopePct:null, m1m3Spread:null, m1m3SlopePct:null};
}

const retained = (curve: Curve): Curve => ({...curve, refreshStatus:'retained'});

export async function keepVerifiedVx(load: () => Promise<Curve>, store: Store, persist = true): Promise<Curve> {
  const fresh = await load();
  const cold = coldVxPublication(fresh);
  let archived;
  try { archived = await store.read(); }
  catch (error) { if (store.unavailable(error)) return cold; throw error; }
  for (let attempt = 0; attempt < 2; attempt++) {
    const old = archived && verified(archived.value) ? archived.value.curve : null;
    if (!identified(fresh)) return old ? retained(old) : cold;
    let witness: RollWitness | undefined;
    if (old) {
      if (fresh.settlementDate! < old.settlementDate! || !preservesLiveContracts(old,fresh)) return retained(old);
      if (fresh.points.length === VX_DEPTH - 1 && !fresh.expiringMonthly) {
        const front = old.points[0];
        if (front.symbol && front.expirationDate === fresh.settlementDate && old.points.length === VX_DEPTH)
          witness = {symbol:front.symbol, expirationDate:front.expirationDate!};
        else if (old.settlementDate === fresh.settlementDate)
          witness = old.expiringMonthly ?? archived?.value.rollWitness;
      }
      if (!fullRoster(fresh,witness)) return retained(old);
      if (fresh.settlementDate === old.settlementDate) {
        if (JSON.stringify(fresh.points) === JSON.stringify(old.points)) return old;
        if (Date.parse(fresh.retrievedAt!) <= Date.parse(old.retrievedAt!)) return retained(old);
      }
    } else if (!fullRoster(fresh)) return cold;
    if (!persist) return fresh;
    try {
      await store.write({schema:2,curve:fresh,...(witness ? {rollWitness:witness} : {}),sha256:digest(fresh,witness)}, archived?.etag);
      return fresh;
    } catch (error) {
      if (store.unavailable(error)) return old ? retained(old) : cold;
      if (!store.conflict(error)) throw error;
      try { archived = await store.read(); }
      catch (readError) { if (store.unavailable(readError)) return old ? retained(old) : cold; throw readError; }
    }
  }
  return archived && verified(archived.value) ? retained(archived.value.curve) : cold;
}
