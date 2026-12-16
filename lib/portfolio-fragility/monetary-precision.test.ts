import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { deriveTrade, emptyOperation, emptyPosition, valueCurrentPositions } from './ledger.ts';
import { interpretBrokerCsv, readBrokerCsv, reconcileBroker } from './intake.ts';
import {
  asNumber,
  compareMoney,
  convertMoney,
  moneyTerm,
  productComparison,
  readDecimal,
  sourceMoneyTerm,
  sumMoney,
} from './ledger-money.ts';

const sample = readFileSync(new URL('../../public/pfl/IBKR-SYNTHETIC.csv', import.meta.url), 'utf8');
function opening(currency: string, units: string, price: string, value: string) {
  const csv = sample
    .replaceAll('USD', currency)
    .replace(
      'Stocks,' + currency + ',DEMO,10,1,80,100,1000',
      'Stocks,' + currency + ',DEMO,' + units + ',1,80,' + price + ',' + value,
    )
    .replace('Stock,900,1000', 'Stock,0,' + value)
    .replace('Cash,100,100', 'Cash,0,0')
    .replace('Total,1000,1100', 'Total,0,' + value)
    .replace('Ending Cash,' + currency + ',100', 'Ending Cash,' + currency + ',0');
  const file = interpretBrokerCsv(readBrokerCsv(csv));
  assert.equal(file.kind, 'ibkr');
  return {
    current: valueCurrentPositions(file.positions, file.asOf, currency, {}, true),
    nav: reconcileBroker(file.audit, file.positions, file.asOf, currency, {}),
    trade: deriveTrade({
      ...emptyOperation,
      currency,
      kind: 'buy',
      asset: 'DEMO',
      quantity: units,
      price,
      amount: value,
    }),
  };
}

test('native-currency position, gross trade and IBKR NAV make the same inclusive decimal decision', () => {
  for (const [currency, priceAtBoundary, outside] of [
    ['USD', '300.995', '300.9949999999999999999'],
    ['EUR', '300.995', '300.9949999999999999999'],
    ['GBP', '300.995', '300.9949999999999999999'],
    ['CHF', '300.995', '300.9949999999999999999'],
    ['JPY', '300.5', '300.4999999999999999999'],
    ['KRW', '300.5', '300.4999999999999999999'],
    ['KWD', '300.9995', '300.9994999999999999999'],
    ['BHD', '300.9995', '300.9994999999999999999'],
  ]) {
    for (const [price, accepted] of [
      [priceAtBoundary, true],
      [outside, false],
    ] as const) {
      const { current, nav, trade } = opening(currency, '1', price, '301');
      assert.equal(current.errors.length === 0, accepted, currency + ' current mark');
      assert.equal(nav.status === 'RECONCILED', accepted, currency + ' broker');
      assert.equal(!!trade, accepted, currency + ' trade');
    }
  }
  assert.equal(opening('JPY', '3', '100.20', '301').nav.status, 'RECONCILED');
  assert.ok(opening('JPY', '3', '100.20', '301.00').current.errors.length);
});

test('unit-price uncertainty and independently declared precision retain their original meaning', () => {
  const quantity = readDecimal('15000.25')!;
  const comparison = productComparison(quantity, '1.2', moneyTerm('18000.80', 'USD')!, 'USD')!;
  assert.equal(asNumber(comparison.residual), 0.5);
  assert.equal(asNumber(comparison.amountBudget), 0.005);
  assert.equal(asNumber(comparison.printedPriceUncertainty), 750.0125);
  assert.equal(comparison.classification, 'NEEDS_PRECISE_PRICE');
  assert.equal(opening('USD', '15000.25', '1.2', '18000.80').trade, null);
  assert.equal(
    productComparison(readDecimal('0.125')!, '0.000080', moneyTerm('0.00001000', 'USD')!, 'USD')!
      .classification,
    'WITHIN_AMOUNT_PRECISION',
  );
  assert.equal(sourceMoneyTerm('9,12.58', 'USD'), null);
  assert.equal(asNumber(sourceMoneyTerm('9,102.5800', 'USD')!.budget), 0.00005);
  assert.equal(moneyTerm('0e-99999999999', 'USD'), null);
  assert.equal(moneyTerm('1', 'XAU'), null);
});

test('FX converts only local amounts and their source budgets with the documented decimal rate', () => {
  const yen = moneyTerm('301', 'JPY')!;
  const part = convertMoney(yen, readDecimal('0.0067540')!);
  assert.equal(asNumber(part.amount), 2.032954);
  assert.equal(asNumber(part.budget), 0.003377);
  const amount = sumMoney([part, moneyTerm('1.0000', 'USD')!]);
  const comparison = compareMoney(amount, moneyTerm('3.034', 'USD')!, 'USD');
  assert.equal(comparison.match, true);
  assert.equal(comparison.difference, 0.001046);
  assert.equal(comparison.tolerance, 0.003927);
  const file = interpretBrokerCsv(
    readBrokerCsv(
      sample +
        '\nBase Currency Exchange Rate,Header,Currency,Rate\nBase Currency Exchange Rate,Data,EUR,1.0000000000000000000001',
    ),
  );
  assert.equal(file.kind, 'ibkr');
  assert.equal(file.audit.fx.EUR, '1.0000000000000000000001');
});

test('binary presentation cannot reverse an exact rejection or certify an unrepresentable result', () => {
  const ccy = 'USD';
  assert.equal(
    productComparison(
      readDecimal('1')!,
      '100000000000000000001',
      moneyTerm('100000000000000000001', 'USD')!,
      ccy,
    )!.classification,
    'UNREPRESENTABLE',
  );
  assert.equal(
    compareMoney(moneyTerm('1e10', ccy)!, moneyTerm('10000000000.000000000000001', ccy)!, ccy).difference,
    1e-15,
  );
  const s = valueCurrentPositions(
    [{ ...emptyPosition, asset: 'AAA', currency: 'EUR', price: '1', quantity: '1e-300' }],
    '2026-01-30',
    ccy,
    { EUR: '1e-30' },
    true,
  );
  assert.ok(s.errors.some((e) => e.code === 'precision'));
});

test('a small converted equivalent cannot conceal lost minor-unit precision in a local cash balance', () => {
  const row = { ...emptyPosition, asset: 'CASH.USD', currency: 'USD', marketValue: '1000000000000000.01' };
  const fx = { USD: '0.000000000001' };
  assert.ok(valueCurrentPositions([row], '2026-01-30', 'EUR', fx, true).errors.length);
  const file = interpretBrokerCsv(
    readBrokerCsv(
      sample
        .replace('Base Currency,USD', 'Base Currency,EUR')
        .replace('Ending Cash,USD,100', 'Ending Cash,USD,1000000000000000.01'),
    ),
  );
  assert.equal(file.kind, 'ibkr');
  const rec = reconcileBroker(file.audit, file.positions, file.asOf, 'EUR', fx);
  const cashLine = file.positions.find((p) => p.asset === 'CASH.USD')!.sourceLine!;
  assert.ok(rec.blockingRows.includes(cashLine));
  assert.ok(!rec.includedLines.includes(cashLine));
  const gross = deriveTrade({
    ...emptyOperation,
    currency: 'USD',
    asset: 'SPY',
    quantity: '1',
    price: '1000000000000000.01',
  });
  assert.equal(gross, null);
});
