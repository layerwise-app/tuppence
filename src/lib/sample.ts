import {
  categories, defaultRules, kinds, sample, type SampleSub
} from '~/config/tuppence';
import { addDays, addMonths, dayOfMonth, daysBetween, weekday, type Day } from './dates';
import { priceChanges } from './detect';
import { transactionId, whyFound } from './importer';
import { emptyBook, merchantKey, type Book, type Change, type Subscription, type TableName, type Tables, type Transaction } from './model';
import { cleanName } from './names';
import { nextFromPayments, safeToSpend } from './schedule';

/** The rows every album starts with, empty or not. */
export function starterRows(ownerName = ''): Change[] {
  return [
    { t: 'settings', id: 'settings', row: { id: 'settings', updatedAt: 1, ownerName, homeCurrency: 'USD', keep: 0, rates: {} } },
    ...categories.map((c, position): Change => ({ t: 'categories', id: c.id, row: { id: c.id, updatedAt: 1, name: c.name, kind: c.kind, position } })),
    ...defaultRules.map((r, i): Change => ({
      t: 'rules', id: `prefix-${i}`,
      row: { id: `prefix-${i}`, updatedAt: 1, type: 'prefix', match: r.match, value: r.about, categoryId: null, enabled: true }
    }))
  ];
}

export function bookFrom(changes: Iterable<Change>): Book {
  const book = emptyBook();
  for (const change of changes) {
    const table = book[change.t] as Map<string, Tables[TableName]>;
    if (change.row) table.set(change.id, change.row);
    else table.delete(change.id);
  }
  return book;
}

