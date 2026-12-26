import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { parsePlan } from '~/components/album/PaydayLine';
import { designSystemCss } from '~/config/design-system';
import { isUnused } from '~/lib/changes';
import { emptyBook } from '~/lib/model';
import { parseAmount } from '~/lib/money';
import { handleAuth } from '~/server/auth-gate.server';
import { Album } from '~/store/album';
import { MemoryShelf } from '~/store/shelf';
import { Sync } from '~/store/sync';
import { env } from './support/workers';
import { subscription } from './support/help';

const inner = vi.hoisted(() => ({ handler: vi.fn(async () => new Response('ok')) }));
vi.mock('~/lib/auth', () => ({ auth: { handler: inner.handler } }));

const TODAY = '2026-12-26';
const database = env.DB.database;
const call = (path: string, body?: unknown, method = 'POST') =>
  handleAuth(new Request(`https://tuppence.example/api/auth${path}`, {
    method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' }, body: body ? JSON.stringify(body) : undefined
  }));

describe('the sign-in endpoints', () => {
  beforeEach(() => { database.exec('DELETE FROM rate_limits'); inner.handler.mockClear(); });

  test('only the ones the app uses are open', async () => {
    for (const path of ['/admin/list-users', '/admin/set-role', '/delete-user', '/update-user', '/sign-in/email-otp', '/toString'])
      expect((await call(path, {})).status, path).toBe(404);
    expect((await call('/sign-in/email', undefined, 'GET')).status).toBe(404);
    expect(inner.handler).not.toHaveBeenCalled();
    expect((await call('/get-session', undefined, 'GET')).status).toBe(200);
  });
  test('a code can only confirm an address', async () => {
    expect((await call('/email-otp/send-verification-otp', { email: 'a@example.com', type: 'sign-in' })).status).toBe(400);
    expect((await call('/email-otp/send-verification-otp', { email: 'a@example.com', type: 'email-verification' })).status).toBe(200);
  });
  test('sign-up and sign-in stop after too many tries, and no address is stored', async () => {
    for (const [path, body] of [['/sign-up/email', { email: 'a@example.com' }], ['/sign-in/email', { email: 'b@example.com' }]] as const) {
      let status = 200;
      for (let i = 0; i < 60 && status === 200; i++) status = (await call(path, body)).status;
      expect(status, path).toBe(429);
    }
    const kept = JSON.stringify(database.prepare('SELECT * FROM rate_limits').all());
    expect(kept.length).toBeGreaterThan(10);
    expect(kept).not.toMatch(/203\.0\.113|example\.com/);
  });
});

test('a new device opens the album only after all of it arrived', async () => {
  const album = new Album(new MemoryShelf(), TODAY);
  album.meta.mode = 'account';
  album.set({ filling: true });
  let pages = 0;
  const sync = new Sync(album, {
    push: async () => { throw new Error('nothing to push'); },
    claim: async () => ({ state: 'done' }), finish: async () => ({ ok: true }),
    pull: async () => {
      expect(album.state.filling).toBe(true);
      pages++;
      return { ok: true, rows: {}, rev: 4, next: pages < 3 ? { table: 'transactions', id: String(pages) } : null } as never;
    }
  });
  await sync.run();
  sync.stop();
  expect(pages).toBe(3);
  expect(album.state.filling).toBe(false);
});

test('a stamp from a new file is not called unused before anyone could mark it', () => {
  const book = emptyBook();
  const sub = subscription({ startDate: '2025-10-28', status: 'active', lastUsed: null, importId: 'i1' });
  expect(isUnused(book, sub, TODAY)).toBe(true);
  book.imports.set('i1', { id: 'i1', updatedAt: 1, fileName: 'a.csv', accountId: 'a1', date: TODAY, bytes: 1, rows: 1, added: 1, skipped: 0, signature: '', mapping: '' });
  expect(isUnused(book, sub, TODAY)).toBe(false);
  expect(isUnused(book, sub, '2027-04-01')).toBe(true);
});

test('a plan is read as it is typed', () => {
  const read = (text: string) => parsePlan(text, TODAY, (amount) => parseAmount(amount, 'USD'));
  expect(read('dinner, 60')).toEqual({ name: 'Dinner', amount: 6000, date: TODAY });
  expect(read('dinner, 60, friday')).toEqual({ name: 'Dinner', amount: 6000, date: '2027-01-01' });
  expect(read('shoes 1,284.60')).toEqual({ name: 'Shoes', amount: 128460, date: TODAY });
  expect(read('dinner')).toBeNull();
});

test('the design system file matches the config', () => {
  expect(readFileSync('src/styles/design-system.css', 'utf8')).toBe(designSystemCss());
});
