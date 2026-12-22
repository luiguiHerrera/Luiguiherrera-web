import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  interpretBrokerCsv,
  readBrokerCsv,
  reconcileBroker,
  assignGenericCsv,
  suggestMapping,
} from './intake.ts';

const sample = readFileSync(new URL('../../public/pfl/IBKR-SYNTHETIC.csv', import.meta.url), 'utf8').trim();
function parse(text = sample) {
  const imported = interpretBrokerCsv(readBrokerCsv(text));
  assert.equal(imported.kind, 'ibkr');
  return imported;
}
function balance(r: ReturnType<typeof parse>, rows = r.positions) {
  return reconcileBroker(r.audit, rows, r.asOf, r.baseCurrency, r.audit.fx);
}
test('every nonheader activity record has exactly one local audit entry, including unapplied cash and unknown discriminators', () => {
  const text =
    sample +
    '\nCash Report,Data,Ending Cash,EUR,bad-value\nOpen Positions,Data,Opaque,Stocks,USD,UNK,1,1,1,80,80';
  const r = parse(text),
    b = balance(r);
  assert.equal(r.audit.rows.length, readBrokerCsv(text).filter((row) => row[1] !== 'Header').length);
  assert.equal(new Set(r.audit.rows.map((x) => x.line)).size, r.audit.rows.length);
  assert.equal(r.cashDeclared, false);
  assert.equal(b.status, 'INSUFFICIENT');
  assert.equal(b.included, 1100);
  assert.equal(b.completeEligible, false);
  assert.equal(b.blockingRows.length, 2);
  assert.deepEqual(
    r.positions.map((p) => p.asset),
    ['DEMO', 'CASH.USD', 'CASH.EUR'],
  );
});
test('repair is tied to the original source line, identifier and currency', () => {
  const r = parse(sample + '\nCash Report,Data,Ending Cash,EUR,missing');
  const fixed = r.positions.map((p) =>
    p.currency === 'EUR' ? { ...p, marketValue: '0', quantity: '0' } : p,
  );
  const rec = reconcileBroker(r.audit, fixed, r.asOf, 'USD', { EUR: '1.02' });
  assert.equal(rec.status, 'RECONCILED');
  assert.deepEqual(rec.repairedLines, [17]);
  assert.equal(
    reconcileBroker(
      r.audit,
      fixed.map((p) => (p.currency === 'EUR' ? { ...p, asset: 'OTHER' } : p)),
      r.asOf,
      'USD',
      { EUR: '1.02' },
    ).completeEligible,
    false,
  );
});
test('reconciliation measures current NAV, signed difference, class controls and a bounded currency rounding budget', () => {
  const pass = balance(parse());
  assert.equal(pass.status, 'RECONCILED');
  assert.equal(pass.declared, 1100);
  assert.equal(pass.reconstructed, 1100);
  assert.equal(pass.positions, 1000);
  assert.equal(pass.cash, 100);
  assert.equal(pass.difference, 0);
  assert.ok(pass.tolerance! < 0.016);
  const fail = balance(parse(sample.replace('Total,1000,1100', 'Total,1000,1100.10')));
  assert.equal(fail.status, 'DIFFERENCE');
  assert.ok(Math.abs(fail.difference! - 0.1) < 1e-12);
  assert.ok(Math.abs(fail.relative! - 0.1 / 1100.1) < 1e-12);
  const cancel = balance(
    parse(sample.replace('Cash,100,100', 'Cash,100,95').replace('Stock,900,1000', 'Stock,900,1005')),
  );
  assert.equal(cancel.difference, 0);
  assert.equal(cancel.status, 'DIFFERENCE');
  assert.equal(
    balance(parse(sample.replace('Net Asset Value,Data,Total,1000,1100\n', ''))).status,
    'NAV_UNAVAILABLE',
  );
});
test('accrued interest, dividend accruals and obligations bridge NAV but are not weights', () => {
  const r = parse(
    sample.replace(
      'Net Asset Value,Data,Total,1000,1100',
      [
        'Net Asset Value,Data,Interest Accruals,0,2',
        'Net Asset Value,Data,Dividend Accruals,0,5',
        'Net Asset Value,Data,Other Liabilities,0,-4',
        'Net Asset Value,Data,Total,1000,1103',
      ].join('\n'),
    ),
  );
  const b = balance(r);
  assert.equal(b.other, 7);
  assert.equal(b.liabilities, -4);
  assert.equal(b.reconstructed, 1103);
  assert.equal(b.status, 'UNSUPPORTED');
  assert.equal(b.included, 1100);
  assert.equal(b.completeEligible, false);
  assert.deepEqual(
    r.positions.map((p) => p.asset),
    ['DEMO', 'CASH.USD'],
  );
});
test('repeated headers can change field order; foreign currency retains the declared closing rate and raw identity', () => {
  const text =
    sample.replace('Cash,100,100', 'Cash,100,112').replace('Total,1000,1100', 'Total,1000,1112') +
    '\n' +
    'Cash Report,Header,Total,Currency Summary,Currency\nCash Report,Data,10,Ending Cash,EUR\n' +
    'Base Currency Exchange Rate,Header,Currency,Rate\nBase Currency Exchange Rate,Data,EUR,1.20';
  const r = parse(text);
  assert.equal(r.audit.fx.EUR, '1.2');
  assert.equal(balance(r).status, 'RECONCILED');
});
test('ticker homonyms preserve provider identifiers and obtain distinct composition labels', () => {
  const hdr =
    'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Close Price,Value,Conid,ISIN,Listing Exch';
  const r = parse(
    sample.replace(
      /Open Positions,Header.*\nOpen Positions,Data.*\n/,
      hdr +
        '\n' +
        'Open Positions,Data,Summary,Stocks,USD,DEMO,1,600,600,111,US0000000001,NYSE\n' +
        'Open Positions,Data,Summary,Stocks,USD,DEMO,1,400,400,222,US0000000002,NASDAQ\n',
    ),
  );
  assert.deepEqual(
    r.positions.slice(0, 2).map((p) => p.asset),
    ['IBKR.111', 'IBKR.222'],
  );
  assert.deepEqual(
    r.positions.slice(0, 2).map((p) => p.identity?.ticker),
    ['DEMO', 'DEMO'],
  );
  assert.equal(r.positions[1].identity?.exchange, 'NASDAQ');
  assert.equal(balance(r).status, 'RECONCILED');
});
test('derivatives, missing headers, accounts and unbacked lots fail closed', () => {
  assert.equal(balance(parse(sample.replace('Summary,Stocks', 'Summary,Options'))).completeEligible, false);
  const multi = parse(sample + '\nAccount Information,Data,Account,SYNTHETIC-OTHER');
  assert.equal(balance(multi).status, 'UNSUPPORTED');
  assert.equal(multi.audit.unsupportedAccount, true);
  assert.equal(balance(parse(sample + '\nOther Holdings,Data,BTC,5')).completeEligible, false);
  assert.equal(
    balance(parse(sample + '\nOpen Positions,Data,Lot,Stocks,USD,XYZ,1,1,1,1,1')).completeEligible,
    false,
  );
  assert.equal(
    balance(parse(sample + '\nOpen Positions,Data,Lot,Stocks,USD,DEMO,12,1,1,1,1')).completeEligible,
    false,
  );
});
test('expenses, rebates, null and multicurrency commissions retain raw evidence; date, local clock, zone and settlement stay distinct', () => {
  const r = parse(
    sample +
      '\nTrades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,Proceeds,Comm/Fee,Commission Currency,Settle Date,TradeID\n' +
      [
        ['-1', 'USD'],
        ['+0.25', 'EUR'],
        ['0', 'USD'],
        ['', 'USD'],
      ]
        .map(
          ([fee, cc], i) =>
            'Trades,Data,Trade,Stocks,USD,DEMO,"2026-01-03, 10:15:00 EST",1,5,-5,' +
            fee +
            ',' +
            cc +
            ',20260105,' +
            (100 + i),
        )
        .join('\n'),
  );
  assert.deepEqual(
    r.operations.map((o) => o.fee),
    ['1', '-0.25', '0', ''],
  );
  assert.equal(r.operations[1].raw?.fee, '+0.25');
  assert.equal(r.operations[1].feeCurrency, 'EUR');
  assert.equal(r.operations[1].date, '2026-01-03');
  assert.equal(r.operations[1].time, '10:15:00');
  assert.equal(r.operations[1].timezone, 'EST');
  assert.equal(r.operations[1].settlementDate, '2026-01-05');
  assert.equal(r.ledgerIncomplete, true);
  assert.equal(balance(r).status, 'RECONCILED');
});
test('an order whose matched fills disagree is pending; nonidentical rows with the same execution id cannot certify', () => {
  const h =
    'Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,Proceeds,Comm/Fee,OrderID,TradeID';
  const r = parse(
    [
      sample,
      h,
      'Trades,Data,Order,Stocks,USD,DEMO,2026-01-10,2,10,-20,-2,11,',
      'Trades,Data,Trade,Stocks,USD,DEMO,2026-01-10,1,10,-10,-1,11,123',
      'Trades,Data,Trade,Stocks,USD,DEMO,2026-01-10,1,10,-10,-2,11,123',
    ].join('\n'),
  );
  assert.equal(r.operations.length, 1);
  assert.equal(r.ledgerIncomplete, true);
  assert.ok(r.audit.rows.some((x) => x.reason === 'ambiguousOrder'));
  assert.ok(r.audit.rows.some((x) => x.status === 'ERROR'));
});
test('a mapped Flex tabular file and translated generic columns have distinct provenance and punctuation rules', () => {
  const flex = interpretBrokerCsv(
    readBrokerCsv(
      'ClientAccountID;Symbol;Position;MarkPrice;PositionValue;CurrencyPrimary;ReportDate;Conid\nD1;AAA;10;12.50;125.00;USD;20261101;123',
    ),
  );
  assert.equal(flex.kind, 'generic');
  assert.equal(flex.broker, true);
  const f = assignGenericCsv(flex.records, flex.map, 'positions', 'dot', flex.broker);
  assert.equal(f.audit.format, 'IBKR_FLEX_POSITIONS');
  assert.equal(f.positions[0].identity?.conid, '123');
  const headers = ['Activo', 'Cantidad', 'Precio de mercado', 'Moneda', 'Fecha'];
  const mapping = suggestMapping(headers);
  const good = assignGenericCsv([['AAA', '2', '12,50', 'EUR', '2026-11-01']], mapping, 'positions', 'comma');
  const bad = assignGenericCsv([['AAA', '2', '12.50', 'EUR', '2026-11-01']], mapping, 'positions', 'comma');
  assert.equal(good.positions[0].price, '12.50');
  assert.equal(good.positions[0].raw?.valuation, '12,50');
  assert.equal(bad.audit.rows[0].status, 'PENDING');
  assert.equal(bad.positions[0].raw?.valuation, '12.50');
});
test('a future-dated conversion quote is not usable even when it would make NAV match', () => {
  const r = parse(
    sample +
      '\nCash Report,Data,Ending Cash,EUR,10\nBase Currency Exchange Rate,Header,Date,Currency,Rate\nBase Currency Exchange Rate,Data,2026-04-02,EUR,2',
  );
  assert.equal(r.audit.fx.EUR, undefined);
  assert.equal(balance(r).completeEligible, false);
  assert.ok(r.audit.rows.some((x) => x.reason === 'invalidFx'));
});
test('an ending interest accrual requires specific supporting NAV evidence with the same translated amount', () => {
  const details =
    '\nInterest Accruals,Header,Currency,Field Name,Amount\nInterest Accruals,Data,USD,Ending Accrual Balance,40';
  const wrong = parse(
    sample.replace(
      'Net Asset Value,Data,Total',
      'Net Asset Value,Data,Dividend Accruals,0,0\nNet Asset Value,Data,Total',
    ) + details,
  );
  assert.equal(balance(wrong).completeEligible, false);
  assert.ok(wrong.audit.rows.some((x) => x.section === 'Interest Accruals' && x.status === 'PENDING'));
  const supported = parse(
    sample.replace(
      'Net Asset Value,Data,Total,1000,1100',
      'Net Asset Value,Data,Interest Accruals,0,40\nNet Asset Value,Data,Total,1000,1140',
    ) + details,
  );
  assert.equal(balance(supported).other, 40);
  assert.equal(balance(supported).status, 'UNSUPPORTED');
  assert.ok(supported.audit.rows.some((x) => x.section === 'Interest Accruals' && x.status === 'AGGREGATE'));
});
test('settled cash in a second currency or an unrecognised cash disposition holds the snapshot open', () => {
  for (const ending of ['Ending Settled Cash,EUR,75', 'Unidentified Cash,JPY,350']) {
    const r = parse(sample + '\nCash Report,Data,' + ending);
    assert.equal(r.cashDeclared, false);
    assert.equal(balance(r).completeEligible, false);
  }
});
test('instrument enrichment rejects a conflicting ISIN or exchange and ambiguous quantities do not validate conflicting lot values', () => {
  const text =
    sample
      .replace('Cost Price,Close Price,Value', 'Cost Price,Close Price,Value,ISIN,Exchange')
      .replace('DEMO,10,1,80,100,1000', 'DEMO,10,1,80,100,1000,US78462F1030,NYSE') +
    '\nFinancial Instrument Information,Header,Symbol,Currency,ISIN,Conid,Exchange\nFinancial Instrument Information,Data,DEMO,USD,US4642874329,123456,NASDAQ';
  const r = parse(text);
  assert.equal(r.positions[0].identity?.conid, '');
  assert.equal(balance(r).completeEligible, false);
  const lot = parse(sample + '\nOpen Positions,Data,Lot,Stocks,USD,DEMO,10,1,80,200,2000');
  assert.equal(balance(lot).completeEligible, false);
});
test('original, interpretable statement values amended by the user cannot keep a broker-complete attribution', () => {
  const r = parse(sample);
  const edits = r.positions.map((p) =>
    p.asset === 'DEMO'
      ? { ...p, quantity: '9', marketValue: '900' }
      : { ...p, quantity: '200', marketValue: '200' },
  );
  const b = balance(r, edits);
  assert.equal(b.difference, 0);
  assert.equal(b.reconstructed, 1100);
  assert.equal(b.completeEligible, false);
  assert.equal(b.amendedLines.length, 2);
});
test('a standalone cash movement subtotal without underlying transactions blocks ledger certification', () => {
  const r = parse(
    sample +
      '\nDeposits & Withdrawals,Header,Currency,Date,Description,Amount\nDeposits & Withdrawals,Data,Total,,,55',
  );
  assert.equal(r.ledgerIncomplete, true);
  assert.ok(r.audit.rows.some((x) => x.reason === 'aggregateOnly' && x.scope === 'ledger'));
  assert.equal(balance(r).status, 'RECONCILED');
});
test('a ConID in a generic transaction file does not reverse a paid commission', () => {
  const file = interpretBrokerCsv(
    readBrokerCsv(
      'asset,conid,action,trade date,quantity,unit price,currency,commission\nALFA,1001,buy,2026-01-02,1,100,USD,3',
    ),
  );
  assert.equal(file.kind, 'generic');
  assert.equal(file.broker, false);
  const parsed = assignGenericCsv(file.records, file.map, 'operations', 'dot', file.broker);
  assert.equal(parsed.operations[0].fee, '3');
  assert.equal(parsed.audit.format, 'GENERIC_OPERATIONS');
});
test('partial index selection retains explicitly added valid cash and excludes an uninterpretable position', () => {
  const r = parse(sample + '\nCash Report,Data,Ending Cash,EUR,bad-value');
  const rows = [
    ...r.positions,
    { asset: 'CASH.CAD', currency: 'CAD', date: r.asOf, marketValue: '20', quantity: '20', price: '1' },
  ];
  const b = reconcileBroker(r.audit, rows, r.asOf, 'USD', { CAD: '.75' });
  assert.deepEqual(b.includedIndices, [0, 1, 3]);
  assert.deepEqual(b.addedIndices, [3]);
  assert.equal(b.included, 1115);
});
test('a cash-like symbol cannot disguise a non-par unit price as currency', () => {
  const mapping = suggestMapping(['asset', 'quantity', 'market price', 'value', 'currency', 'date']);
  const draft = assignGenericCsv(
    [['CASH.USD', '10', '100', '1000', 'USD', '2026-01-30']],
    mapping,
    'positions',
    'dot',
  );
  const b = reconcileBroker(draft.audit, draft.positions, '2026-01-30', 'USD', {});
  assert.equal(draft.audit.rows[0].status, 'PENDING');
  assert.equal(b.completeEligible, false);
  assert.equal(b.included, 0);
  assert.deepEqual(b.includedIndices, []);
});