/** Small, seeded random numbers, so the sample is the same for everyone. */
function randomizer(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Draft = {
  date: Day; amount: number; raw: string; merchant: string; categoryId: string;
  accountId: string; kind?: Transaction['kind']; note?: string; subscriptionId?: string; billId?: string;
};

export const SAMPLE_IDS = { checking: 'sample-checking', card: 'sample-card' } as const;

/** Builds the sample album so that it ends today, whenever that is. */
export function makeSample(today: Day): Book {
  const random = randomizer(sample.seed);
  const between = (low: number, high: number) => Math.round(low + (high - low) * random());
  const start = addMonths(today, -sample.months);
  const account = (on: 'card' | 'checking') => SAMPLE_IDS[on];
  const drafts: Draft[] = [];
  const changes: Change[] = starterRows(sample.person.name);
  const rules = () => [...bookFrom(changes).rules.values()];
  const push = (draft: Draft) => {
    if (draft.date > start && draft.date <= today) drafts.push(draft);
  };

  // A name the cleaner can't reach by itself gets a rule the person can see.
  const nameRule = (raw: string, name: string, categoryId: string) => {
    if (cleanName(raw, rules()).name === name) return;
    const id = `rename-${merchantKey(name).replace(/ /g, '-')}`;
    changes.push({ t: 'rules', id, row: { id, updatedAt: 1, type: 'rename', match: raw.replace(/ (REFUND|TRIAL)$/, ''), value: name, categoryId, enabled: true } });
  };

  // ------------------------------------------------------ Subscriptions
  const subId = (sub: SampleSub) => `sub-${merchantKey(sub.name).replace(/ /g, '-')}`;
  for (const sub of sample.subscriptions) {
    const kind = kinds.find((k) => k.id === sub.kind)!;
    nameRule(sub.raw, sub.name, kind.category);
    const base = {
      raw: sub.raw, merchant: sub.name, categoryId: kind.category,
      accountId: account(sub.on), subscriptionId: subId(sub)
    };
    if (sub.trialEndsIn !== undefined) {
      push({ ...base, date: addDays(today, sub.trialEndsIn - 14), amount: 0 });
      continue;
    }
    const dates: Day[] = [];
    if (sub.interval === 'weekly') {
      for (let day = addDays(start, 1); day <= today; day = addDays(day, 1)) if (weekday(day) === sub.weekday) dates.push(day);
    } else {
      const months = { monthly: 1, quarterly: 3, yearly: 12 }[sub.interval];
      const lastPaid = sub.lastPaidMonthsAgo ?? (sub.interval === 'monthly' ? 0 : 1);
      for (let back = lastPaid; back <= sample.months; back += months) {
        // Banks post some payments a day late.
        const late = random() < 0.18 ? 1 : 0;
        dates.push(addDays(addMonths(today, -back, sub.day), late));
      }
    }
    const changedOn = sub.was ? addMonths(today, -sub.was.monthsAgo, 1) : null;
    for (const date of dates)
      push({ ...base, date, amount: -(sub.was && changedOn && date < changedOn ? sub.was.price : sub.price) });
  }

  // ----------------------------------------------- Bills, pay, savings
  for (const bill of sample.bills) {
    nameRule(bill.raw, bill.name, bill.category);
    for (let back = 0; back <= sample.months; back++)
      push({
        date: addMonths(today, -back, bill.day), raw: bill.raw, merchant: bill.name, categoryId: bill.category,
        accountId: SAMPLE_IDS.checking, amount: -(bill.range ? between(...bill.range) : bill.amount),
        billId: `bill-${merchantKey(bill.name).replace(/ /g, '-')}`
      });
  }
  // The next payday is the first Friday at least 7 days away.
  let payday = addDays(today, 7);
  while (weekday(payday) !== 5) payday = addDays(payday, 1);
  nameRule(sample.pay.raw, sample.pay.name, 'pay');
  for (let day = addDays(payday, -14); day > start; day = addDays(day, -14)) {
    push({ date: day, raw: sample.pay.raw, merchant: sample.pay.name, categoryId: 'pay', accountId: SAMPLE_IDS.checking, amount: sample.pay.amount });
    push({ date: addDays(day, 1), raw: sample.savings.raw, merchant: sample.savings.name, categoryId: 'transfer', accountId: SAMPLE_IDS.checking, amount: -sample.savings.amount, kind: 'transfer' });
  }
  nameRule(sample.savings.raw, sample.savings.name, 'transfer');

  // ------------------------------------------------------ Everyday life
  // The latest June that is fully in the past holds the trip.
  const thisYear = +today.slice(0, 4);
  const juneYear = today >= `${thisYear}-07-01` ? thisYear : thisYear - 1;
  const away = [`${juneYear}-06-13`, `${juneYear}-06-17`] as const;
  const days = daysBetween(start, today);
  for (const shop of sample.shops) {
    nameRule(shop.raw, shop.name, shop.category);
    const visits = Math.round((shop.perMonth * days) / 30.4);
    for (let i = 0; i < visits; i++) {
      let date = shop.weekday === undefined
        ? addDays(start, 1 + Math.floor(random() * days))
        : addDays(start, 1 + i * 7);
      if (shop.weekday !== undefined) while (weekday(date) !== shop.weekday) date = addDays(date, 1);
      if (date >= away[0] && date <= away[1]) continue;
      const amount = shop.prices ? shop.prices[Math.floor(random() * shop.prices.length)]! : between(...shop.range!);
      push({ date, raw: shop.raw, merchant: shop.name, categoryId: shop.category, accountId: account(shop.on), amount: -amount });
    }
  }
  for (const event of sample.events) {
    nameRule(event.raw, event.name, event.category);
    push({
      date: event.june ? `${juneYear}-06-${String(event.june).padStart(2, '0')}` : addDays(today, -event.daysAgo!),
      raw: event.raw, merchant: event.name, categoryId: event.category, accountId: account(event.on),
      amount: event.amount, kind: event.refund ? 'refund' : 'normal', note: event.note
    });
  }

  // --------------------------------------------- The card is paid in full
  const byDate = (a: Draft, b: Draft) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const onCard = drafts.filter((d) => d.accountId === SAMPLE_IDS.card).sort(byDate);
  let paidSoFar = 0;
  for (let back = sample.months; back >= 0; back--) {
    const date = addMonths(today, -back, sample.card.payDay);
    if (date <= start || date > today) continue;
    const statement = addDays(date, -7);
    const owed = -(sample.card.opening + paidSoFar + onCard.reduce((n, d) => (d.date <= statement ? n + d.amount : n), 0));
    if (owed <= 0) continue;
    paidSoFar += owed;
    push({ date, raw: 'LAUREL BANK CARD PAYMENT', merchant: 'Laurel Bank Card Payment', categoryId: 'transfer', accountId: SAMPLE_IDS.checking, amount: -owed, kind: 'transfer' });
    push({ date, raw: 'PAYMENT THANK YOU', merchant: 'Payment Thank You', categoryId: 'transfer', accountId: SAMPLE_IDS.card, amount: owed, kind: 'transfer' });
  }
  drafts.sort(byDate);

  // -------------------------------------------------------- Transactions
  const seen = new Map<string, number>();
  const transactions = drafts.map((d): Transaction => {
    const key = `${d.accountId}|${d.date}|${d.amount}|${d.raw}`;
    const nth = seen.get(key) ?? 0;
    seen.set(key, nth + 1);
    return {
      id: transactionId(d.accountId, d, nth), updatedAt: 1, accountId: d.accountId, date: d.date, amount: d.amount,
      merchant: d.merchant, raw: d.raw, categoryId: d.categoryId, note: d.note ?? '', kind: d.kind ?? 'normal',
      subscriptionId: d.subscriptionId ?? null, billId: d.billId ?? null, importId: null, splits: null
    };
  });
  for (const row of transactions) changes.push({ t: 'transactions', id: row.id, row });

  // ------------------------------------------------- Accounts and dates
  const checkingSum = transactions.reduce((n, tx) => (tx.accountId === SAMPLE_IDS.checking ? n + tx.amount : n), 0);
  changes.push(
    { t: 'settings', id: 'settings', row: { id: 'settings', updatedAt: 1, ownerName: sample.person.name, homeCurrency: sample.currency, keep: sample.keep, rates: {} } },
    { t: 'accounts', id: SAMPLE_IDS.checking, row: { id: SAMPLE_IDS.checking, updatedAt: 1, name: sample.checking.name, type: 'checking', currency: sample.currency, opening: -checkingSum, counted: true } },
    { t: 'accounts', id: SAMPLE_IDS.card, row: { id: SAMPLE_IDS.card, updatedAt: 1, name: sample.card.name, type: 'card', currency: sample.currency, opening: sample.card.opening, counted: true } },
    { t: 'incomes', id: 'income-pay', row: { id: 'income-pay', updatedAt: 1, name: sample.pay.name, merchantKey: merchantKey(sample.pay.name), amount: sample.pay.amount, currency: sample.currency, interval: 'biweekly', anchor: dayOfMonth(payday), nextDate: payday, accountId: SAMPLE_IDS.checking } }
  );
  for (const bill of sample.bills) {
    const id = `bill-${merchantKey(bill.name).replace(/ /g, '-')}`;
    const paid = transactions.filter((tx) => tx.billId === id);
    changes.push({
      t: 'bills', id,
      row: {
        id, updatedAt: 1, name: bill.name, merchantKey: merchantKey(bill.name), amount: bill.amount, currency: sample.currency,
        interval: 'monthly', anchor: bill.day, nextDate: nextFromPayments({ nextDate: addMonths(today, 1, bill.day), interval: 'monthly', anchor: bill.day }, paid),
        categoryId: bill.category, accountId: SAMPLE_IDS.checking, type: 'bill', note: '', importId: null
      }
    });
  }
  for (const sub of sample.subscriptions) {
    const id = subId(sub);
    const kind = kinds.find((k) => k.id === sub.kind)!;
    const paid = transactions.filter((tx) => tx.subscriptionId === id);
    const trialEnds = sub.trialEndsIn === undefined ? null : addDays(today, sub.trialEndsIn);
    const anchor = trialEnds ? dayOfMonth(trialEnds) : sub.day;
    const history = trialEnds ? [] : priceChanges(paid);
    const amounts = paid.map((tx) => Math.abs(tx.amount));
    const row: Subscription = {
      id, updatedAt: 1, name: sub.name, merchantKey: merchantKey(sub.name), kind: kind.id, picture: kind.picture,
      price: sub.price, currency: sample.currency, interval: sub.interval, anchor,
      nextDate: trialEnds ?? nextFromPayments({ nextDate: today, interval: sub.interval, anchor }, paid),
      startDate: paid[0]?.date ?? today, trialEnds, categoryId: kind.category, note: sub.note ?? '',
      cancelUrl: sub.cancelUrl ?? '', status: trialEnds ? 'trial' : 'active', canceledOn: null,
      lastUsed: sub.usedDaysAgo === undefined ? null : addDays(today, -sub.usedDaysAgo),
      accountId: account(sub.on), importId: null,
      why: whyFound({
        key: '', name: sub.name, type: 'subscription', sure: true, interval: sub.interval, price: sub.price, steady: true,
        anchor, lastDate: today, firstDate: today, changes: history, payments: paid.map((tx) => tx.id), categoryId: kind.category,
        accountId: '', trial: trialEnds !== null, gap: 0, low: Math.min(...amounts), high: Math.max(...amounts)
      }, sample.currency)
    };
    changes.push({ t: 'subscriptions', id, row });
    history.forEach((change, i) =>
      changes.push({ t: 'priceChanges', id: `price-${id}-${i}`, row: { id: `price-${id}-${i}`, updatedAt: 1, subscriptionId: id, ...change } })
    );
  }
  const book = bookFrom(changes);
  const checking = book.accounts.get(SAMPLE_IDS.checking)!;
  checking.opening += sample.checking.safeToday - safeToSpend(book, today).safe;
  return book;
}

