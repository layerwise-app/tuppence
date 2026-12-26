import { categories, kinds, type CategoryId } from '~/config/tuppence';
import { dayOfMonth, daysBetween, type Day } from './dates';
import { merchantKey, type Interval, type Transaction } from './model';

export type Payment = Pick<
  Transaction,
  'id' | 'date' | 'amount' | 'merchant' | 'raw' | 'categoryId' | 'kind' | 'accountId'
>;

export type Found = {
  key: string;
  name: string;
  /** `bill` is a household bill: rent, power, insurance. */
  type: 'subscription' | 'bill';
  /** `maybe` waits for a yes or a no. */
  sure: boolean;
  interval: Exclude<Interval, 'once'>;
  /** The latest price, or the usual amount when it moves. */
  price: number;
  steady: boolean;
  anchor: number;
  lastDate: Day;
  firstDate: Day;
  changes: { date: Day; before: number; after: number }[];
  payments: string[];
  categoryId: string;
  accountId: string;
  trial: boolean;
  /** Facts for "why it was found". The page turns them into words. */
  gap: number;
  low: number;
  high: number;
};

const RHYTHMS = [
  { interval: 'weekly', days: 7, drift: 2, sure: 4, maybe: 3 },
  { interval: 'monthly', days: 30.4, drift: 5, sure: 3, maybe: 2 },
  { interval: 'quarterly', days: 91.3, drift: 8, sure: 3, maybe: 2 },
  { interval: 'yearly', days: 365.25, drift: 14, sure: 2, maybe: 2 }
] as const;

const billCategories = new Set<string>(categories.filter((c) => c.kind === 'bill').map((c) => c.id));

export const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
};

function groupByMerchant(payments: Iterable<Payment>, keep: (tx: Payment) => boolean) {
  const groups = new Map<string, Payment[]>();
  for (const tx of payments) {
    if (tx.kind !== 'normal' || !keep(tx)) continue;
    const key = merchantKey(tx.merchant);
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(tx);
    else groups.set(key, [tx]);
  }
  for (const group of groups.values())
    group.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return groups;
}

