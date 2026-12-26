import type { Currency } from '~/config/tuppence';
import {
  addDays, addMonths, dayOfMonth, daysBetween, daysInMonth, makeDay, type Day
} from './dates';
import type { Account, Bill, Book, Income, Interval, Subscription, Transaction } from './model';
import { convert } from './money';

/** A payment may land this many days late before the next one is assumed. */
const GRACE_DAYS = 5;

/** The date after `day`. Months aim for `anchor` and clamp in short ones. */
export function step(day: Day, interval: Interval, anchor: number, n = 1): Day {
  switch (interval) {
    case 'once': return day;
    case 'weekly': return addDays(day, 7 * n);
    case 'biweekly': return addDays(day, 14 * n);
    case 'semimonthly': {
      let current = day;
      for (let i = 0; i < Math.abs(n); i++) current = semimonthly(current, n > 0);
      return current;
    }
    case 'monthly': return addMonths(day, n, anchor);
    case 'quarterly': return addMonths(day, 3 * n, anchor);
    case 'yearly': return addMonths(day, 12 * n, anchor);
  }
}

/** Twice a month means the 15th and the last day. */
function semimonthly(day: Day, forward: boolean): Day {
  const [year, month, date] = [+day.slice(0, 4), +day.slice(5, 7), dayOfMonth(day)];
  if (forward) {
    if (date < 15) return makeDay(year, month, 15);
    if (date < daysInMonth(year, month)) return makeDay(year, month, 31);
    return addMonths(day, 1, 15);
  }
  return date > 15 ? makeDay(year, month, 15) : addMonths(day, -1, 31);
}

/**
 * The date after one that may have moved. A payment due on the 1st can land
 * on the 31st or be dragged to the 3rd, so this snaps it to the closest date
 * it was meant for before moving on.
 */
export function follow(day: Day, interval: Interval, anchor: number): Day {
  if (interval !== 'monthly' && interval !== 'quarterly' && interval !== 'yearly')
    return step(day, interval, anchor);
  const meant = [-1, 0, 1]
    .map((n) => addMonths(day, n, anchor))
    .reduce((best, d) => (Math.abs(daysBetween(d, day)) < Math.abs(daysBetween(best, day)) ? d : best));
  return step(meant, interval, anchor);
}

type Repeating = { nextDate: Day; interval: Interval; anchor: number };

/**
 * The next date to expect. A date that passed a few days ago is still due,
 * because banks run late. After that, it rolls on to the next one.
 */
export function nextDue(item: Repeating, today: Day): Day | null {
  let date = item.nextDate;
  if (item.interval === 'once') return daysBetween(date, today) > GRACE_DAYS ? null : date;
  for (let i = 0; i < 2000 && daysBetween(date, today) > GRACE_DAYS; i++)
    date = follow(date, item.interval, item.anchor);
  return date;
}

export type Due = {
  key: string;
  kind: 'bill' | 'plan' | 'subscription';
  id: string;
  name: string;
  /** When it lands on the line. A late one counts as today. */
  date: Day;
  late: boolean;
  amount: number;
  currency: Currency;
  /** Only the next one can be dragged; later ones follow the interval. */
  first: boolean;
};

const isLive = (sub: Subscription) => sub.status === 'active' || sub.status === 'trial';

/** Every bill, plan, and renewal from today up to, and not including, `end`. */
export function dueBetween(book: Book, today: Day, end: Day): Due[] {
  const found: Due[] = [];
  const add = (item: Bill | Subscription, kind: Due['kind'], amount: number) => {
    let date = nextDue(item, today);
    for (let i = 0; date !== null && date < end && i < 400; i++) {
      const late = date < today;
      found.push({
        key: `${item.id}:${date}`, kind, id: item.id, name: item.name,
        date: late ? today : date, late, amount, currency: item.currency, first: i === 0
      });
      if (item.interval === 'once') break;
      date = follow(date, item.interval, item.anchor);
    }
  };
  for (const bill of book.bills.values()) add(bill, bill.type, bill.amount);
  for (const sub of book.subscriptions.values()) if (isLive(sub)) add(sub, 'subscription', sub.price);
  return found.sort(
    (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : b.amount - a.amount || (a.key < b.key ? -1 : 1))
  );
}

