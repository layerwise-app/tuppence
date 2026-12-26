import type { Currency } from '~/config/tuppence';
import type { ReadRow } from './csv';
import { addDays, addMonths, daysBetween, type Day } from './dates';
import { findIncome, findRepeating, guessKind, type Found, type FoundIncome } from './detect';
import {
  merchantKey, newId, type Bill, type Book, type Change, type Import, type Income,
  type PriceChange, type Rule, type Subscription, type Transaction
} from './model';
import { money } from './money';
import { cleanName, guessCategory } from './names';
import { nextFromPayments, step } from './schedule';

/** 53-bit hash, twice with different seeds. */
function hash(text: string, seed: number): string {
  let a = 0xdeadbeef ^ seed;
  let b = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/**
 * The ID of an imported row comes from what the bank said plus its place among
 * equal rows of that day. The same row always gets the same ID, so a second
 * import skips it, and 2 equal coffees on 1 day stay 2.
 */
export function transactionId(accountId: string, row: Pick<ReadRow, 'date' | 'amount' | 'raw'>, nth: number): string {
  const text = `${accountId}|${row.date}|${row.amount}|${row.raw.toUpperCase().replace(/\s+/g, ' ').trim()}|${nth}`;
  return `t${hash(text, 7)}${hash(text, 101)}`;
}

export function withIds<T extends Pick<ReadRow, 'date' | 'amount' | 'raw'>>(accountId: string, rows: T[]): (T & { id: string })[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const key = `${row.date}|${row.amount}|${row.raw.toUpperCase().replace(/\s+/g, ' ').trim()}`;
    const nth = seen.get(key) ?? 0;
    seen.set(key, nth + 1);
    return { ...row, id: transactionId(accountId, row, nth) };
  });
}

export type Plan = {
  added: Transaction[];
  skipped: number;
  /** New repeating payments that are clear. */
  found: Found[];
  /** Ones that wait for a yes or a no. */
  asks: Found[];
  income: FoundIncome | null;
};

export type PlanInput = {
  rows: ReadRow[];
  accountId: string;
  importId: string;
  today: Day;
  existing: Transaction[];
  subscriptions: Pick<Subscription, 'id' | 'merchantKey' | 'price'>[];
  bills: Pick<Bill, 'id' | 'merchantKey' | 'type'>[];
  incomes: Pick<Income, 'merchantKey'>[];
  rules: Rule[];
};

/** Works out what a file would change, without changing anything. */
export function planImport(input: PlanInput): Plan {
  const have = new Set(input.existing.map((tx) => tx.id));
  const subs = new Map(input.subscriptions.map((s) => [s.merchantKey, s]));
  const bills = new Map(input.bills.filter((b) => b.type === 'bill').map((b) => [b.merchantKey, b]));
  // The category a person chose for a merchant before beats a guess.
  const chosen = new Map<string, string>();
  for (const tx of input.existing) chosen.set(merchantKey(tx.merchant), tx.categoryId);

  const names = new Map<string, { name: string; categoryId: string | null }>();
  const added: Transaction[] = [];
  let skipped = 0;
  for (const row of withIds(input.accountId, input.rows)) {
    if (have.has(row.id)) {
      skipped++;
      continue;
    }
    let clean = names.get(row.raw);
    if (!clean) names.set(row.raw, (clean = cleanName(row.raw, input.rules)));
    const key = merchantKey(clean.name);
    const categoryId = clean.categoryId ?? chosen.get(key) ?? guessCategory(`${row.raw} ${clean.name}`, row.amount);
    const kind = categoryId === 'transfer' ? 'transfer'
      : row.amount > 0 && categoryId !== 'pay' && (/refund|return|reversal/i.test(row.raw) || chosen.has(key)) ? 'refund' : 'normal';
    const sub = subs.get(key);
    const out = row.amount <= 0 && kind === 'normal';
    added.push({
      id: row.id, updatedAt: 0, accountId: input.accountId, date: row.date, amount: row.amount,
      merchant: clean.name, raw: row.raw, categoryId, note: '', kind,
      subscriptionId: out && sub && fits(row.amount, sub.price) ? sub.id : null,
      billId: out ? (bills.get(key)?.id ?? null) : null,
      importId: input.importId, splits: null
    });
  }

  const all = [...input.existing, ...added];
  const latest = added.reduce((max, tx) => (tx.date > max ? tx.date : max), '0000-00-00');
  // An old file should still show what repeated while it was fresh.
  const asOf = added.length && latest < input.today ? latest : input.today;
  const ignored = new Set(input.rules.filter((r) => r.type === 'ignore' && r.enabled).map((r) => r.match));
  const repeating = added.length
    ? findRepeating(all, asOf, ignored).filter((f) => !subs.has(f.key) && !bills.has(f.key))
    : [];
  const income = added.length && input.incomes.length === 0 ? findIncome(all, asOf) : null;
  return {
    added, skipped, income,
    found: repeating.filter((f) => f.sure),
    asks: repeating.filter((f) => !f.sure)
  };
}

