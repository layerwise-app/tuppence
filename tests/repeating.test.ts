import { describe, expect, test } from 'vitest';
import { sample } from '~/config/tuppence';
import { addDays, addMonths } from '~/lib/dates';
import { findIncome, findRepeating } from '~/lib/detect';
import { nextFromPayments, step } from '~/lib/schedule';
import { balances } from '~/lib/schedule';
import { makeSample } from '~/lib/sample';
import { transaction } from './support/help';

// Many different days, so the sample works whenever someone opens it.
const days = ['2026-12-26', '2027-02-28', '2027-03-31', '2027-07-01', '2028-02-29', ...Array.from({ length: 40 }, (_, i) => addDays('2027-01-03', i * 11))];

describe('the sample', () => {
  test.each(days)('all 17 subscriptions are found on %s, with no false ones', (day) => {
    const book = makeSample(day);
    const found = findRepeating(book.transactions.values(), day);
    const stamps = found.filter((f) => f.type === 'subscription');
    expect(stamps.map((f) => f.name).sort()).toEqual(sample.subscriptions.map((s) => s.name).sort());
    expect(stamps.every((f) => f.sure)).toBe(true);
    expect(found.filter((f) => f.type === 'bill')).toHaveLength(sample.bills.length);
  });
  test('has about 1,300 transactions over 14 months, 2 refunds, and balances that never go below 0', () => {
    for (const day of days) {
      const book = makeSample(day);
      expect(Math.abs(book.transactions.size - 1300)).toBeLessThan(40);
      expect([...book.transactions.values()].filter((t) => t.kind === 'refund')).toHaveLength(2);
      let running = book.accounts.get('sample-checking')!.opening;
      const list = [...book.transactions.values()].filter((t) => t.accountId === 'sample-checking').sort((a, b) => (a.date < b.date ? -1 : 1));
      for (const tx of list) running += tx.amount;
      expect(running).toBe(balances(book).get('sample-checking'));
    }
  });
  test('finds 2 raised prices, 1 trial, and 1 yearly payment', () => {
    const found = findRepeating(makeSample('2026-12-26').transactions.values(), '2026-12-26');
    const raised = found.filter((f) => f.type === 'subscription' && f.changes.length);
    expect(raised.map((f) => [f.name, f.changes[0]!.before, f.changes[0]!.after])).toEqual([['Lantern Row', 1549, 1799], ['Motionboard', 2400, 2900]]);
    expect(found.filter((f) => f.trial).map((f) => f.name)).toEqual(['Fernglass Field Guides']);
    expect(found.filter((f) => f.interval === 'yearly').map((f) => f.name)).toEqual(['Paperkite Passwords']);
  });
  test('finds the paycheck', () => {
    expect(findIncome(makeSample('2026-12-26').transactions.values(), '2026-12-26')).toMatchObject({ interval: 'biweekly', amount: sample.pay.amount });
  });
});

const series = (dates: string[], amounts: number[] | number, merchant = 'Thing', categoryId = 'other') =>
  dates.map((date, i) => transaction({ id: `${merchant}${i}`, date, merchant, raw: merchant, categoryId, amount: -(Array.isArray(amounts) ? amounts[i]! : amounts) }));

test('groceries every Saturday are not a subscription', () => {
  const dates = Array.from({ length: 30 }, (_, i) => addDays('2026-01-03', i * 7));
  expect(findRepeating(series(dates, dates.map((_, i) => 4000 + ((i * 977) % 3100)), 'Market', 'groceries'), dates[29]!)).toEqual([]);
});
test('a few days of drift and a small rise are fine', () => {
  const [found] = findRepeating(series(['2026-01-10', '2026-02-12', '2026-03-10', '2026-04-08', '2026-05-11'], [900, 900, 900, 990, 990]), '2026-05-20');
  expect(found).toMatchObject({ interval: 'monthly', sure: true, price: 990, changes: [{ date: '2026-04-08', before: 900, after: 990 }] });
});
test('yearly payments need 2, quarterly ones 3', () => {
  expect(findRepeating(series(['2025-03-01', '2026-03-02'], 3500), '2026-04-01')[0]).toMatchObject({ interval: 'yearly', sure: true });
  expect(findRepeating(series(['2025-12-01', '2026-03-02'], 3500), '2026-04-01')[0]).toMatchObject({ interval: 'quarterly', sure: false });
});
test('something that stopped is not found', () => {
  expect(findRepeating(series(['2025-01-10', '2025-02-10', '2025-03-10', '2025-04-10'], 900), '2026-04-01')).toEqual([]);
});

describe('the 29th, 30th, and 31st', () => {
  test('the 31st lands on the last day of short months and comes back', () => {
    const dates = ['2026-12-31'];
    for (let i = 0; i < 4; i++) dates.push(step(dates.at(-1)!, 'monthly', 31));
    expect(dates).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });
  test('a leap year has a February 29', () => {
    expect(addMonths('2028-01-31', 1, 31)).toBe('2028-02-29');
    expect(step('2028-02-29', 'yearly', 29)).toBe('2029-02-28');
  });
  test('the next date is found from a February payment', () => {
    expect(nextFromPayments({ nextDate: '', interval: 'monthly', anchor: 31 }, [{ date: '2027-02-28' }])).toBe('2027-03-31');
    expect(nextFromPayments({ nextDate: '', interval: 'monthly', anchor: 1 }, [{ date: '2027-01-31' }])).toBe('2027-03-01');
  });
  test('month-end payments repeat with the right day', () => {
    const [found] = findRepeating(series(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31'], 1099), '2026-06-02');
    expect(found).toMatchObject({ anchor: 31, interval: 'monthly', sure: true });
  });
});
