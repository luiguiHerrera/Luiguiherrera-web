import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveTrade,
  emptyOperation,
  emptyPosition,
  orderedOperations,
  readAmount,
  reconstructLedger,
  simplifyPurchases,
  valueCurrentPositions,
  type OperationInput,
} from './intake.ts';
import { ledgerPerformance, ledgerReturn, type AccountEvidence } from './account-performance.ts';

const end = '2026-02-01',
  start = '2026-01-02';
const row = (
  kind: OperationInput['kind'],
  date: string,
  extra: Partial<OperationInput> = {},
): OperationInput => ({ ...emptyOperation, kind, date, fee: '0', currency: 'USD', ...extra });
const deposit = row('deposit', start, { amount: '100' });
const buy = row('buy', '2026-01-03', { asset: 'S', price: '1', quantity: '200' });
const next = row('deposit', '2026-01-04', { amount: '100' });
const pos = (asset: string, quantity: string, price: string, currency = 'USD') => ({
  ...emptyPosition,
  asset,
  quantity,
  price,
  currency,
  date: start,
});

test('intra-ledger deficits are retained, independently of final cash or a valid closing snapshot', () => {
  const result = reconstructLedger([deposit, buy, next], true, end);
  assert.equal(result.cash.get('USD'), 0);
  assert.deepEqual(result.errors, [{ row: 2, code: 'financing' }]);
  const snapshot = valueCurrentPositions([pos('S', '200', '1')], start, 'USD', {}, true);
  assert.deepEqual(snapshot.errors, []);
  assert.equal(snapshot.total, 200);
});

test('documented settlements distinguish settled and trade-date cash; outstanding items require separate snapshot', () => {
  const deferred = { ...buy, settlementDate: '2026-01-05' };
  const result = reconstructLedger([deposit, deferred, next], true, end);
  assert.deepEqual(result.errors, []);
  assert.equal(result.availableCash.get('USD'), 0);
  const mid = reconstructLedger([deposit, deferred], true, '2026-01-03');
  assert.equal(mid.pendingSettlement[0].amount, -200);
  assert.equal(mid.availableCash.get('USD'), 100);
  assert.equal(mid.cash.get('USD'), -100);
  assert.ok(mid.errors.some((e) => e.code === 'incomplete'));
});

test('decimal cash arithmetic preserves positive and negative sub-cent balances', () => {
  const rows = ['.1', '.2'].map((amount, i) => row('deposit', '2026-01-0' + (i + 1), { amount }));
  rows.push(row('withdraw', '2026-01-03', { amount: '.3' }));
  assert.deepEqual(reconstructLedger(rows, true, end).errors, []);
  assert.equal(reconstructLedger(rows, true, end).cash.get('USD'), 0);
  rows.push(row('fee', '2026-01-04', { amount: '1e-14' }));
  assert.ok(reconstructLedger(rows, true, end).errors.some((e) => e.code === 'financing'));
});

test('paid commissions, rebates, gross proceeds and third-currency commissions remain distinct', () => {
  const foreign = row('deposit', '2026-01-01', { amount: '3', currency: 'EUR' });
  const trade = { ...buy, quantity: '10', feeCurrency: 'EUR' };
  for (const [fee, feeEffect, remaining] of [
    ['2', 'expense', 1],
    ['-2', 'expense', 5],
    ['-2', 'cash', 1],
    ['2', 'cash', 5],
    ['0', 'cash', 3],
  ] as const) {
    const ledger = reconstructLedger([deposit, foreign, { ...trade, fee, feeEffect }], true, end);
    assert.deepEqual(ledger.errors, []);
    assert.equal(ledger.cash.get('USD'), 90);
    assert.equal(ledger.cash.get('EUR'), remaining);
  }
  assert.ok(
    reconstructLedger([deposit, { ...trade, fee: '2' }], true, end).errors.some(
      (e) => e.code === 'financing',
    ),
  );
  assert.ok(
    reconstructLedger([deposit, { ...trade, fee: '' }], true, end).errors.some((e) => e.code === 'operation'),
  );
});

test('same-day ordering only links attested time, explicit sequence or user-confirmed order', () => {
  const events = [{ ...buy, date: start, quantity: '2' }, deposit];
  assert.ok(orderedOperations(events, end).errors.some((e) => e.code === 'order'));
  assert.deepEqual(
    reconstructLedger(
      events.map((r, i) => ({ ...r, time: i ? '08:01' : '09:00', timezone: 'UTC' })),
      true,
      end,
    ).errors,
    [],
  );
  assert.deepEqual(
    reconstructLedger(
      events.map((r, i) => ({ ...r, sequence: 2 - i })),
      true,
      end,
    ).errors,
    [],
  );
  assert.ok(
    reconstructLedger(events, true, end, { orderConfirmed: true }).errors.some((e) => e.code === 'financing'),
  );
  assert.ok(
    orderedOperations(
      events.map((r, i) => ({ ...r, time: '09:00', timezone: i ? 'UTC' : 'America/New_York' })),
      end,
    ).errors.some((e) => e.code === 'order'),
  );
});

test('a documented opening positions and cash statement initializes a full account without a fictional deposit', () => {
  const opening = { date: start, rows: [pos('A', '2', '20'), pos('CASH.USD', '60', '1')] };
  const sale = row('sell', '2026-01-04', { asset: 'A', quantity: '1', price: '30' });
  const l = reconstructLedger([sale], false, end, { opening });
  assert.deepEqual(l.errors, []);
  assert.equal(l.hold[0].quantity, 1);
  assert.equal(l.cash.get('USD'), 90);
  const evidence = ledgerPerformance([sale], 'USD', end, 120, { opening: { date: start, value: 100 } });
  assert.equal(evidence?.kind, 'COMPLETE_LEDGER');
  if (evidence?.kind === 'COMPLETE_LEDGER') {
    const result = ledgerReturn(evidence, []);
    assert.equal(result.gain, 20);
    assert.equal(result.funding, 0);
    assert.ok(Math.abs(result.fraction! - 0.2) < 1e-15);
  }
});