const fits = (amount: number, price: number) =>
  price === 0 || amount === 0 || Math.abs(Math.abs(amount) - price) <= price * 0.45;

const GAP_WORDS = { weekly: 'a week', monthly: 'a month', quarterly: '3 months', yearly: 'a year', biweekly: '2 weeks', semimonthly: 'half a month' };

/** "14 payments about a month apart, always $11.99." */
export function whyFound(found: Found, currency: Currency): string {
  if (found.trial) return 'A $0 trial charge with the word "trial" in it.'.replace('$0', money(0, currency, { whole: true }));
  const count = found.payments.length;
  const price = found.changes.length
    ? `the price moved from ${money(found.changes[0]!.before, currency)} to ${money(found.price, currency)}`
    : found.steady ? `always ${money(found.price, currency)}`
      : `between ${money(found.low, currency)} and ${money(found.high, currency)}`;
  return `${count} payments about ${GAP_WORDS[found.interval]} apart, ${price}.`;
}

/** Turns a found payment into a stamp or a bill, with its history linked. */
export function rowsForFound(
  found: Found, currency: Currency, importId: string | null, today: Day, transactions: Map<string, Transaction>
): Change[] {
  const id = newId();
  const last = { date: found.lastDate };
  const base = { interval: found.interval, anchor: found.anchor, nextDate: found.lastDate };
  const nextDate = found.trial ? addDays(found.lastDate, 14) : nextFromPayments(base, [last]);
  const changes: Change[] = [];
  if (found.type === 'bill') {
    const bill: Bill = {
      id, updatedAt: 0, name: found.name, merchantKey: found.key, amount: found.price, currency,
      interval: found.interval, anchor: found.anchor, nextDate, categoryId: found.categoryId,
      accountId: found.accountId, type: 'bill', note: '', importId
    };
    changes.push({ t: 'bills', id, row: bill });
  } else {
    const kind = guessKind(found.name, found.categoryId);
    const categoryId = found.categoryId === 'other' ? kind.category : found.categoryId;
    const sub: Subscription = {
      id, updatedAt: 0, name: found.name, merchantKey: found.key, kind: kind.id, picture: kind.picture,
      price: found.price, currency, interval: found.interval, anchor: found.anchor, nextDate,
      startDate: found.firstDate, trialEnds: found.trial ? nextDate : null, categoryId, note: '',
      cancelUrl: '', status: found.trial ? 'trial' : 'active', canceledOn: null,
      lastUsed: null, accountId: found.accountId, why: whyFound(found, currency), importId
    };
    changes.push({ t: 'subscriptions', id, row: sub });
    for (const change of found.changes) {
      const row: PriceChange = { id: newId(), updatedAt: 0, subscriptionId: id, ...change };
      changes.push({ t: 'priceChanges', id: row.id, row });
    }
  }
  for (const txId of found.payments) {
    const tx = transactions.get(txId);
    if (tx)
      changes.push({
        t: 'transactions', id: txId,
        row: { ...tx, [found.type === 'bill' ? 'billId' : 'subscriptionId']: id }
      });
  }
  void today;
  return changes;
}

export const ignoreRule = (key: string): Change<'rules'> => {
  const id = `ignore-${hash(key, 3)}`;
  return { t: 'rules', id, row: { id, updatedAt: 0, type: 'ignore', match: key, value: '', categoryId: null, enabled: true } };
};

/**
 * Everything saving an import changes: the rows, new stamps, moved prices and
 * dates on the ones already in the album, and the import itself.
 */
