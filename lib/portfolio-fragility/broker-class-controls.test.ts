import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { interpretBrokerCsv, readBrokerCsv, reconcileBroker } from './intake.ts';

const sample = readFileSync(new URL('../../public/pfl/IBKR-SYNTHETIC.csv', import.meta.url), 'utf8');
const stock = 'Net Asset Value,Data,Stock,900,1000';
const fund = 'Net Asset Value,Data,ETF,0,100';
function balance(text: string) {
  const draft = interpretBrokerCsv(readBrokerCsv(text));
  assert.equal(draft.kind, 'ibkr');
  return reconcileBroker(draft.audit, draft.positions, draft.asOf, draft.baseCurrency, draft.audit.fx);
}
const split = sample.replace(stock, 'Net Asset Value,Data,Stock,900,900\n' + fund);
const genuineSplit = split.replace(
  'DEMO,10,1,80,100,1000',
  'DEMO,9,1,80,100,900\nOpen Positions,Data,Summary,ETF,USD,FUND,1,1,100,100,100',
);
test('NAV cancellation cannot cancel independent provider Stock and ETF controls', () => {
  const b = balance(split);
  assert.equal(b.status, 'DIFFERENCE');
  assert.equal(b.navStatus, 'RECONCILED');
  assert.equal(b.difference, 0);
  assert.equal(b.completeEligible, false);
  assert.deepEqual(
    b.classControls.map((c) => [c.label, c.raw, c.actual, c.difference, c.status]),
    [
      ['Cash', '100', 100, 0, 'MATCH'],
      ['Stock', '900', 1000, -100, 'DIFFERENCE'],
      ['ETF', '100', 0, 100, 'DIFFERENCE'],
    ],
  );
  assert.deepEqual(b.blockingRows, [9, 10]);
});
test('a single Stock label preserves IBKR classification even for an ETF ticker, separate explicit categories can reconcile', () => {
  assert.equal(balance(sample.replaceAll('DEMO,10', 'SPY,10')).status, 'RECONCILED');
  assert.equal(balance(genuineSplit).status, 'RECONCILED');
  const grouped = balance(sample.replace('Summary,Stocks', 'Summary,ETF'));
  assert.equal(grouped.classControls.find((c) => c.label === 'Stock')?.status, 'AMBIGUOUS');
  assert.equal(grouped.completeEligible, false);
});
test('explicit parent controls cross-check child scopes independently and ambiguous overlapping labels cannot prove a match', () => {
  const explicit = balance(
    genuineSplit.replace(fund, fund + '\nNet Asset Value,Data,Stocks and ETFs,0,1000'),
  );
  assert.equal(explicit.status, 'RECONCILED');
  const parent = explicit.classControls.find((c) => c.scope === 'stocks_etfs');
  assert.equal(parent?.kind, 'aggregate');
  assert.equal(parent?.actual, 1000);
  const opaque = balance(genuineSplit.replace(fund, fund + '\nNet Asset Value,Data,Equities,0,1000'));
  assert.equal(opaque.status, 'INSUFFICIENT');
  assert.equal(opaque.classControls.at(-1)?.status, 'AMBIGUOUS');
  const onlyParent = balance(
    genuineSplit.replace(
      'Net Asset Value,Data,Stock,900,900\n' + fund,
      'Net Asset Value,Data,Stocks and ETFs,0,1000',
    ),
  );
  assert.equal(onlyParent.classControls.at(-1)?.status, 'MATCH');
  assert.equal(onlyParent.status, 'INSUFFICIENT');
});
test('duplicate equivalence includes original layout, period values, label, currency and source section', () => {
  const same = balance(sample.replace(stock, stock + '\n' + stock));
  assert.equal(same.status, 'RECONCILED');
  assert.equal(same.classControls.at(-1)?.status, 'DUPLICATE');
  assert.equal(same.classControls.at(-1)?.duplicateOf, 9);
  for (const other of [
    stock.replace('900,1000', '900,999'),
    stock.replace('900,1000', '899,1000'),
    stock.replace('Stock,', 'Stocks,'),
  ]) {
    const conflict = balance(sample.replace(stock, stock + '\n' + other));
    assert.equal(conflict.status, 'INSUFFICIENT');
    assert.equal(conflict.classControls.at(-1)?.status, 'AMBIGUOUS');
  }
  const independent = balance(sample + 'Cash Report,Data,Ending Cash,Base Currency Summary,100\n');
  assert.equal(independent.status, 'RECONCILED');
  assert.equal(independent.classControls.at(-1)?.scope, 'cash');
  assert.equal(independent.classControls.at(-1)?.status, 'MATCH');
});
test('identity or class coverage missing, unknown class, unsupported denomination and conflicting dates are visible', () => {
  const none = balance(sample.replace('Net Asset Value,Data,Cash,100,100\n', '').replace(stock + '\n', ''));
  assert.equal(none.navStatus, 'RECONCILED');
  assert.equal(none.status, 'INSUFFICIENT');
  assert.equal(none.uncoveredClassLines.length, 2);
  const unknown = balance(sample.replace(stock, stock + '\nNet Asset Value,Data,Unmapped Widget,0,0'));
  assert.equal(unknown.status, 'INSUFFICIENT');
  assert.equal(unknown.classControls.at(-1)?.status, 'UNSUPPORTED');
  const foreign = balance(
    sample.replace(
      stock,
      stock +
        '\nNet Asset Value,Header,Asset Class,Prior Total,Current Total,Currency\nNet Asset Value,Data,ETF,0,0,JPY\nNet Asset Value,Header,Asset Class,Prior Total,Current Total',
    ),
  );
  assert.equal(foreign.status, 'INSUFFICIENT');
  assert.equal(foreign.classControls.at(-1)?.currency, 'JPY');
  const dated = balance(
    sample.replace(
      stock,
      stock +
        '\nNet Asset Value,Header,Asset Class,Prior Total,Current Total,Report Date\nNet Asset Value,Data,ETF,0,0,2026-02-01\nNet Asset Value,Header,Asset Class,Prior Total,Current Total',
    ),
  );
  assert.equal(dated.completeEligible, false);
});
test('FX translation checks each source class and separately compares source-currency subtotals', () => {
  const foreign =
    split.replace(
      'DEMO,10,1,80,100,1000',
      'DEMO,9,1,80,100,900\nOpen Positions,Data,Summary,ETF,EUR,FUND,2,1,10,25,50\nOpen Positions,Data,Subtotal,ETF,EUR,,,,,,50',
    ) + 'Base Currency Exchange Rate,Header,Currency,Rate\nBase Currency Exchange Rate,Data,EUR,2\n';
  const exact = balance(foreign);
  assert.equal(exact.status, 'RECONCILED');
  assert.deepEqual(
    exact.classControls.filter((c) => c.scope === 'etf').map((c) => [c.currency, c.actual]),
    [
      ['USD', 100],
      ['EUR', 50],
    ],
  );
  const wrong = balance(foreign.replace('Subtotal,ETF,EUR,,,,,,50', 'Subtotal,ETF,EUR,,,,,,90'));
  assert.equal(wrong.navStatus, 'RECONCILED');
  assert.equal(wrong.status, 'DIFFERENCE');
  assert.equal(wrong.classControls.at(-1)?.difference, 40);
  const missing = balance(
    foreign.replace('Base Currency Exchange Rate,Data,EUR,2', 'Base Currency Exchange Rate,Data,EUR,invalid'),
  );
  assert.equal(missing.completeEligible, false);
  assert.equal(missing.classControls.find((c) => c.scope === 'etf')?.actual, null);
});