/** The first payday after today, and the income that brings it. */
export function nextPayday(book: Book, today: Day): { date: Day; income: Income } | null {
  let best: { date: Day; income: Income } | null = null;
  for (const income of book.incomes.values()) {
    let date: Day = income.nextDate;
    if (income.interval === 'once' && date <= today) continue;
    for (let i = 0; i < 2000 && date <= today; i++) date = step(date, income.interval, income.anchor);
    if (!best || date < best.date) best = { date, income };
  }
  return best;
}

export function balances(book: Book): Map<string, number> {
  const totals = new Map<string, number>();
  for (const account of book.accounts.values()) totals.set(account.id, account.opening);
  for (const tx of book.transactions.values()) {
    const before = totals.get(tx.accountId);
    if (before !== undefined) totals.set(tx.accountId, before + tx.amount);
  }
  return totals;
}

export type SafeToSpend = {
  currency: Currency;
  today: Day;
  payday: Day;
  income: Income | null;
  accounts: { account: Account; balance: number; inHome: number }[];
  /** Counted accounts in a currency without a rate. They are left out. */
  missingRates: Currency[];
  balance: number;
  due: (Due & { inHome: number })[];
  dueTotal: number;
  keep: number;
  safe: number;
};

export function safeToSpend(book: Book, today: Day): SafeToSpend {
  const settings = book.settings.get('settings');
  const currency = settings?.homeCurrency ?? 'USD';
  const rates = settings?.rates ?? {};
  const next = nextPayday(book, today);
  // Without a payday, look 14 days ahead.
  const payday = next?.date ?? addDays(today, 14);
  const missing = new Set<Currency>();
  const held = balances(book);

  const accounts: SafeToSpend['accounts'] = [];
  for (const account of book.accounts.values()) {
    if (!account.counted) continue;
    const balance = held.get(account.id) ?? 0;
    const inHome = convert(balance, account.currency, currency, rates);
    if (inHome === null) missing.add(account.currency);
    else accounts.push({ account, balance, inHome });
  }
  const due: SafeToSpend['due'] = [];
  for (const item of dueBetween(book, today, payday)) {
    const inHome = convert(item.amount, item.currency, currency, rates);
    if (inHome === null) missing.add(item.currency);
    else due.push({ ...item, inHome });
  }
  const balance = accounts.reduce((n, a) => n + a.inHome, 0);
  const dueTotal = due.reduce((n, d) => n + d.inHome, 0);
  const keep = settings?.keep ?? 0;
  return {
    currency, today, payday, income: next?.income ?? null, accounts,
    missingRates: [...missing], balance, due, dueTotal, keep,
    safe: balance - dueTotal - keep
  };
}

const PER_YEAR: Record<Interval, number> = {
  once: 0, weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12, quarterly: 4, yearly: 1
};

export const perYear = (price: number, interval: Interval): number => price * PER_YEAR[interval];
export const perMonth = (price: number, interval: Interval): number =>
  Math.round(perYear(price, interval) / 12);

/** What canceling on `from` saves in the 12 months that follow. */
export function savedInAYear(sub: Subscription, from: Day): number {
  const end = addMonths(from, 12);
  let count = 0;
  let date = nextDue(sub, from);
  if (date === null || sub.interval === 'once') return 0;
  // A payment that was due earlier isn't in the next 12 months.
  while (date < from) date = follow(date, sub.interval, sub.anchor);
  for (; date < end && count < 60; count++) date = follow(date, sub.interval, sub.anchor);
  return count * sub.price;
}

/** Works out the next date again from the payments that arrived. */
export function nextFromPayments(
  item: Repeating,
  payments: Pick<Transaction, 'date'>[]
): Day {
  if (payments.length === 0) return item.nextDate;
  const last = payments.reduce((max, tx) => (tx.date > max ? tx.date : max), payments[0]!.date);
  return follow(last, item.interval, item.anchor);
}