export function changesForPlan(
  book: Book, plan: Plan, record: Import, yes: ReadonlySet<string>, no: ReadonlySet<string>, today: Day
): Change[] {
  const account = book.accounts.get(record.accountId);
  const currency = account?.currency ?? 'USD';
  const transactions = new Map(book.transactions);
  const touched = new Map<string, Transaction>();
  for (const tx of plan.added) {
    transactions.set(tx.id, tx);
    touched.set(tx.id, tx);
  }
  const changes: Change[] = [{ t: 'imports', id: record.id, row: record }];
  for (const found of [...plan.found, ...plan.asks]) {
    if (no.has(found.key)) changes.push(ignoreRule(found.key));
    else if (found.sure || yes.has(found.key))
      for (const change of rowsForFound(found, currency, record.id, today, transactions)) {
        if (change.t === 'transactions' && change.row) {
          touched.set(change.id, change.row);
          transactions.set(change.id, change.row);
        } else changes.push(change);
      }
  }
  if (plan.income) {
    const { key, lastDate, ...rest } = plan.income;
    const id = newId();
    changes.push({ t: 'incomes', id, row: { id, updatedAt: 0, ...rest, merchantKey: key, currency, nextDate: step(lastDate, rest.interval, rest.anchor) } });
  }
  changes.push(...catchUp({ ...book, transactions }, plan.added));
  for (const [id, row] of touched) changes.push({ t: 'transactions', id, row });
  return changes;
}

/** Moves next dates and prices forward when new payments arrive. */
export function catchUp(book: Book, added: Transaction[]): Change[] {
  const changes: Change[] = [];
  const bySub = new Map<string, Transaction[]>();
  const byBill = new Map<string, Transaction[]>();
  for (const tx of added) {
    if (tx.subscriptionId) bySub.set(tx.subscriptionId, [...(bySub.get(tx.subscriptionId) ?? []), tx]);
    if (tx.billId) byBill.set(tx.billId, [...(byBill.get(tx.billId) ?? []), tx]);
  }
  for (const [id, list] of bySub) {
    const sub = book.subscriptions.get(id);
    if (!sub || sub.status === 'canceled') continue;
    list.sort((a, b) => (a.date < b.date ? -1 : 1));
    const last = list[list.length - 1]!;
    const next = nextFromPayments(sub, list);
    const paid = Math.abs(last.amount);
    const row = { ...sub };
    if (next > sub.nextDate) row.nextDate = next;
    if (paid > 0 && last.date >= addDays(sub.nextDate, -10)) {
      if (paid !== sub.price && sub.price > 0) {
        const change: PriceChange = { id: newId(), updatedAt: 0, subscriptionId: id, date: list.find((tx) => Math.abs(tx.amount) === paid)!.date, before: sub.price, after: paid };
        changes.push({ t: 'priceChanges', id: change.id, row: change });
      }
      row.price = paid;
      if (sub.status === 'trial') { row.status = 'active'; row.trialEnds = null; }
    }
    if (row.nextDate !== sub.nextDate || row.price !== sub.price || row.status !== sub.status)
      changes.push({ t: 'subscriptions', id, row });
  }
  for (const [id, list] of byBill) {
    const bill = book.bills.get(id);
    if (!bill) continue;
    const next = nextFromPayments(bill, list);
    if (next > bill.nextDate) changes.push({ t: 'bills', id, row: { ...bill, nextDate: next } });
  }
  for (const income of book.incomes.values()) {
    const paid = added.filter((tx) => tx.amount > 0 && merchantKey(tx.merchant) === income.merchantKey);
    if (!paid.length) continue;
    const next = nextFromPayments(income, paid);
    if (next > income.nextDate) changes.push({ t: 'incomes', id: income.id, row: { ...income, nextDate: next } });
  }
  return changes;
}

/**
 * Takes back 1 import at any later time: its rows, the stamps and bills it
 * made, and the dates and prices it moved.
 */
