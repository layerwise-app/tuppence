import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { limits } from '~/config/tuppence';
import { tableNames } from '~/lib/model';
import { makeSample } from '~/lib/sample';
import * as server from '~/server/book.server';
import { takeTry } from '~/server/rate-limit.server';
import { Album, wholeOutbox } from '~/store/album';
import { MemoryShelf } from '~/store/shelf';
import { enterAccount, Sync, type Api } from '~/store/sync';
import { env } from './support/workers';
import { account, bill, income, plain, subscription, transaction } from './support/help';

const database = env.DB.database;
const TODAY = '2026-12-26';

beforeEach(() => {
  for (const t of ['user', 'rate_limits', 'verification']) database.exec(`DELETE FROM ${t}`);
  for (const id of ['ann', 'bea'])
    database.prepare('INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 0, 0, 0)').run(id, id, `${id}@example.com`);
});

const as = (userId: string): Api => ({
  push: (input) => server.pushRows(userId, input),
  pull: (input) => server.pullRows(userId, input),
  claim: (input) => server.claimBook(userId, input),
  finish: (input) => server.finishClaim(userId, input)
});
async function everything(userId: string) {
  const album = new Album(new MemoryShelf(), TODAY);
  album.meta.mode = 'account';
  const sync = new Sync(album, as(userId));
  await sync.run();
  sync.stop();
  return album.state.book;
}
const oneOfEach = () => ({
  settings: [...makeSample(TODAY).settings.values()], categories: [{ id: 'c1', updatedAt: 5, name: 'Mine', kind: 'spend', position: 1 }],
  accounts: [account({ updatedAt: 5 })], subscriptions: [subscription({ updatedAt: 5 })], bills: [bill({ updatedAt: 5 })], incomes: [income({ updatedAt: 5 })],
  priceChanges: [{ id: 'p1', updatedAt: 5, subscriptionId: 's1', date: TODAY, before: 1, after: 2 }],
  rules: [{ id: 'r1', updatedAt: 5, type: 'ignore', match: 'x', value: '', categoryId: null, enabled: true }],
  imports: [{ id: 'i1', updatedAt: 5, fileName: 'a.csv', accountId: 'a1', date: TODAY, bytes: 5, rows: 1, added: 1, skipped: 0, signature: '', mapping: '' }],
  transactions: [transaction({ updatedAt: 5 })]
});