test('simple buys accept any two gross fields, aggregate units, and never reuse acquisition cost as a current mark', () => {
  const rows = [
    { ...buy, quantity: '', amount: '30', price: '3', fee: '' },
    { ...buy, amount: '20', quantity: '4', price: '', fee: '' },
  ];
  assert.deepEqual(deriveTrade(rows[0]), { quantity: 10, price: 3, amount: 30 });
  assert.deepEqual(deriveTrade(rows[1]), { quantity: 4, price: 5, amount: 20 });
  const result = simplifyPurchases(rows, end);
  assert.deepEqual(result.errors, []);
  assert.equal(result.hold[0].quantity, 14);
  assert.ok(simplifyPurchases([{ ...rows[0], amount: '' }], end).errors.length > 0);
  assert.ok(
    valueCurrentPositions([pos('S', '14', '')], start, 'USD', {}, true).errors.some(
      (e) => e.code === 'valuation',
    ),
  );
});

test('economically positive amounts can never disappear through parsing, conversion or normalization', () => {
  assert.equal(readAmount('1e-324'), null);
  const tiny = pos('A', '1e-300', '1', 'EUR');
  assert.ok(
    valueCurrentPositions([tiny, pos('B', '1', '1')], start, 'USD', { EUR: '1e-30' }, true).errors.some(
      (e) => e.code === 'precision',
    ),
  );
  assert.ok(valueCurrentPositions([pos('A', '1e-300', '1e-30')], start, 'USD', {}, true).errors.length > 0);
  assert.ok(
    valueCurrentPositions([pos('A', '1e300', '1'), pos('Z', '1e-300', '1')], start, 'USD', {}, true).errors
      .length > 0,
  );
  assert.ok(
    valueCurrentPositions([{ ...pos('Z', '1', '1'), marketValue: '0' }], start, 'USD', {}, true).errors
      .length > 0,
  );
});

test('a zero mark breaks the TWR chain and preserves loss and restarted return as independent segments', () => {
  const evidence: Extract<AccountEvidence, { kind: 'COMPLETE_LEDGER' }> = {
    kind: 'COMPLETE_LEDGER',
    start,
    end,
    currency: 'USD',
    endingValue: 200,
    flows: [
      { date: start, amount: 100 },
      { date: '2026-01-15', amount: 100 },
    ],
  };
  const loss = ledgerReturn(evidence, [0]);
  assert.equal(loss.fraction, null);
  assert.equal(loss.gain, 0);
  assert.deepEqual(loss.periods, [
    { start, end: '2026-01-15', fraction: -1, closing: 'TOTAL_LOSS' },
    { start: '2026-01-15', end, fraction: 1, closing: 'PERIOD_END' },
  ]);
  const withdrawal = ledgerReturn(
    {
      ...evidence,
      flows: [evidence.flows[0], { date: '2026-01-10', amount: -100 }, { date: '2026-01-15', amount: 100 }],
    },
    [100, 0],
  );
  assert.equal(withdrawal.fraction, null);
  assert.equal(withdrawal.periods?.[0].closing, 'FULL_WITHDRAWAL');
  assert.equal(withdrawal.periods?.[0].fraction, 0);
  assert.equal(withdrawal.periods?.[1].fraction, 1);
  assert.equal(ledgerReturn(evidence, [-100]).fraction, null);
});

test('derived fractional quantities liquidate precisely; a recurring quantity requires the executed units', () => {
  const entry = { ...buy, quantity: '', amount: '0.21', price: '0.7' };
  const sale = { ...entry, date: '2026-01-05', kind: 'sell' as const, quantity: '0.3', amount: '' };
  const result = reconstructLedger([deposit, entry, sale], true, end);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.hold, []);
  assert.equal(result.cash.get('USD'), 100);
  assert.equal(deriveTrade({ ...entry, amount: '1', price: '3' }), null);
});

test('cash aliases use local-currency face value, including foreign cash; trades cannot manufacture nominal cash', () => {
  const marked = pos('CASH.USD', '10', '100');
  for (const entry of [
    { ...marked, marketValue: '1000' },
    pos('CASH.EUR', '10', '1', 'USD'),
    { ...marked, price: '1', marketValue: '10.00000000000000000001' },
  ]) {
    assert.ok(valueCurrentPositions([entry], start, 'USD', {}, true).errors.length > 0);
    assert.ok(
      reconstructLedger([], false, start, { opening: { date: start, rows: [entry] } }).errors.length > 0,
    );
  }
  const foreign = pos('CASH.EUR', '10', '', 'EUR');
  const result = valueCurrentPositions([foreign], start, 'USD', { EUR: '1.2' }, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.positions[0].marketValue, 10);
  assert.equal(result.total, 12);
  for (const kind of ['buy', 'sell'] as const) {
    const fake = { ...buy, asset: 'CASH.USD', quantity: '1', price: '100', kind };
    assert.ok(reconstructLedger([deposit, fake], true, end).errors.some((e) => e.code === 'operation'));
    assert.equal(deriveTrade(fake), null);
    assert.ok(simplifyPurchases([fake], end).errors.length > 0);
  }
});