export function changesToUndoImport(book: Book, importId: string): Change[] {
  const changes: Change[] = [{ t: 'imports', id: importId, row: null }];
  const gone = new Set<string>();
  for (const sub of book.subscriptions.values())
    if (sub.importId === importId) { gone.add(sub.id); changes.push({ t: 'subscriptions', id: sub.id, row: null }); }
  for (const bill of book.bills.values())
    if (bill.importId === importId) { gone.add(bill.id); changes.push({ t: 'bills', id: bill.id, row: null }); }

  const left = new Map<string, Transaction[]>();
  const lost = new Map<string, Transaction[]>();
  for (const tx of book.transactions.values()) {
    const owner = tx.subscriptionId ?? tx.billId;
    if (tx.importId === importId) {
      changes.push({ t: 'transactions', id: tx.id, row: null });
      if (owner && !gone.has(owner)) lost.set(owner, [...(lost.get(owner) ?? []), tx]);
      continue;
    }
    if (owner && gone.has(owner))
      changes.push({
        t: 'transactions', id: tx.id,
        row: { ...tx, subscriptionId: gone.has(tx.subscriptionId ?? '') ? null : tx.subscriptionId, billId: gone.has(tx.billId ?? '') ? null : tx.billId }
      });
    else if (owner) left.set(owner, [...(left.get(owner) ?? []), tx]);
  }
  for (const change of book.priceChanges.values()) {
    const wasLost = lost.get(change.subscriptionId)?.some((tx) => tx.date === change.date);
    if (gone.has(change.subscriptionId) || wasLost)
      changes.push({ t: 'priceChanges', id: change.id, row: null });
  }
  for (const [owner, list] of lost) {
    const before = left.get(owner) ?? [];
    if (!before.length) continue;
    const latest = before.reduce((a, b) => (b.date > a.date ? b : a));
    // Payments left in the middle of the import don't move anything back.
    if (!list.some((tx) => tx.date > latest.date)) continue;
    const sub = book.subscriptions.get(owner);
    if (sub && sub.status !== 'canceled')
      changes.push({ t: 'subscriptions', id: owner, row: { ...sub, nextDate: nextFromPayments(sub, before), price: Math.abs(latest.amount) || sub.price } });
    const bill = book.bills.get(owner);
    if (bill) changes.push({ t: 'bills', id: owner, row: { ...bill, nextDate: nextFromPayments(bill, before) } });
  }
  for (const income of book.incomes.values()) {
    const list = [...book.transactions.values()].filter((tx) => tx.importId !== importId && tx.amount > 0 && merchantKey(tx.merchant) === income.merchantKey);
    const had = [...book.transactions.values()].some((tx) => tx.importId === importId && tx.amount > 0 && merchantKey(tx.merchant) === income.merchantKey);
    if (!had) continue;
    changes.push({ t: 'incomes', id: income.id, row: list.length ? { ...income, nextDate: nextFromPayments(income, list) } : null });
  }
  return changes;
}

/**
 * The account a file most likely belongs to: the one its layout was used for
 * last, or else the first by ID. A new album holds its accounts in the order
 * they were made, and a saved one gives them back by ID, so going by the order
 * of the map would pick a different account after a reload.
 */
export function accountForFile(book: Book, signature?: string): string | null {
  let past: Import | undefined;
  if (signature !== undefined)
    for (const i of book.imports.values())
      if (i.signature === signature && book.accounts.has(i.accountId) && i.updatedAt > (past?.updatedAt ?? -1)) past = i;
  if (past) return past.accountId;
  return [...book.accounts.keys()].reduce<string | null>((first, id) => (first === null || id < first ? id : first), null);
}

/** A practice file in the style of a bank the sample doesn't use. */
export function practiceFile(today: Day): string {
  const rows: [Day, string, string][] = [];
  const add = (day: Day, text: string, amount: string) => {
    if (day <= today && daysBetween(day, today) < 100) rows.push([day, text, amount]);
  };
  for (let i = 0; i < 4; i++) {
    add(addMonths(today, -i, 11), 'SP * MOSSBANK TEA CLUB', '-18.00');
    add(addMonths(today, -i, 24), 'MARROWSTONE WEATHER RADIO', i === 0 ? '-6.99' : '-5.99');
    add(addMonths(today, -i, 7), 'GULLY WATER DEPT', `-${(31.2 + i * 2.35).toFixed(2)}`);
  }
  for (let i = 0; i < 2; i++) add(addDays(today, -6 - i * 30), 'SQ *THIMBLE MENDING CIRCLE', '-25.00');
  for (let i = 0; i < 2; i++) add(addDays(today, -13 - i * 31), 'OTTER POINT KAYAK 0088', '-34.00');
  for (let i = 0; i < 14; i++) {
    const day = addDays(today, -3 - i * 6);
    add(day, 'SQ *BLUE HERON 0921', '-4.75');
    if (i % 4 === 0) add(day, 'SQ *BLUE HERON 0921', '-4.75');
    add(addDays(day, -1), 'BASIL & ASH DELI', `-${(9.4 + ((i * 37) % 90) / 10).toFixed(2)}`);
    add(addDays(day, -2), 'NORTH FORK FOODS #18', `-${(22.1 + ((i * 53) % 410) / 10).toFixed(2)}`);
  }
  add(addDays(today, -20), 'BASIL & ASH DELI REFUND', '11.20');
  add(addDays(today, -9), 'MOBILE DEPOSIT', '120.00');
  rows.sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const slash = (day: Day) => `${day.slice(5, 7)}/${day.slice(8, 10)}/${day.slice(0, 4)}`;
  return ['Posting Date,Description,Amount', ...rows.map(([day, text, amount]) => `${slash(day)},"${text}",${amount}`)].join('\n');
}
