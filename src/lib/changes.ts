import { addDays, daysBetween, mediumDate, plural, relativeDay, type Day } from './dates';
import { merchantKey, type Book, type Subscription, type Transaction } from './model';
import { money } from './money';
import { perYear, step } from './schedule';

/** Something about a subscription worth a look. */
export type News = {
  key: string;
  kind: 'after-cancel' | 'trial' | 'price' | 'unused';
  sub: Subscription;
  title: string;
  text: string;
  /** The transactions behind it. */
  ids: string[];
};

const UNUSED_DAYS = 91;
const RECENT_DAYS = 185;

export function paymentsOf(book: Book, sub: Subscription): Transaction[] {
  const list: Transaction[] = [];
  for (const tx of book.transactions.values())
    if (tx.subscriptionId === sub.id) list.push(tx);
  return list.sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** Money taken after the person canceled. */
export function paidAfterCancel(book: Book, sub: Subscription): Transaction[] {
  if (sub.status !== 'canceled' || !sub.canceledOn) return [];
  const on = sub.canceledOn;
  const list: Transaction[] = [];
  for (const tx of book.transactions.values())
    if (tx.date > on && tx.amount < 0 && (tx.subscriptionId === sub.id || merchantKey(tx.merchant) === sub.merchantKey)) list.push(tx);
  return list.sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** Not marked as used in 3 months, and old enough to judge. */
export function isUnused(book: Book, sub: Subscription, today: Day): boolean {
  if (sub.status !== 'active') return false;
  // A stamp from a bank file counts from the day it came in: nobody could mark it before.
  const from = book.imports.get(sub.importId ?? '')?.date ?? sub.startDate;
  const since = sub.lastUsed && sub.lastUsed > from ? sub.lastUsed : from;
  return daysBetween(since, today) > UNUSED_DAYS;
}

export function whatChanged(book: Book, today: Day): News[] {
  const news: News[] = [];
  const payments = new Map<string, Transaction[]>();
  for (const tx of book.transactions.values())
    if (tx.subscriptionId) payments.set(tx.subscriptionId, [...(payments.get(tx.subscriptionId) ?? []), tx]);
  const ids = (sub: Subscription) => (payments.get(sub.id) ?? []).map((tx) => tx.id);

  for (const sub of book.subscriptions.values()) {
    const late = paidAfterCancel(book, sub);
    if (late.length)
      news.push({
        key: `after-${sub.id}`, kind: 'after-cancel', sub, title: `${sub.name} still took a payment`,
        text: `You canceled on ${mediumDate(sub.canceledOn!)}, and ${money(Math.abs(late[0]!.amount), sub.currency)} went out on ${mediumDate(late[0]!.date)}.`,
        ids: late.map((tx) => tx.id)
      });
    if (sub.status === 'trial' && sub.trialEnds && sub.trialEnds >= today && daysBetween(today, sub.trialEnds) <= 14)
      news.push({
        key: `trial-${sub.id}`, kind: 'trial', sub, title: `${sub.name} trial ends ${relativeDay(sub.trialEnds, today)}`,
        text: sub.price > 0 ? `After ${mediumDate(sub.trialEnds)} it costs ${money(sub.price, sub.currency)} ${{ weekly: 'a week', monthly: 'a month', quarterly: 'every 3 months', yearly: 'a year' }[sub.interval as 'monthly'] ?? 'each time'}.` : 'Its price after the trial is not set yet.',
        ids: ids(sub)
      });
  }
  for (const change of [...book.priceChanges.values()].sort((a, b) => (a.date < b.date ? 1 : -1))) {
    const sub = book.subscriptions.get(change.subscriptionId);
    if (!sub || sub.status === 'canceled' || change.date < addDays(today, -RECENT_DAYS)) continue;
    const yearly = perYear(change.after - change.before, sub.interval);
    news.push({
      key: `price-${change.id}`, kind: 'price', sub,
      title: `${sub.name} went ${yearly > 0 ? 'up' : 'down'} by ${money(Math.abs(change.after - change.before), sub.currency)}`,
      text: `From ${money(change.before, sub.currency)} to ${money(change.after, sub.currency)} on ${mediumDate(change.date)}. That is ${money(Math.abs(yearly), sub.currency)} ${yearly > 0 ? 'more' : 'less'} a year.`,
      ids: ids(sub)
    });
  }
  for (const sub of book.subscriptions.values())
    if (isUnused(book, sub, today))
      news.push({
        key: `unused-${sub.id}`, kind: 'unused', sub,
        title: sub.lastUsed ? `${sub.name} was last used ${relativeDay(sub.lastUsed, today)}` : `${sub.name} was never marked as used`,
        text: `It costs ${money(perYear(sub.price, sub.interval), sub.currency)} a year, and you have paid ${plural((payments.get(sub.id) ?? []).length, 'time')}.`,
        ids: ids(sub)
      });
  const order = { 'after-cancel': 0, trial: 1, price: 2, unused: 3 };
  return news.sort((a, b) => order[a.kind] - order[b.kind]);
}

/** Dates from the stored one up to `end`, for the back of a stamp. */
export function nextDates(sub: Subscription, count: number): Day[] {
  const out: Day[] = [];
  let date = sub.nextDate;
  for (let i = 0; i < count; i++) { out.push(date); date = step(date, sub.interval, sub.anchor); }
  return out;
}
