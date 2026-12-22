import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { statisticalAssetUniverse } from './asset-universe.ts';
import { evaluateFreshness, lastDueProducerDay } from './operational-freshness.ts';

function read(ticker: string, last: string | null, now: string, retained = false) {
  return evaluateFreshness({ticker, observedSession:last, nowUtc:now, retained});
}

test('the 1 December missed publication is late for all 40 historical series', () => {
  assert.equal(statisticalAssetUniverse.length, 40);
  for (const asset of statisticalAssetUniverse) {
    const snapshot = read(asset.ticker, '2026-11-27', '2026-12-01T23:05:19Z');
    assert.equal(snapshot.status, 'delayed', asset.ticker);
    assert.equal(snapshot.expectedSession, '2026-11-30', asset.ticker);
    assert.equal(snapshot.latestClosedSession, asset.category === 'Cripto' ? '2026-11-30' : '2026-12-01');
    assert.equal(snapshot.publicationDueAt, '2026-12-01T20:30:00.000Z');
  }
  assert.equal(read('BTCUSD','2026-11-30','2026-12-01T23:05:19Z').status,'current');
  assert.equal(read('SPY','2026-11-30','2026-12-01T23:05:19Z').status,'pending');
});

test('queued acquisition and expiry of the delivery window have distinct statuses', () => {
  const almost = read('SPY','2026-11-27','2026-12-01T20:29:59.999Z');
  assert.equal(almost.status,'pending');
  assert.equal(almost.expectedSession,'2026-11-27');
  assert.equal(almost.publicationDueAt,'2026-12-01T20:30:00.000Z');
  assert.equal(read('SPY','2026-11-27','2026-12-01T20:30:00Z').status,'delayed');
  assert.equal(read('SPY','2026-11-30','2026-12-01T16:30:00Z').status,'current');
  // A freshly generated file and an intraday price cannot conceal Friday's completed history.
  assert.equal(read('SPY','2026-11-27','2026-12-02T09:00:00Z').status,'delayed');
});

test('weekend, weekly gaps in UTC production and Monday reopening', () => {
  for (const now of ['2026-11-28T22:00:00Z','2026-11-29T22:00:00Z','2026-11-30T20:59:59Z']) {
    assert.equal(read('SPY','2026-11-27',now).status,'current');
  }
  assert.equal(read('SPY','2026-11-27','2026-11-30T21:00:00Z').status,'pending');
  for (const ticker of ['BTCUSD','ETHUSD']) {
    assert.equal(read(ticker,'2026-11-27','2026-11-28T23:59:59.999Z').status,'current');
    const sunday = read(ticker,'2026-11-27','2026-11-29T00:00:00.000Z');
    assert.equal(sunday.status,'pending');
    assert.equal(sunday.latestClosedSession,'2026-11-28');
    assert.equal(sunday.expectedSession,'2026-11-27');
    assert.equal(sunday.publicationDueAt,'2026-12-01T20:30:00.000Z');
    assert.equal(read(ticker,'2026-11-26','2026-11-29T02:00:00Z').status,'delayed');
    assert.equal(read(ticker,'2026-11-29','2026-11-30T02:00:00Z').status,'current');
  }
});

test('NYSE/Nasdaq cash equity closes account for New York DST and early close', () => {
  for (const [before, previous, at, closed] of [
    ['2026-03-06T20:59:59Z','2026-03-05','2026-03-06T21:00:00Z','2026-03-06'],
    ['2026-03-09T19:59:59Z','2026-03-06','2026-03-09T20:00:00Z','2026-03-09'],
    ['2026-11-02T20:59:59Z','2026-10-30','2026-11-02T21:00:00Z','2026-11-02'],
    ['2026-11-27T17:59:59Z','2026-11-25','2026-11-27T18:00:00Z','2026-11-27'],
    ['2025-07-03T16:59:59Z','2025-07-02','2025-07-03T17:00:00Z','2025-07-03'],
    ['2026-12-24T17:59:59Z','2026-12-23','2026-12-24T18:00:00Z','2026-12-24'],
  ]) {
    assert.equal(read('QQQ',previous,before).latestClosedSession, previous);
    assert.equal(read('QQQ',closed,at).latestClosedSession, closed);
  }
  assert.equal(read('SPY','2026-12-01','2026-12-02T01:00:00Z').latestClosedSession,'2026-12-01');
});

test('holiday closures include Good Friday, national day of mourning and observed holidays', () => {
  for (const [holiday,last] of [
    ['2025-01-09','2025-01-08'], ['2026-04-03','2026-04-02'], ['2026-07-03','2026-07-02'],
    ['2026-11-26','2026-11-25'], ['2027-12-24','2027-12-23'],
  ]) {
    assert.equal(read('EWJ',last,holiday+'T23:55:00Z').latestClosedSession,last);
    assert.equal(read('TLT',holiday,holiday+'T23:55:00Z').status,'unavailable');
    assert.equal(read('ETHUSD',holiday,new Date(Date.parse(holiday+'T00:00:00Z')+86400000).toISOString()).latestClosedSession,holiday);
  }
  assert.equal(read('SPY','2026-11-25','2026-11-27T20:30:00Z').status,'pending');
  assert.equal(read('SPY','2026-11-25','2026-11-28T20:30:00Z').status,'delayed');
});

test('invalid inputs, unaudited calendars, and confirmed failure remain distinct', () => {
  const now='2026-12-01T23:05:19Z';
  assert.equal(read('UNKNOWN','2026-11-27',now).status,'unassessed');
  assert.equal(read('SPY','2026-11-27','not-an-instant').status,'unassessed');
  assert.equal(read('SPY','2026-11-27','2026-12-01T12:00:00').status,'unassessed');
  for (const bad of [null,'','2026-02-31','2026-11-29','2026-12-02','2026-12-01T12:00:00Z']) {
    assert.equal(read('SPY',bad,now,true).status,'unavailable');
  }
  assert.equal(read('BTCUSD','2026-12-01',now).status,'unavailable');
  assert.equal(read('SPY','2026-11-27',now,true).status,'retained');
  assert.equal(read('SPY','2024-12-31','2025-01-02T13:00:00Z').status,'current');
  assert.equal(read('SPY','2027-12-31','2028-01-04T22:00:00Z').status,'unassessed');
  assert.equal(read('ETHUSD','2028-01-03','2028-01-04T22:00:00Z').status,'current');
});

test('all reviewed equity sessions and UTC closes match the independent XNYS calendar', () => {
  const closes: string[] = [];
  for (let t = Date.UTC(2024,0,1); t < Date.UTC(2028,0,1); t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0,10);
    for (const hour of [16,17,18,19,20,21,22]) {
      const now = day + 'T' + hour + ':00:00Z';
      if (read('SPY', null, now).latestClosedSession === day) {
        closes.push(now);
        break;
      }
    }
  }
  assert.equal(closes.length, 1004);
  // Computed by exchange_calendars 4.11.3 independently of these dates and time conversion.
  assert.equal(createHash('sha256').update(closes.join('\n')+'\n').digest('hex'),
    'a0cd2175356f8624d7ffbfdd6f63017f67874eb4dd5f0654032456334dd9b372');
});


test('monitor and page share the same last matured UTC slot', () => {
  assert.equal(lastDueProducerDay('2026-11-29T22:00:00Z'),'2026-11-28');
  assert.equal(lastDueProducerDay('2026-12-01T20:29:59.999Z'),'2026-11-28');
  assert.equal(lastDueProducerDay('2026-12-01T20:30:00Z'),'2026-12-01');
  assert.equal(lastDueProducerDay('invalid'),null);
});
