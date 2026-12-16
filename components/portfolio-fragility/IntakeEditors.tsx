'use client';

import { useState, type ReactNode } from 'react';
import { deriveTrade, type OperationInput, type PositionInput } from '@/lib/portfolio-fragility/intake';
import type { InstrumentIdentity } from '@/lib/portfolio-fragility/broker-types';
import { button, field, overview, type IntakeLabels } from './intake-copy';
import css from './IntakeForms.module.css';

const tradeColumns = [
  ['asset', 'asset'],
  ['date', 'date'],
  ['amount', 'amount'],
  ['price', 'tradePrice'],
  ['quantity', 'quantity'],
  ['currency', 'currency'],
  ['fee', 'fee'],
] as const;
const positionColumns = [
  ['asset', 'asset'],
  ['quantity', 'quantity'],
  ['price', 'valuation'],
  ['marketValue', 'value'],
  ['currency', 'currency'],
  ['date', 'date'],
] as const;
const kinds = [
  'buy',
  'sell',
  'deposit',
  'withdraw',
  'income',
  'expense',
  'tax',
  'interest',
  'rebate',
  'fee',
] as const;
function Cell({ name, children }: { name: string; children: ReactNode }) {
  return (
    <td>
      <span className={css.mobileLabel} aria-hidden="true">
        {name}
      </span>
      {children}
    </td>
  );
}
function IdentityFields({
  t,
  row,
  n,
  change,
}: {
  t: IntakeLabels;
  row: OperationInput | PositionInput;
  n: string;
  change: (v: { identity: InstrumentIdentity }) => void;
}) {
  const identity: InstrumentIdentity = row.identity ?? {
    provider: 'USER_LOCAL',
    providerId: '',
    conid: '',
    isin: '',
    ticker: row.asset,
    exchange: '',
    currency: row.currency,
    assetClass: '',
    multiplier: '',
  };
  const es = t.origin === 'Origen del portafolio';
  return (
    <details>
      <summary>{t.advanced}</summary>
      <div className={css.advanced}>
        {(['ticker', 'conid', 'isin', 'exchange', 'assetClass', 'providerId'] as const).map((key) => {
          const label =
            key === 'ticker'
              ? es
                ? 'Ticker original'
                : 'Original ticker'
              : key === 'assetClass'
                ? t.category
                : t[key];
          return (
            <label key={key}>
              {label}
              <input
                className={field}
                data-field={key}
                aria-label={label + n}
                value={identity[key]}
                readOnly={!!row.sourceLine}
                onChange={(event) =>
                  change({
                    identity: { ...identity, currency: row.currency, [key]: event.target.value.trim() },
                  })
                }
              />
            </label>
          );
        })}
      </div>
    </details>
  );
}
export function repeatedInstruments(rows: readonly (OperationInput | PositionInput)[]) {
  const bySymbol = new Map<string, (OperationInput | PositionInput)[]>();
  for (const row of rows) {
    if (!row.asset || row.asset.startsWith('CASH.') || ('kind' in row && !['buy', 'sell'].includes(row.kind)))
      continue;
    const key = row.asset.trim().toUpperCase() + '/' + row.currency.trim().toUpperCase();
    const group = bySymbol.get(key) ?? [];
    group.push(row);
    bySymbol.set(key, group);
  }
  return [...bySymbol]
    .filter(([, group]) => {
      if (group.length < 2) return false;
      const conids = group.map((r) => r.identity?.conid),
        iskeys = group.map((r) =>
          r.identity?.isin && r.identity?.exchange ? r.identity.isin + '@' + r.identity.exchange : '',
        );
      return (
        !(conids.every(Boolean) && new Set(conids).size === 1) &&
        !(iskeys.every(Boolean) && new Set(iskeys).size === 1)
      );
    })
    .map(([key]) => key);
}
export function TradeEditor({
  t,
  rows,
  simple,
  change,
  add,
  remove,
}: {
  t: IntakeLabels;
  rows: OperationInput[];
  simple: boolean;
  change: (i: number, v: Partial<OperationInput>) => void;
  add: () => void;
  remove: (i: number) => void;
}) {
  const [offset, setOffset] = useState(0);
  const page = Math.min(offset, Math.max(0, 25 * Math.floor((rows.length - 1) / 25)));
  return (
    <section className={overview} aria-label={simple ? t.simple : t.operation}>
      <h3 className="mb-2 font-semibold">
        {simple ? t.buy : t.operation} · {rows.length}
      </h3>
      <p className="mb-2 text-sm text-muted">{t.decimalHelp}</p>
      <table className={css.editor}>
        <thead>
          <tr>
            {!simple && <th scope="col">{t.kind}</th>}
            {tradeColumns.map(([key, label]) => (
              <th key={key} scope="col">
                {t[label]}
              </th>
            ))}
            <th scope="col">{simple ? t.advanced : t.timing}</th>
            <th scope="col">{t.remove}</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(page, page + 25).map((row, idx) => {
            const i = idx + page,
              n = ' ' + (i + 1),
              cashMove = !!row.kind && !['buy', 'sell'].includes(row.kind);
            const derived = cashMove ? null : deriveTrade(row);
            return (
              <tr
                key={i}
                data-pfl-op-row={simple ? undefined : i + 1}
                data-pfl-simple-row={simple ? i + 1 : undefined}
              >
                {!simple && (
                  <Cell name={t.kind}>
                    <select
                      className={field}
                      aria-label={t.kind + n}
                      data-field="kind"
                      value={row.kind}
                      onChange={(event) => change(i, { kind: event.target.value as OperationInput['kind'] })}
                    >
                      <option value="">{t.empty}</option>
                      {kinds.map((k) => (
                        <option key={k} value={k}>
                          {k === 'fee' ? t.charge : t[k]}
                        </option>
                      ))}
                    </select>
                  </Cell>
                )}
                {tradeColumns.map(([key, label]) => {
                  const estimate =
                    !row[key] && derived && (key === 'amount' || key === 'quantity' || key === 'price')
                      ? String(derived[key])
                      : '';
                  return (
                    <Cell key={key} name={t[label]}>
                      <input
                        data-field={key}
                        className={field}
                        aria-label={t[label] + n}
                        disabled={cashMove && ['asset', 'price', 'quantity'].includes(key)}
                        value={row[key]}
                        placeholder={key === 'date' ? 'YYYY-MM-DD' : undefined}
                        onChange={(event) => change(i, { [key]: event.target.value })}
                      />
                      {estimate && (
                        <output className="text-xs text-muted">
                          {t.derived} · {estimate}
                        </output>
                      )}
                    </Cell>
                  );
                })}
                <Cell name={simple ? t.advanced : t.timing}>
                  {!cashMove && <IdentityFields t={t} row={row} n={n} change={(patch) => change(i, patch)} />}
                  {!simple && (
                    <details>
                      <summary>{t.timing}</summary>
                      <div className={css.advanced}>
                        {(['time', 'timezone', 'settlementDate', 'sequence', 'feeCurrency'] as const).map(
                          (key) => (
                            <label key={key}>
                              {t[key]}
                              <input
                                aria-label={t[key] + n}
                                data-field={key}
                                className={field}
                                type={key === 'sequence' ? 'number' : 'text'}
                                step={key === 'sequence' ? 1 : undefined}
                                value={row[key] ?? ''}
                                onChange={(event) =>
                                  change(
                                    i,
                                    key === 'sequence'
                                      ? {
                                          sequence: event.target.value
                                            ? Number(event.target.value)
                                            : undefined,
                                        }
                                      : { [key]: event.target.value },
                                  )
                                }
                              />
                            </label>
                          ),
                        )}
                        <label>
                          {t.feeEffect}
                          <select
                            data-field="feeEffect"
                            className={field}
                            aria-label={t.feeEffect + n}
                            value={row.feeEffect ?? 'expense'}
                            onChange={(event) =>
                              change(i, { feeEffect: event.target.value as OperationInput['feeEffect'] })
                            }
                          >
                            <option value="expense">{t.expenseSign}</option>
                            <option value="cash">{t.cashSign}</option>
                          </select>
                        </label>
                      </div>
                    </details>
                  )}
                </Cell>
                <Cell name={t.remove}>
                  <button
                    type="button"
                    className={button}
                    aria-label={t.remove + n}
                    onClick={() => remove(i)}
                  >
                    ×
                  </button>
                </Cell>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className={button}
          data-pfl-add-operation={simple ? undefined : ''}
          data-pfl-add-purchase={simple ? '' : undefined}
          onClick={() => {
            add();
            setOffset(25 * Math.floor(rows.length / 25));
          }}
        >
          {simple ? t.addPurchase : t.add}
        </button>
        {rows.length > 25 && (
          <>
            <button
              type="button"
              className={button}
              disabled={page === 0}
              onClick={() => setOffset(page - 25)}
            >
              {t.previous}
            </button>
            <button
              type="button"
              className={button}
              disabled={page + 25 >= rows.length}
              onClick={() => setOffset(page + 25)}
            >
              {t.next}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
export function PositionEditor({
  t,
  rows,
  asOf,
  source,
  change,
  remove,
}: {
  t: IntakeLabels;
  rows: PositionInput[];
  asOf: string;
  source: 'opening' | 'derived' | 'broker';
  change: (i: number, patch: Partial<PositionInput>) => void;
  remove?: (i: number) => void;
}) {
  const [offset, setOffset] = useState(0);
  const page = Math.min(offset, Math.max(0, 25 * Math.floor((rows.length - 1) / 25)));
  return (
    <div>
      <table className={css.editor}>
        <thead>
          <tr>
            {positionColumns.map(([key, label]) => (
              <th key={key} scope="col">
                {t[label]}
              </th>
            ))}
            {source === 'opening' && <th scope="col">{t.advanced}</th>}
            {remove && <th scope="col">{t.remove}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.slice(page, page + 25).map((row, idx) => {
            const i = idx + page;
            return (
              <tr
                key={i}
                data-pfl-opening-row={source === 'opening' ? i + 1 : undefined}
                data-pfl-mark-row={source === 'opening' ? undefined : i + 1}
              >
                {positionColumns.map(([key, label]) => {
                  const cash = row.asset.startsWith('CASH.'),
                    hasSourceId = !!row.sourceLine;
                  const editable =
                    source === 'derived'
                      ? !cash && (key === 'price' || key === 'marketValue')
                      : !(
                          hasSourceId &&
                          ((key === 'asset' && row.identity?.ticker) ||
                            (key === 'currency' && row.identity?.currency) ||
                            (key === 'date' && asOf && row.date === asOf))
                        ) && !(cash && (key === 'price' || key === 'marketValue'));
                  const value = row[key] || (key === 'date' ? asOf : '');
                  return (
                    <Cell key={key} name={t[label]}>
                      {editable ? (
                        <input
                          data-field={key}
                          className={field}
                          aria-label={t[label] + ' ' + (i + 1)}
                          value={value}
                          onChange={(event) =>
                            change(i, {
                              [key]: event.target.value,
                              ...(key === 'quantity' && cash ? { marketValue: event.target.value } : {}),
                              ...(key === 'currency' && cash
                                ? { asset: 'CASH.' + event.target.value.toUpperCase() }
                                : {}),
                            })
                          }
                        />
                      ) : (
                        <span className="block py-2" data-field={key}>
                          {value || '—'}
                        </span>
                      )}
                    </Cell>
                  );
                })}
                {source === 'opening' && (
                  <Cell name={t.advanced}>
                    {!row.asset.startsWith('CASH.') && (
                      <IdentityFields
                        t={t}
                        row={row}
                        n={' ' + (i + 1)}
                        change={(patch) => change(i, patch)}
                      />
                    )}
                  </Cell>
                )}
                {remove && (
                  <Cell name={t.remove}>
                    <button
                      type="button"
                      className={button}
                      aria-label={t.remove + ' ' + (i + 1)}
                      onClick={() => remove(i)}
                    >
                      ×
                    </button>
                  </Cell>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length > 25 && (
        <div className="mt-2 flex gap-2">
          <button type="button" className={button} disabled={!page} onClick={() => setOffset(page - 25)}>
            {t.previous}
          </button>
          <button
            type="button"
            className={button}
            disabled={page + 25 >= rows.length}
            onClick={() => setOffset(page + 25)}
          >
            {t.next}
          </button>
        </div>
      )}
    </div>
  );
}
