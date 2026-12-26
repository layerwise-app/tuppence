import type { Currency } from '~/config/tuppence';
import { addMonthsTo, dayOfMonth, monthOf, type Day } from './dates';
import { median } from './detect';
import type { Book, Transaction } from './model';
import { convert, money } from './money';

export type MonthRow = {
  categoryId: string;
  name: string;
  spent: number;
  usual: number;
  difference: number;
  transactions: string[];
};

export type MonthView = {
  month: string;
  /** The month is still going, so the usual is counted up to the same day. */
  through: number | null;
  rows: MonthRow[];
  spent: number;
  usual: number;
  usualMonths: number;
  income: number;
  left: number;
};

/** The parts of a payment by category. An unsplit payment is 1 part. */
export const partsOf = (tx: Transaction) =>
  tx.splits ?? [{ categoryId: tx.categoryId, amount: tx.amount, note: '' }];

/** Refunds lower the category they came from. Transfers aren't spending. */
export function monthView(book: Book, month: string, today: Day): MonthView {
  const settings = book.settings.get('settings');
  const home: Currency = settings?.homeCurrency ?? 'USD';
  const rates = settings?.rates ?? {};
  const through = month === monthOf(today) ? dayOfMonth(today) : null;
  const back = Array.from({ length: 6 }, (_, i) => addMonthsTo(month, -i - 1));
  const wanted = new Set([month, ...back]);

  let firstDay = '9999-12-31';
  const totals = new Map<string, Map<string, number>>();
  const behind = new Map<string, string[]>();
  let income = 0;
  let left = 0;
  for (const tx of book.transactions.values()) {
    if (tx.date < firstDay) firstDay = tx.date;
    const m = tx.date.slice(0, 7);
    if (!wanted.has(m) || tx.kind === 'transfer') continue;
    if (through !== null && dayOfMonth(tx.date) > through) continue;
    const currency = book.accounts.get(tx.accountId)?.currency ?? home;
    for (const part of partsOf(tx)) {
      const kind = book.categories.get(part.categoryId)?.kind ?? 'spend';
      if (kind === 'transfer') continue;
      const amount = convert(part.amount, currency, home, rates);
      if (amount === null) { if (m === month) left++; continue; }
      if (kind === 'income' || (amount > 0 && tx.kind !== 'refund')) {
        if (m === month) income += amount;
        continue;
      }
      let byMonth = totals.get(part.categoryId);
      if (!byMonth) totals.set(part.categoryId, (byMonth = new Map()));
      byMonth.set(m, (byMonth.get(m) ?? 0) - amount);
      if (m === month) {
        const list = behind.get(part.categoryId);
        if (list) { if (list[list.length - 1] !== tx.id) list.push(tx.id); }
        else behind.set(part.categoryId, [tx.id]);
      }
    }
  }
  // Only whole months count toward the usual, so a half-imported first month
  // doesn't pull it down.
  const full = back.filter((m) => `${m}-01` >= firstDay);
  const rows: MonthRow[] = [];
  for (const [categoryId, byMonth] of totals) {
    const spent = byMonth.get(month) ?? 0;
    const usual = median(full.map((m) => byMonth.get(m) ?? 0));
    if (spent === 0 && usual === 0) continue;
    rows.push({
      categoryId, name: book.categories.get(categoryId)?.name ?? 'No category',
      spent, usual, difference: spent - usual, transactions: behind.get(categoryId) ?? []
    });
  }
  rows.sort((a, b) => b.spent - a.spent || b.usual - a.usual);
  const spent = rows.reduce((n, r) => n + r.spent, 0);
  return {
    month, through, rows, spent, income, left,
    usual: rows.reduce((n, r) => n + r.usual, 0), usualMonths: full.length
  };
}

/** The difference in words: "$84 more than usual". */
export function differenceInWords(row: Pick<MonthRow, 'spent' | 'usual' | 'difference'>, currency: Currency, months: number): string {
  if (months === 0) return 'No earlier month to compare';
  if (row.usual <= 0 && row.spent > 0) return 'Not a usual one';
  if (row.spent === 0) return `Nothing yet, usually ${rough(row.usual, currency)}`;
  const share = Math.abs(row.difference) / Math.max(1, row.usual);
  if (share < 0.06) return 'About the same as usual';
  const amount = rough(Math.abs(row.difference), currency);
  if (row.difference > 0 && row.spent >= row.usual * 2)
    return `${amount} more, ${row.spent >= row.usual * 3 ? 'over 3 times' : 'over double'} the usual`;
  return row.difference > 0 ? `${amount} more than usual` : `${amount} less than usual`;
}

/** Whole units, because a comparison doesn't need cents. */
export function rough(amount: number, currency: Currency): string {
  const text = money(amount, currency);
  const cents = /\.(\d\d)$/.exec(text);
  if (!cents || Math.abs(amount) < 100) return text;
  return money(Math.round(amount / 100) * 100, currency, { whole: true });
}

export function monthsIn(book: Book): string[] {
  const months = new Set<string>();
  for (const tx of book.transactions.values()) months.add(monthOf(tx.date));
  return [...months].sort().reverse();
}
