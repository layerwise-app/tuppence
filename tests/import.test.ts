import { describe, expect, test } from 'vitest';
import { guessMapping, readRows } from '~/lib/csv';
import { accountForFile, changesForPlan, changesToUndoImport, planImport, practiceFile, withIds } from '~/lib/importer';
import type { Book, Import } from '~/lib/model';
import { paidAfterCancel, whatChanged } from '~/lib/changes';
import { makeSample } from '~/lib/sample';
import { balances } from '~/lib/schedule';
import { Album } from '~/store/album';
import { MemoryShelf } from '~/store/shelf';
import { cleanName } from '~/lib/names';
import { account, book, plain } from './support/help';

const TODAY = '2026-12-26';
const rowsOf = (text: string) => readRows(text, guessMapping(text).mapping, 'USD').rows;
const record = (id: string, accountId = 'a1'): Import => ({
  id, updatedAt: 1, fileName: 'may.csv', accountId, date: TODAY, bytes: 100, rows: 1, added: 1, skipped: 0, signature: 's', mapping: '{}'
});

async function openWith(start: Book) {
  const album = new Album(new MemoryShelf(), TODAY);
  album.meta.mode = 'own';
  album.set({ ready: true, book: start, mode: 'own' });
  return album;
}
function plan(from: Book, text: string, id: string, accountId = 'a1') {
  return planImport({
    rows: rowsOf(text), accountId, importId: id, today: TODAY, existing: [...from.transactions.values()],
    subscriptions: [...from.subscriptions.values()], bills: [...from.bills.values()], incomes: [...from.incomes.values()], rules: [...from.rules.values()]
  });
}
async function bring(album: Album, text: string, id: string, accountId = 'a1', yes: string[] = [], no: string[] = []) {
  const made = plan(album.state.book, text, id, accountId);
  await album.commit('Import', changesForPlan(album.state.book, made, record(id, accountId), new Set(yes), new Set(no), TODAY));
  return made;
}

const april = 'Date,Description,Amount\n2026-12-01,SQ *BLUE HERON 0921,-4.75\n2026-12-02,SQ *BLUE HERON 0921,-4.75\n2026-12-02,SQ *BLUE HERON 0921,-4.75\n2026-12-03,FUEL,-30.00\n';
const overlap = 'Date,Description,Amount\n2026-12-02,SQ *BLUE HERON 0921,-4.75\n2026-12-02,SQ *BLUE HERON 0921,-4.75\n2026-12-03,FUEL,-30.00\n2026-12-04,SQ *BLUE HERON 0921,-4.75\n';

describe('no doubles', () => {
  test('2 equal coffees on 1 day stay 2', async () => {
    const album = await openWith(book({ accounts: [account()] }));
    await bring(album, april, 'i1');
    expect(album.state.book.transactions.size).toBe(4);
  });
  test('the same file again adds nothing', async () => {
    const album = await openWith(book({ accounts: [account()] }));
    await bring(album, april, 'i1');
    const again = await bring(album, april, 'i2');
    expect(again).toMatchObject({ skipped: 4, added: [] });
    expect(album.state.book.transactions.size).toBe(4);
  });
  test('an overlapping file adds only what is new', async () => {
    const album = await openWith(book({ accounts: [account()] }));
    await bring(album, april, 'i1');
    const second = await bring(album, overlap, 'i2');
    expect(second.skipped).toBe(3);
    expect(second.added.map((t) => t.date)).toEqual(['2026-12-04']);
  });
  test('a later file that knows about a 2nd coffee adds just that one', async () => {
    const album = await openWith(book({ accounts: [account()] }));
    await bring(album, 'Date,Description,Amount\n2026-12-02,SQ *BLUE HERON 0921,-4.75\n', 'i1');
    const second = await bring(album, april, 'i2');
    expect(second.skipped).toBe(1);
    expect(album.state.book.transactions.size).toBe(4);
  });
  test('the same row in 2 accounts is 2 rows', () => {
    const row = { date: '2026-12-02', amount: -475, raw: 'X' };
    expect(withIds('a1', [row])[0]!.id).not.toBe(withIds('a2', [row])[0]!.id);
  });
  test('a row that was edited since is still recognized', async () => {
    const album = await openWith(book({ accounts: [account()] }));
    await bring(album, april, 'i1');
    const tx = [...album.state.book.transactions.values()][0]!;
    await album.commit('Edit', [{ t: 'transactions', id: tx.id, row: { ...tx, merchant: 'Heron', categoryId: 'fun', note: 'with Sam' } }]);
    expect((await bring(album, april, 'i2')).added).toHaveLength(0);
  });
});

