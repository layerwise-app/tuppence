import { describe, expect, test } from 'vitest';
import { currencies, theme } from '~/config/tuppence';
import { convert, money, parseAmount, toDecimal } from '~/lib/money';
import { checkRow } from '~/lib/model';
import { balances, dueBetween, nextPayday, safeToSpend, savedInAYear } from '~/lib/schedule';
import { monthView } from '~/lib/months';
import { account, bill, book, income, subscription, transaction } from './support/help';

test('12 currencies, with a yen that has no decimals', () => {
  expect(Object.keys(currencies)).toHaveLength(12);
  expect(money(128460, 'USD')).toBe('$1,284.60');
  expect(money(-5, 'EUR')).toBe('−€0.05');
  expect(money(1234567, 'JPY')).toBe('¥1,234,567');
  expect(toDecimal(-7, 'GBP')).toBe('-0.07');
});
test.each([
  ['1,284.60', 'USD', 128460], ['1.284,60 €', 'EUR', 128460], ['(42.10)', 'USD', -4210], ['42.10-', 'USD', -4210], ['¥1,780', 'JPY', 1780],
  ['-$4.75', 'USD', -475], ['$-4.75', 'USD', -475], ['1 150,00', 'EUR', 115000], ["2'400.50", 'CHF', 240050], ['60', 'USD', 6000], ['1,234', 'USD', 123400], ['0.1', 'USD', 10], ['x', 'USD', null]
] as const)('reads %s', (text, currency, want) => expect(parseAmount(text, currency)).toBe(want));

test('sums stay exact across 20,000 rows', () => {
  const rows = Array.from({ length: 20_000 }, (_, i) => transaction({ id: `t${i}`, amount: i % 2 ? -10 : 1_000_000_000_19, date: '2026-05-14' }));
  const made = book({ accounts: [account({ opening: 1 })], transactions: rows });
  expect(balances(made).get('a1')).toBe(1 + 10_000 * 1_000_000_000_19 - 10_000 * 10);
  // The same sum in decimals drifts.
  const dimes = Array.from({ length: 20_000 }, (_, i) => transaction({ id: `d${i}`, amount: -10 }));
  expect(dimes.reduce((n, t) => n + t.amount / 100, 0)).not.toBe(-2000);
  expect(money(balances(book({ accounts: [account()], transactions: dimes })).get('a1')!, 'USD')).toBe('−$2,000.00');
});

test('a typed rate converts exactly, and a missing one is never guessed', () => {
  expect(convert(10_000, 'EUR', 'USD', { EUR: '1.0842' })).toBe(10_842);
  expect(convert(1_000, 'JPY', 'USD', { JPY: '0.0065' })).toBe(650);
  expect(convert(-333, 'EUR', 'JPY', { EUR: '161.5' })).toBe(-538);
  expect(convert(100, 'EUR', 'USD', {})).toBeNull();
});

describe('safe to spend', () => {
  const today = '2026-05-28';
  test('takes bills before payday and the amount to keep from the balance', () => {
    const made = book({ accounts: [account({ opening: 200_000 })], bills: [bill()], incomes: [income()], subscriptions: [subscription()], keep: 5_000 });
    const result = safeToSpend(made, today);
    expect(result).toMatchObject({ payday: '2026-06-05', balance: 200_000, dueTotal: 101_199, keep: 5_000, safe: 93_801 });
  });
  test('a refund raises it, and a bill due today counts', () => {
    const made = book({
      accounts: [account({ opening: 50_000 })], incomes: [income()], bills: [bill({ nextDate: today, amount: 10_000 })],
      transactions: [transaction({ id: 'x', amount: -8_000 }), transaction({ id: 'y', amount: 8_000, kind: 'refund' }), transaction({ id: 'z', amount: 2_500, kind: 'refund' })]
    });
    expect(safeToSpend(made, today)).toMatchObject({ balance: 52_500, dueTotal: 10_000, safe: 42_500 });
  });
  test('a bill on payday itself waits for the pay, and a late one still counts', () => {
    const made = book({ accounts: [account({ opening: 50_000 })], incomes: [income()], bills: [bill({ id: 'b1', nextDate: '2026-06-05', amount: 1 }), bill({ id: 'b2', nextDate: '2026-05-26', amount: 20 })] });
    const result = safeToSpend(made, today);
    expect(result.due.map((d) => [d.id, d.date, d.late])).toEqual([['b2', today, true]]);
  });
  test('weekly payments count each time, canceled and paused ones never', () => {
    const made = book({
      incomes: [income({ nextDate: '2026-06-15', interval: 'monthly' })],
      subscriptions: [subscription({ id: 'w', interval: 'weekly', nextDate: '2026-05-29', price: 100 }), subscription({ id: 'c', status: 'canceled' }), subscription({ id: 'p', status: 'paused' })]
    });
    expect(dueBetween(made, today, '2026-06-15').map((d) => d.date)).toEqual(['2026-05-29', '2026-06-05', '2026-06-12']);
  });
  test('money in another currency is left out until there is a rate', () => {
    const accounts = [account({ opening: 10_000 }), account({ id: 'a2', currency: 'EUR', opening: 10_000 })];
    expect(safeToSpend(book({ accounts }), today)).toMatchObject({ balance: 10_000, missingRates: ['EUR'] });
    expect(safeToSpend(book({ accounts, rates: { EUR: '1.1' } }), today)).toMatchObject({ balance: 21_000, missingRates: [] });
  });
  test('payday today means the next one', () => {
    expect(nextPayday(book({ incomes: [income({ nextDate: today })] }), today)!.date).toBe('2026-06-11');
  });
});

test('canceling saves every payment in the next 12 months', () => {
  expect(savedInAYear(subscription({ nextDate: '2026-06-02' }), '2026-05-28')).toBe(12 * 1199);
  expect(savedInAYear(subscription({ interval: 'yearly', nextDate: '2027-01-02' }), '2026-05-28')).toBe(1199);
  // Canceled a while ago: the next date is in the past, and it is still 12 payments.
  expect(savedInAYear(subscription({ status: 'canceled', canceledOn: '2026-12-26', nextDate: '2026-12-28', anchor: 28 }), '2027-01-30')).toBe(12 * 1199);
});
test('refunds lower a month, transfers are left out, and splits count in their own category', () => {
  const made = book({
    accounts: [account()],
    transactions: [
      transaction({ id: '1', amount: -9_000, categoryId: 'clothing' }), transaction({ id: '2', amount: 3_000, categoryId: 'clothing', kind: 'refund' }),
      transaction({ id: '3', amount: -50_000, kind: 'transfer', categoryId: 'transfer' }),
      transaction({ id: '4', amount: -1_000, splits: [{ categoryId: 'coffee', amount: -300, note: '' }, { categoryId: 'fun', amount: -700, note: '' }] })
    ]
  });
  const view = monthView(made, '2026-05', '2026-06-20');
  expect(Object.fromEntries(view.rows.map((r) => [r.categoryId, r.spent]))).toEqual({ clothing: 6_000, coffee: 300, fun: 700 });
});
test('the parts of a split must add up', () => {
  const parts = [{ categoryId: 'coffee', amount: -300, note: '' }, { categoryId: 'fun', amount: -100, note: '' }];
  expect(() => checkRow('transactions', transaction({ splits: parts }))).toThrow('add up');
  expect(() => checkRow('transactions', transaction({ amount: 4.75 }))).toThrow('Bad amount');
});
test('the theme has the same names in light and dark', () => {
  expect(Object.keys(theme.dark)).toEqual(Object.keys(theme.light));
});