test('an unresolved economic position in the same class makes its displayed check incomplete', () => {
  const b = balance(sample + 'Open Positions,Data,Opaque,Stocks,USD,NEW,1,1,10,10,10\n');
  const stocks = b.classControls.find((c) => c.scope === 'stock');
  assert.equal(stocks?.status, 'INSUFFICIENT');
  assert.equal(stocks?.actual, null);
  assert.equal(b.completeEligible, false);
});
test('a contract-specific subtotal cannot cover a same-symbol security or certify the entire class', () => {
  const tagged = sample
    .replace('Cost Price,Close Price,Value', 'Cost Price,Close Price,Value,Conid')
    .replace(
      'DEMO,10,1,80,100,1000',
      'DEMO,6,1,80,100,600,111\nOpen Positions,Data,Summary,Stocks,USD,DEMO,4,1,80,100,400,222',
    );
  const restricted = 'Open Positions,Data,Subtotal,Stocks,USD,DEMO,,,,,600,111\n';
  const b = balance(tagged + restricted);
  const check = b.classControls.at(-1);
  assert.equal(check?.kind, 'restricted');
  assert.equal(check?.status, 'MATCH');
  assert.equal(check?.actual, 600);
  assert.equal(check?.conid, '111');
  assert.equal(check?.detailLines.length, 1);
  assert.equal(balance(tagged + restricted.replace('600,111', '1000,111')).status, 'DIFFERENCE');
  assert.equal(balance(tagged.replace(stock + '\n', '') + restricted).completeEligible, false);
});
test('a changed class or an erased source identity cannot be used to repair an independent control', () => {
  const parsed = interpretBrokerCsv(readBrokerCsv(split));
  assert.equal(parsed.kind, 'ibkr');
  for (const identity of [undefined, { ...parsed.positions[0].identity!, assetClass: 'ETF' }]) {
    const b = reconcileBroker(
      parsed.audit,
      [{ ...parsed.positions[0], identity }, ...parsed.positions.slice(1)],
      parsed.asOf,
      parsed.baseCurrency,
      {},
    );
    assert.equal(b.completeEligible, false);
    assert.ok(b.blockingRows.includes(parsed.positions[0].sourceLine!));
  }
});

test('current long and short columns must reconcile independently even when every net NAV subtotal matches', () => {
  const gross = sample
    .replace('Prior Total,Current Total', 'Prior Total,Current Long,Current Short,Current Total')
    .replace('Cash,100,100', 'Cash,100,100,0,100')
    .replace('Stock,900,1000', 'Stock,900,1100,-100,1000')
    .replace('Total,1000,1100', 'Total,1000,1200,-100,1100');
  const b = balance(gross);
  assert.equal(b.navStatus, 'RECONCILED');
  assert.equal(b.status, 'DIFFERENCE');
  assert.deepEqual(
    b.classControls.filter((c) => c.scope === 'stock').map((c) => [c.field, c.difference]),
    [
      ['Current Total', 0],
      ['Current Long', 100],
      ['Current Short', -100],
    ],
  );
  assert.deepEqual(
    b.classControls.filter((c) => c.scope === 'net_assets').map((c) => c.difference),
    [100, -100],
  );
  const parsed = interpretBrokerCsv(readBrokerCsv(gross));
  assert.equal(parsed.kind, 'ibkr');
  assert.equal(new Set(parsed.audit.rows.map((r) => r.line)).size, parsed.audit.rows.length);
  const clean = gross
    .replace('Stock,900,1100,-100', 'Stock,900,1000,0')
    .replace('Total,1000,1200,-100', 'Total,1000,1100,0');
  assert.equal(balance(clean).status, 'RECONCILED');
  assert.equal(
    balance(clean.replace('Stock,900,1000,0,1000', 'Stock,900,1000,,1000')).completeEligible,
    false,
  );
});