describe('undo an import', () => {
  test('with undo, right away', async () => {
    const start = makeSample(TODAY);
    const album = await openWith(start);
    const before = plain(album.state.book);
    const made = await bring(album, practiceFile(TODAY), 'i9', 'sample-checking', ['thimble mending circle'], ['otter point kayak']);
    expect(made.added.length).toBeGreaterThan(50);
    expect(album.state.book.subscriptions.size).toBeGreaterThan(17);
    album.undo();
    expect(plain(album.state.book)).toEqual(before);
  });
  test('later, after other changes', async () => {
    const album = await openWith(makeSample(TODAY));
    const before = album.state.book;
    await bring(album, practiceFile(TODAY), 'i9', 'sample-checking', ['thimble mending circle']);
    const keep = [...album.state.book.accounts.values()][0]!;
    await album.commit('Rename', [{ t: 'accounts', id: keep.id, row: { ...keep, name: 'Everyday' } }]);
    await album.commit('Undo import', changesToUndoImport(album.state.book, 'i9'));
    const after = album.state.book;
    expect(after.accounts.get(keep.id)!.name).toBe('Everyday');
    expect(after.imports.size).toBe(0);
    expect(plain({ ...after, accounts: before.accounts })).toEqual(plain(before));
    expect(balances(after)).toEqual(balances(before));
  });
  test('moves dates and prices of a known stamp back', async () => {
    const album = await openWith(makeSample(TODAY));
    const lantern = [...album.state.book.subscriptions.values()].find((s) => s.name === 'Lantern Row')!;
    await bring(album, 'Date,Description,Amount\n2026-12-28,LANTERN ROW VIDEO,-19.99\n2026-12-25,FUEL,-1.00\n', 'i5', 'sample-card');
    const raised = album.state.book.subscriptions.get(lantern.id)!;
    expect(raised).toMatchObject({ price: 1999, nextDate: '2027-01-28' });
    expect([...album.state.book.priceChanges.values()].filter((p) => p.subscriptionId === lantern.id)).toHaveLength(2);
    await album.commit('Undo import', changesToUndoImport(album.state.book, 'i5'));
    expect(album.state.book.subscriptions.get(lantern.id)).toMatchObject({ price: 1799, nextDate: '2026-12-28' });
    expect([...album.state.book.priceChanges.values()].filter((p) => p.subscriptionId === lantern.id)).toHaveLength(1);
  });
});