/** The day of the month to aim for. A 31st shows up as 28, 30, and 31. */
export function anchorOf(dates: Day[]): number {
  const days = dates.map(dayOfMonth);
  const top = Math.max(...days);
  if (top >= 29 && days.every((d) => d >= 27 || d <= 3)) return top;
  const counts = new Map<number, number>();
  for (const d of days) counts.set(d, (counts.get(d) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0];
}

/** Places where the price moved and stayed. A single odd payment is skipped. */
export function priceChanges(list: { date: Day; amount: number }[]) {
  const changes: Found['changes'] = [];
  let price = Math.abs(list[0]?.amount ?? 0);
  for (let i = 1; i < list.length; i++) {
    const now = Math.abs(list[i]!.amount);
    if (now === price) continue;
    const next = list[i + 1];
    if (next && Math.abs(next.amount) === price) continue;
    changes.push({ date: list[i]!.date, before: price, after: now });
    price = now;
  }
  return changes;
}

function examine(key: string, list: Payment[], asOf: Day, whole: boolean): Found | null {
  const count = list.length;
  if (count < 2) return null;
  const gaps = list.slice(1).map((tx, i) => daysBetween(list[i]!.date, tx.date));
  const gap = median(gaps);
  const rhythm = RHYTHMS.find((r) => Math.abs(gap - r.days) <= r.drift);
  if (!rhythm || count < rhythm.maybe) return null;

  let good = 0;
  let skipped = 0;
  for (const g of gaps) {
    if (Math.abs(g - rhythm.days) <= rhythm.drift) good++;
    else if (Math.abs(g - rhythm.days * 2) <= rhythm.drift + 1) skipped++;
  }
  const regular = (good + skipped * 0.5) / gaps.length;
  if (regular < 0.8) return null;

  const last = list[count - 1]!;
  // It stopped long ago, so there is nothing to expect.
  if (daysBetween(last.date, asOf) > rhythm.days * 1.5 + rhythm.drift + 3) return null;

  const amounts = list.map((tx) => Math.abs(tx.amount));
  const low = Math.min(...amounts);
  const high = Math.max(...amounts);
  const changes = priceChanges(list);
  const jumps = changes.every((c) => Math.abs(c.after - c.before) <= c.before * 0.45);
  const steady = jumps && changes.length <= Math.max(1, Math.floor(count / 6));

  // What the bank text says wins over a category the person moved it to.
  const bill = billCategories.has(last.categoryId);
  if (!steady && !bill) return null;
  if (bill && !steady && (rhythm.interval === 'weekly' || high > low * 6)) return null;

  const anchor = anchorOf(list.map((tx) => tx.date));
  return {
    key, name: last.merchant, type: bill ? 'bill' : 'subscription',
    sure: whole && count >= rhythm.sure && regular >= 0.85,
    interval: rhythm.interval, steady, anchor,
    price: steady ? Math.abs(last.amount) : median(amounts.slice(-6)),
    firstDate: list[0]!.date, lastDate: last.date,
    changes: steady ? changes : [],
    payments: list.map((tx) => tx.id),
    categoryId: last.categoryId, accountId: last.accountId, trial: false, gap, low, high
  };
}

/**
 * Finds payments that repeat every week, month, quarter, or year.
 * `ignored` holds the merchants the person said no to.
 */
export function findRepeating(
  payments: Iterable<Payment>,
  asOf: Day,
  ignored: ReadonlySet<string> = new Set()
): Found[] {
  const found: Found[] = [];
  for (const [key, list] of groupByMerchant(payments, (tx) => tx.amount <= 0)) {
    if (ignored.has(key)) continue;
    const paid = list.filter((tx) => tx.amount < 0);
    const trial = list.find((tx) => tx.amount === 0 && /\btrial\b/i.test(tx.raw));
    if (trial && paid.length < 2) {
      if (daysBetween(trial.date, asOf) > 60) continue;
      const price = Math.abs(paid[0]?.amount ?? 0);
      found.push({
        key, name: trial.merchant, type: 'subscription', sure: true, interval: 'monthly',
        price, steady: true, anchor: dayOfMonth(trial.date), firstDate: trial.date,
        lastDate: paid[0]?.date ?? trial.date, changes: [], payments: list.map((tx) => tx.id),
        categoryId: trial.categoryId, accountId: trial.accountId, trial: paid.length === 0,
        gap: 0, low: price, high: price
      });
      continue;
    }
    const all = examine(key, paid, asOf, true);
    if (all) {
      found.push(all);
      continue;
    }
    // A shop can sell both a membership and other things. Look at each price
    // that comes back often, but only ever ask about it.
    const byPrice = new Map<number, Payment[]>();
    for (const tx of paid) {
      const same = byPrice.get(tx.amount);
      if (same) same.push(tx);
      else byPrice.set(tx.amount, [tx]);
    }
    if (byPrice.size < 2) continue;
    for (const same of byPrice.values()) {
      if (same.length < 5) continue;
      const part = examine(key, same, asOf, false);
      if (part && part.type === 'subscription') {
        found.push(part);
        break;
      }
    }
  }
  return found.sort((a, b) => (a.name < b.name ? -1 : 1));
}

export type FoundIncome = {
  key: string; name: string; amount: number; accountId: string; lastDate: Day; anchor: number;
  interval: 'weekly' | 'biweekly' | 'semimonthly' | 'monthly';
};

/** Finds the paycheck: the largest money in that keeps a rhythm. */
export function findIncome(payments: Iterable<Payment>, asOf: Day): FoundIncome | null {
  let best: FoundIncome | null = null;
  let bestTotal = 0;
  for (const [key, list] of groupByMerchant(payments, (tx) => tx.amount > 0)) {
    if (list.length < 2) continue;
    const last = list[list.length - 1]!;
    if (daysBetween(last.date, asOf) > 45) continue;
    const gaps = list.slice(1).map((tx, i) => daysBetween(list[i]!.date, tx.date));
    const near = (days: number, drift: number) =>
      gaps.filter((g) => Math.abs(g - days) <= drift).length / gaps.length >= 0.8;
    const interval = near(14, 1) ? 'biweekly' : near(7, 1) ? 'weekly'
      : near(15.2, 3) ? 'semimonthly' : near(30.4, 4) ? 'monthly' : null;
    const total = list.reduce((n, tx) => n + tx.amount, 0);
    if (!interval || total <= bestTotal) continue;
    bestTotal = total;
    best = {
      key, name: last.merchant, interval, accountId: last.accountId, lastDate: last.date,
      amount: median(list.slice(-3).map((tx) => tx.amount)),
      anchor: anchorOf(list.map((tx) => tx.date))
    };
  }
  return best;
}

const kindPatterns = kinds.map((k) => [k, new RegExp(`(${k.words})`, 'i')] as const);

/** The closest of the 40 kinds, or a plain envelope. */
export function guessKind(name: string, categoryId?: string) {
  const byName = kindPatterns.find(([, words]) => words.test(`${name} `))?.[0];
  return (
    byName ??
    kinds.find((k) => k.category === (categoryId as CategoryId)) ??
    kinds.find((k) => k.id === 'email')!
  );
}