describe('2 accounts never touch each other', () => {
  test('every function of the album is covered here', () => {
    expect(Object.keys(server).filter((k) => typeof server[k as keyof typeof server] === 'function').sort())
      .toEqual(['checkPull', 'checkPush', 'claimBook', 'eraseUser', 'finishClaim', 'pullRows', 'pushRows']);
  });
  test('the public functions take the user from the session only', () => {
    const source = readFileSync('src/lib/book.functions.ts', 'utf8');
    const functions = source.split('createServerFn(').slice(1);
    expect(functions).toHaveLength(5);
    for (const body of functions) {
      expect(body).toContain('.middleware([authMiddleware])');
      expect(body).toMatch(/context\.userId/);
      expect(body).not.toMatch(/data\??\.userId/);
    }
  });
  test('push and pull: the same IDs in 2 accounts are separate rows', async () => {
    await server.pushRows('ann', { rows: oneOfEach() });
    expect(plain(await everything('bea'))).toEqual(plain(new Album(new MemoryShelf(), TODAY).state.book));
    const theirs = oneOfEach();
    theirs.transactions = [transaction({ updatedAt: 99, amount: -1, merchant: 'Bea' })];
    theirs.accounts = [account({ updatedAt: 99, name: 'Bea' })];
    // A user ID smuggled into the request changes nothing.
    await server.pushRows('bea', { rows: theirs, userId: 'ann', user_id: 'ann' });
    await server.pushRows('bea', { rows: { transactions: [{ ...transaction({ id: 't2', updatedAt: 99 }), userId: 'ann', user_id: 'ann' }] } });
    const ann = await everything('ann');
    expect([...ann.transactions.values()].map((t) => t.merchant)).toEqual(['Blue Heron']);
    expect(ann.accounts.get('a1')!.name).toBe('Checking');
    expect((await everything('bea')).transactions.size).toBe(2);
  });
  test('removing a row by its ID only removes your own', async () => {
    await server.pushRows('ann', { rows: oneOfEach() });
    for (const t of tableNames)
      await server.pushRows('bea', { rows: { [t]: Object.values(oneOfEach()[t]).map((r) => ({ id: (r as { id: string }).id, updatedAt: 1e12, deleted: true })) } });
    const ann = await everything('ann');
    for (const t of tableNames) expect(ann[t].size).toBe(1);
  });
  test('claiming and finishing a move only touch your own album', async () => {
    expect(await server.claimBook('ann', { bookId: 'browser-1' })).toEqual({ state: 'move' });
    await server.finishClaim('bea', { bookId: 'browser-1' });
    expect(await server.claimBook('ann', { bookId: 'browser-1' })).toEqual({ state: 'move' });
  });
  test('erasing an account leaves nothing of it and all of the other', async () => {
    await server.pushRows('ann', { rows: oneOfEach() });
    await server.pushRows('bea', { rows: oneOfEach() });
    await server.eraseUser('ann');
    const tables = (database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND sql LIKE '%user_id%'").all() as { name: string }[]).map((r) => r.name);
    expect(tables.length).toBeGreaterThanOrEqual(13);
    for (const name of tables) expect((database.prepare(`SELECT count(*) AS n FROM ${name} WHERE user_id = 'ann'`).get() as { n: number }).n).toBe(0);
    expect(database.prepare("SELECT id FROM user").all()).toEqual([{ id: 'bea' }]);
    expect((await everything('bea')).transactions.size).toBe(1);
  });
});

describe('limits, checked on the server', () => {
  const many = (from: number, count: number) => Array.from({ length: count }, (_, i) => transaction({ id: `t${from + i}`, updatedAt: 5 }));
  test('10 accounts, and none of an 11th', async () => {
    const accounts = Array.from({ length: 11 }, (_, i) => account({ id: `a${i}`, updatedAt: 5 }));
    expect(await server.pushRows('ann', { rows: { accounts: accounts.slice(0, 10) } })).toMatchObject({ ok: true });
    expect(await server.pushRows('ann', { rows: { accounts: accounts.slice(10) } })).toEqual({ ok: false, code: 'limit' });
    expect((await everything('ann')).accounts.size).toBe(10);
  });
  test('20,000 transactions, and a batch over that is not kept', async () => {
    for (let i = 0; i < limits.transactions; i += 1000) await server.pushRows('ann', { rows: { transactions: many(i, 1000) } });
    expect(await server.pushRows('ann', { rows: { transactions: many(limits.transactions, 1) } })).toEqual({ ok: false, code: 'limit' });
    const all = await everything('ann');
    expect(all.transactions.size).toBe(limits.transactions);
    expect([...all.transactions.values()].reduce((n, t) => n + t.amount, 0)).toBe(-500 * limits.transactions);
  });
  test('files over 5 MB, too many rows, and bad rows are refused without quoting them', async () => {
    const big = { ...oneOfEach().imports[0]!, bytes: limits.fileBytes + 1 };
    await expect(server.pushRows('ann', { rows: { imports: [big] } })).rejects.toThrow('over the limit');
    await expect(server.pushRows('ann', { rows: { transactions: many(0, 1001) } })).rejects.toThrow('Too many rows');
    await expect(server.pushRows('ann', { rows: { transactions: [{ ...transaction(), amount: '777.77' }] } })).rejects.toThrow(/^Bad amount in transactions$/);
    await expect(server.pullRows('ann', { since: -1 })).rejects.toThrow('Bad request');
  });
  test('tries are limited, and no address is stored', async () => {
    for (let i = 0; i < limits.rates.signUp.tries; i++) expect((await takeTry('signUp', 'ip:203.0.113.9')).ok).toBe(true);
    expect((await takeTry('signUp', 'ip:203.0.113.9')).ok).toBe(false);
    expect((await takeTry('signUp', 'ip:203.0.113.10')).ok).toBe(true);
    expect((await takeTry('signUp', 'ip:203.0.113.9', Date.now() + 3_700_000)).ok).toBe(true);
    expect(JSON.stringify(database.prepare('SELECT * FROM rate_limits').all())).not.toContain('203.0');
  });
  test('imports are limited', async () => {
    const record = oneOfEach().imports[0]!;
    let last;
    for (let i = 0; i <= limits.rates.import.tries; i++) last = await server.pushRows('ann', { rows: { imports: [{ ...record, id: `n${i}` }] } });
    expect(last).toMatchObject({ ok: false, code: 'slow' });
  });
});

describe('sync', () => {
  test('sending the same rows again changes nothing', async () => {
    const rows = { rows: oneOfEach() };
    await server.pushRows('ann', rows);
    const first = plain(await everything('ann'));
    await server.pushRows('ann', { rows: { transactions: [transaction({ updatedAt: 9, note: 'newer' })] } });
    await server.pushRows('ann', rows);
    const second = await everything('ann');
    expect(second.transactions.get('t1')!.note).toBe('newer');
    expect(second.transactions.size).toBe(first.transactions!.length);
  });
  test('an edit, a removal, and an undo on 1 device reach the other', async () => {
    const [one, two] = await Promise.all([0, 1].map(async () => {
      const album = new Album(new MemoryShelf(), TODAY);
      album.meta.mode = 'account';
      return { album, sync: new Sync(album, as('ann')) };
    }));
    await one!.album.commit('Add', [{ t: 'accounts', id: 'a1', row: account() }, { t: 'transactions', id: 't1', row: transaction() }]);
    await one!.sync.run();
    await two!.sync.run();
    expect(two!.album.state.book.transactions.size).toBe(1);
    await two!.album.commit('Remove', [{ t: 'transactions', id: 't1', row: null }]);
    await two!.sync.run();
    await one!.sync.run();
    expect(one!.album.state.book.transactions.size).toBe(0);
    expect(JSON.stringify(database.prepare('SELECT * FROM transactions').all())).not.toContain('HERON');
    two!.album.undo();
    await two!.sync.run();
    await one!.sync.run();
    expect(one!.album.state.book.transactions.get('t1')).toMatchObject({ amount: -500, raw: 'SQ *BLUE HERON 0921' });
    one!.sync.stop();
    two!.sync.stop();
  });
});

describe('a browser album moves into a new account once', () => {
  const browserWith = async () => {
    const shelf = new MemoryShelf();
    await new Album(shelf, TODAY).open();
    return shelf;
  };
  test('all of it arrives, and a 2nd device sees the same album', async () => {
    const browser = await browserWith();
    const mine = new MemoryShelf();
    expect(await enterAccount(browser, mine, as('ann'))).toBe('moved');
    const album = new Album(mine, TODAY);
    await album.open();
    const sync = new Sync(album, as('ann'));
    let moved = 0;
    sync.onMoved = () => void moved++;
    await sync.run();
    expect(moved).toBe(1);
    expect(plain(await everything('ann'))).toEqual(plain(browser.book));
  });
  test('it finishes after a lost connection, with nothing doubled', async () => {
    const browser = await browserWith();
    const mine = new MemoryShelf();
    let calls = 0;
    const flaky: Api = {
      ...as('ann'),
      // The 2nd batch is saved but its answer is lost. The 3rd never arrives.
      push: async (input) => {
        calls++;
        if (calls === 3) throw new Error('Failed to fetch');
        const result = await as('ann').push(input);
        if (calls === 2) throw new Error('Failed to fetch');
        return result;
      }
    };
    await enterAccount(browser, mine, flaky);
    for (let i = 0; i < 4; i++) {
      // Each round is a new visit: the album opens from what was kept.
      const album = new Album(mine, TODAY);
      await album.open();
      const sync = new Sync(album, flaky);
      await sync.run();
      sync.stop();
    }
    expect(calls).toBeGreaterThan(3);
    expect(mine.outbox.size).toBe(0);
    expect(mine.meta!.moving).toBeNull();
    expect(plain(await everything('ann'))).toEqual(plain(browser.book));
  });
  test('a stop between the claim and the copy starts over cleanly', async () => {
    const browser = await browserWith();
    await as('ann').claim({ bookId: browser.meta!.bookId });
    const mine = new MemoryShelf();
    expect(await enterAccount(browser, mine, as('ann'))).toBe('moved');
  });
  test('a different browser does not add its own album to an account that has one', async () => {
    const first = await browserWith();
    const mine = new MemoryShelf();
    await enterAccount(first, mine, as('ann'));
    const album = new Album(mine, TODAY);
    await album.open();
    await new Sync(album, as('ann')).run();
    const second = await browserWith();
    await new Album(second, TODAY).open();
    const theirs = new MemoryShelf();
    expect(await enterAccount(second, theirs, as('ann'))).toBe('opened');
    expect(theirs.outbox.size).toBe(0);
    expect(second.book.transactions.size).toBeGreaterThan(1000);
    expect((await everything('ann')).transactions.size).toBe(first.book.transactions.size);
  });
  test('the whole album waits in the outbox until it is sent', async () => {
    const browser = await browserWith();
    const total = tableNames.reduce((n, t) => n + browser.book[t].size, 0);
    expect(wholeOutbox(browser.book).size).toBe(total);
  });
});

test('no money or names are written to the log', async () => {
  const spies = (['log', 'warn', 'error', 'info'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
  await server.pushRows('ann', { rows: oneOfEach() });
  await server.pushRows('ann', { rows: { transactions: [{ bad: 1 }] } }).catch(() => {});
  for (const spy of spies) { expect(spy).not.toHaveBeenCalled(); spy.mockRestore(); }
});
