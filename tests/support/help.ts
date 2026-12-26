import { bookFrom, starterRows } from '~/lib/sample';
import type { Account, Bill, Book, Income, Subscription, Transaction } from '~/lib/model';

export const account = (patch: Partial<Account> = {}): Account => ({
  id: 'a1', updatedAt: 1, name: 'Checking', type: 'checking', currency: 'USD', opening: 0, counted: true, ...patch
});
export const transaction = (patch: Partial<Transaction> = {}): Transaction => ({
  id: 't1', updatedAt: 1, accountId: 'a1', date: '2026-05-14', amount: -500, merchant: 'Blue Heron', raw: 'SQ *BLUE HERON 0921',
  categoryId: 'coffee', note: '', kind: 'normal', subscriptionId: null, billId: null, importId: null, splits: null, ...patch
});
export const subscription = (patch: Partial<Subscription> = {}): Subscription => ({
  id: 's1', updatedAt: 1, name: 'Hushwood Music', merchantKey: 'hushwood music', kind: 'music', picture: 'gramophone',
  price: 1199, currency: 'USD', interval: 'monthly', anchor: 2, nextDate: '2026-06-02', startDate: '2025-05-02', trialEnds: null,
  categoryId: 'screen', note: '', cancelUrl: '', status: 'active', canceledOn: null, lastUsed: null, accountId: 'a1', why: '', importId: null, ...patch
});
export const bill = (patch: Partial<Bill> = {}): Bill => ({
  id: 'b1', updatedAt: 1, name: 'Rent', merchantKey: 'rent', amount: 100_000, currency: 'USD', interval: 'monthly', anchor: 1,
  nextDate: '2026-06-01', categoryId: 'home', accountId: 'a1', type: 'bill', note: '', importId: null, ...patch
});
export const income = (patch: Partial<Income> = {}): Income => ({
  id: 'i1', updatedAt: 1, name: 'Clinic', merchantKey: 'clinic', amount: 200_000, currency: 'USD', interval: 'biweekly', anchor: 5,
  nextDate: '2026-06-05', accountId: 'a1', ...patch
});

type Parts = { accounts?: Account[]; transactions?: Transaction[]; subscriptions?: Subscription[]; bills?: Bill[]; incomes?: Income[]; keep?: number; rates?: Record<string, string> };
export function book(parts: Parts = {}): Book {
  const made = bookFrom(starterRows('Test'));
  for (const table of ['accounts', 'transactions', 'subscriptions', 'bills', 'incomes'] as const)
    for (const row of parts[table] ?? []) (made[table] as Map<string, typeof row>).set(row.id, row);
  const settings = made.settings.get('settings')!;
  made.settings.set('settings', { ...settings, keep: parts.keep ?? 0, rates: parts.rates ?? {} });
  return made;
}

/** Rows without the time they last changed, in a fixed order. */
export function plain(made: Book) {
  return Object.fromEntries(
    Object.entries(made).map(([t, rows]) => [
      t,
      [...(rows as Map<string, { id: string; updatedAt: number }>).values()]
        .map(({ updatedAt, ...row }) => { void updatedAt; return row; })
        .sort((a, b) => (a.id < b.id ? -1 : 1))
    ])
  );
}