test('a practice file has clear stamps and ones to ask about', () => {
  const made = plan(book({ accounts: [account()] }), practiceFile(TODAY), 'i1');
  expect(made.found.filter((f) => f.type === 'subscription').map((f) => f.name).sort()).toEqual(['Marrowstone Weather Radio', 'Mossbank Tea Club']);
  expect(made.asks.map((f) => f.name).sort()).toEqual(['Otter Point Kayak', 'Thimble Mending Circle']);
});
test('a rejected payment does not come back', async () => {
  const album = await openWith(book({ accounts: [account()] }));
  await bring(album, practiceFile(TODAY), 'i1', 'a1', [], ['otter point kayak']);
  const next = plan(album.state.book, 'Date,Description,Amount\n2026-12-26,OTTER POINT KAYAK 0088,-34.00\n2026-12-25,X,-1.00\n', 'i2');
  expect([...next.asks, ...next.found].map((f) => f.key)).not.toContain('otter point kayak');
});
test('names are cleaned with rules that can be changed', () => {
  const rules = [...book().rules.values()];
  expect(cleanName('SQ *BLUE HERON 0921', rules).name).toBe('Blue Heron');
  expect(cleanName('TST* TIN DORY KITCHEN 12/24', rules).name).toBe('Tin Dory Kitchen');
  expect(cleanName('SQ *BLUE HERON 0921', []).name).toBe('Sq *Blue Heron');
  const own = { type: 'rename' as const, match: 'BLUE HERON', value: 'The Heron', categoryId: 'coffee', enabled: true };
  expect(cleanName('SQ *BLUE HERON 0921', [own, ...rules])).toEqual({ name: 'The Heron', categoryId: 'coffee' });
});
test('5,000 rows are planned in under 2 seconds', () => {
  const lines = Array.from({ length: 5000 }, (_, i) => `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')},SHOP ${i % 90} 0${i % 7},-${(i % 80) + 1}.25`);
  const started = performance.now();
  expect(plan(book({ accounts: [account()] }), `Date,Description,Amount\n${lines.join('\n')}\n`, 'i1').added).toHaveLength(5000);
  expect(performance.now() - started).toBeLessThan(2000);
});

test('a payment after canceling raises a flag, and the stamp stays canceled', async () => {
  const album = await openWith(makeSample(TODAY));
  const sub = [...album.state.book.subscriptions.values()].find((s) => s.name === 'Lantern Row')!;
  await album.commit('Cancel', [{ t: 'subscriptions', id: sub.id, row: { ...sub, status: 'canceled', canceledOn: TODAY } }]);
  await bring(album, 'Date,Description,Amount\n2027-01-15,SQ *BLUE HERON 0921,-4.75\n2027-01-28,LANTERN ROW VIDEO,-17.99\n', 'later', sub.accountId!);
  const after = album.state.book.subscriptions.get(sub.id)!;
  expect(after.status).toBe('canceled');
  expect(paidAfterCancel(album.state.book, after).map((t) => [t.date, t.amount])).toEqual([['2027-01-28', -1799]]);
  expect(whatChanged(album.state.book, '2027-01-30')[0]).toMatchObject({ kind: 'after-cancel', title: 'Lantern Row still took a payment' });
});

describe('the account a file belongs to', () => {
  /** What comes back from the browser's storage: every table sorted by ID. */
  const reloaded = (from: Book) =>
    Object.fromEntries(Object.entries(from).map(([t, rows]) => [t, new Map([...(rows as Map<string, unknown>)].sort(([a], [b]) => (a < b ? -1 : 1)))])) as unknown as Book;

  test('the first load picks the same one as a reload, and the practice file doubles nothing', () => {
    const first = makeSample(TODAY);
    const again = reloaded(first);
    expect([...first.accounts.keys()]).not.toEqual([...again.accounts.keys()]);
    for (const from of [first, again]) {
      expect(accountForFile(from)).toBe('sample-card');
      const made = plan(from, practiceFile(TODAY), 'i1', accountForFile(from)!);
      expect([made.added.length, made.skipped]).toEqual([60, 2]);
    }
  });
  test('the last file of the same layout decides, as long as its account is still there', () => {
    const from = book({ accounts: [account({ id: 'b' }), account({ id: 'a' }), account({ id: 'c' })] });
    for (const [i, id] of ['b', 'c', 'gone'].entries()) from.imports.set(`i${i}`, { ...record(`i${i}`, id), updatedAt: i + 1 });
    expect(accountForFile(from, 's')).toBe('c');
    expect(accountForFile(from, 'another bank')).toBe('a');
    expect(accountForFile(book({}))).toBeNull();
  });
});
