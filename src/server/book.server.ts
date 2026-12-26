import { sql, type SQL } from 'drizzle-orm';
import { limits } from '~/config/tuppence';
import { db } from '~/db';
import {
  checkRow, columns, isId, tableNames, type Import, type TableName, type Tables
} from '~/lib/model';
import { takeTry } from './rate-limit.server';

/**
 * Everything the server does with an album. Each function takes the user's ID
 * first, and callers get it from the session (see `book.functions.ts`). Every
 * statement below names that ID.
 */

const sqlTable: Record<TableName, string> = {
  accounts: 'accounts', transactions: 'transactions', subscriptions: 'subscriptions',
  priceChanges: 'price_changes', bills: 'bills', incomes: 'incomes', categories: 'categories',
  rules: 'rules', imports: 'imports', settings: 'settings'
};
const snake = (name: string) => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

export type WireRow = { id: string; updatedAt: number; deleted?: true };
export type PushInput = { rows: Partial<Record<TableName, unknown[]>> };
export type PushResult =
  | { ok: true; rev: number }
  | { ok: false; code: 'slow'; retryIn: number }
  | { ok: false; code: 'limit' };

type Checked = { table: TableName; live: Tables[TableName][]; gone: WireRow[] };

/** Checks the shape and size of a request. Throws without quoting any value. */
export function checkPush(input: unknown): Checked[] {
  const rows = (input as PushInput | null)?.rows;
  if (typeof rows !== 'object' || rows === null) throw new Error('Bad request');
  let count = 0;
  const checked: Checked[] = [];
  for (const table of tableNames) {
    const list = rows[table];
    if (list === undefined) continue;
    if (!Array.isArray(list)) throw new Error('Bad request');
    count += list.length;
    if (count > limits.batchRows) throw new Error('Too many rows in 1 request');
    const entry: Checked = { table, live: [], gone: [] };
    for (const row of list as (WireRow | null)[]) {
      if (row?.deleted === true) {
        if (!isId(row.id) || !Number.isSafeInteger(row.updatedAt)) throw new Error('Bad request');
        entry.gone.push({ id: row.id, updatedAt: row.updatedAt });
      } else entry.live.push(checkRow(table, row));
    }
    if (entry.live.length || entry.gone.length) checked.push(entry);
  }
  for (const { table, live } of checked)
    if (table === 'imports')
      for (const row of live as Import[])
        if (row.bytes > limits.fileBytes || row.rows > limits.transactions) throw new Error('This file is over the limit');
  return checked;
}

const blank = (type: string) => (type === 'int' || type === 'bool' ? '0' : type === 'json' ? "'{}'" : "''");

function upsert(userId: string, table: TableName, rows: Tables[TableName][], now: number): SQL {
  const names = Object.keys(columns[table]);
  const spec = columns[table] as Record<string, { type: string }>;
  // 1 JSON parameter carries the whole batch, so it stays 1 statement.
  const payload = JSON.stringify(
    rows.map((row) => {
      const cells = row as unknown as Record<string, unknown>;
      return [row.id, Math.min(row.updatedAt, now), ...names.map((n) => (spec[n]!.type === 'json' && cells[n] !== null ? JSON.stringify(cells[n]) : cells[n]))];
    })
  );
  const target = sql.raw(sqlTable[table]);
  const list = sql.raw(names.map((n) => `"${snake(n)}"`).join(', '));
  const picks = sql.raw(names.map((_, i) => `json_extract(value, '$[${i + 2}]')`).join(', '));
  const sets = sql.raw(['rev', 'updated_at', 'deleted', ...names.map(snake)].map((n) => `"${n}" = excluded."${n}"`).join(', '));
  return sql`INSERT INTO ${target} (user_id, id, updated_at, rev, deleted, ${list})
    SELECT ${userId}, json_extract(value, '$[0]'), json_extract(value, '$[1]'),
      (SELECT rev FROM books WHERE user_id = ${userId}), 0, ${picks}
    FROM json_each(${payload}) WHERE true
    ON CONFLICT (user_id, id) DO UPDATE SET ${sets}
    WHERE excluded.updated_at > ${target}.updated_at`;
}

function remove(userId: string, table: TableName, rows: WireRow[], now: number): SQL {
  const payload = JSON.stringify(Object.fromEntries(rows.map((r) => [r.id, Math.min(r.updatedAt, now)])));
  const target = sql.raw(sqlTable[table]);
  const spec = columns[table] as Record<string, { type: string; null?: true }>;
  // Keep the ID so other devices learn it is gone, and wipe what it said.
  const wipe = sql.raw(Object.entries(spec).map(([n, c]) => `"${snake(n)}" = ${c.null ? 'NULL' : blank(c.type)}`).join(', '));
  return sql`UPDATE ${target} SET deleted = 1, ${wipe},
      rev = (SELECT rev FROM books WHERE user_id = ${userId}), updated_at = gone.value
    FROM json_each(${payload}) AS gone
    WHERE ${target}.user_id = ${userId} AND ${target}.id = gone.key AND gone.value > ${target}.updated_at`;
}

const ensureBook = (userId: string) => sql`INSERT INTO books (user_id) VALUES (${userId}) ON CONFLICT DO NOTHING`;

/** Saves rows. Sending the same rows again changes nothing. */
export async function pushRows(userId: string, input: unknown, now = Date.now()): Promise<PushResult> {
  // A clock that runs a little ahead is fine. One that runs far ahead would win
  // over every later change, so it is held back.
  const latest = now + 300_000;
  const checked = checkPush(input);
  const tries = await takeTry('push', userId, now);
  if (!tries.ok) return { ok: false, code: 'slow', retryIn: tries.retryIn };

  const fresh = (checked.find((c) => c.table === 'imports')?.live ?? []).map((r) => r.id);
  if (fresh.length) {
    const known = await db.all<{ id: string }>(
      sql`SELECT id FROM imports WHERE user_id = ${userId} AND id IN (SELECT value FROM json_each(${JSON.stringify(fresh)}))`
    );
    const have = new Set(known.map((r) => r.id));
    for (const id of fresh) {
      // Moving an album in brings its old imports along. Those don't count.
      if (have.has(id) || (await isMoving(userId))) continue;
      const allowed = await takeTry('import', userId, now);
      if (!allowed.ok) return { ok: false, code: 'slow', retryIn: allowed.retryIn };
    }
  }

  const count = (table: 'accounts' | 'transactions', limit: number) =>
    sql`(SELECT CASE WHEN count(*) <= ${limit} THEN count(*) END FROM ${sql.raw(table)} WHERE user_id = ${userId} AND deleted = 0)`;
  const statements: SQL[] = [
    ensureBook(userId),
    sql`UPDATE books SET rev = rev + 1 WHERE user_id = ${userId}`
  ];
  for (const { table, live, gone } of checked) {
    if (live.length) statements.push(upsert(userId, table, live, latest));
    if (gone.length) statements.push(remove(userId, table, gone, latest));
  }
  const tables = new Set(checked.map((c) => c.table));
  if (tables.has('accounts')) statements.push(sql`UPDATE books SET account_count = ${count('accounts', limits.accounts)} WHERE user_id = ${userId}`);
  if (tables.has('transactions')) statements.push(sql`UPDATE books SET transaction_count = ${count('transactions', limits.transactions)} WHERE user_id = ${userId}`);
  statements.push(sql`SELECT rev FROM books WHERE user_id = ${userId}`);
  try {
    // A batch is 1 transaction. Over a limit, the count becomes NULL, the
    // column refuses it, and none of the batch is kept.
    const results = await db.batch(
      statements.map((s, i) => (i === statements.length - 1 ? db.all<{ rev: number }>(s) : db.run(s))) as unknown as Parameters<typeof db.batch>[0]
    );
    const last = results[results.length - 1] as unknown as { rev: number }[];
    return { ok: true, rev: last[0]!.rev };
  } catch (error) {
    if (/NOT NULL constraint failed: books\./.test(describe(error))) return { ok: false, code: 'limit' };
    // The database's message may quote the rows, so it goes no further.
    throw new Error('Saving failed');
  }
}

function describe(error: unknown): string {
  let text = '';
  for (let e = error; e instanceof Error; e = e.cause) text += ` ${e.message}`;
  return text;
}

export type PullInput = { since: number; at?: { table: number; id: string; upto: number } };
export type PullResult =
  | { ok: false; code: 'slow'; retryIn: number }
  | { ok: true; rows: Partial<Record<TableName, WireRow[]>>; next: NonNullable<PullInput['at']> | null; rev: number };

const PAGE = 2500;

export function checkPull(input: unknown): PullInput {
  const { since, at } = (input ?? {}) as PullInput;
  const whole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
  if (!whole(since)) throw new Error('Bad request');
  if (at !== undefined && (!whole(at.table) || at.table >= tableNames.length || !whole(at.upto) || typeof at.id !== 'string' || at.id.length > 80))
    throw new Error('Bad request');
  return at ? { since, at: { table: at.table, id: at.id, upto: at.upto } } : { since };
}

/** Reads what changed after `since`, a page at a time. */
export async function pullRows(userId: string, input: unknown): Promise<PullResult> {
  const { since, at } = checkPull(input);
  const tries = await takeTry('pull', userId);
  if (!tries.ok) return { ok: false, code: 'slow', retryIn: tries.retryIn };
  const upto = at?.upto ?? (await db.all<{ rev: number }>(sql`SELECT rev FROM books WHERE user_id = ${userId}`))[0]?.rev ?? 0;
  const rows: Partial<Record<TableName, WireRow[]>> = {};
  if (upto <= since) return { ok: true, rows, next: null, rev: upto };

  let room = PAGE;
  let after = at?.id ?? '';
  for (let i = at?.table ?? 0; i < tableNames.length; i++) {
    const table = tableNames[i]!;
    const names = Object.keys(columns[table]);
    const spec = columns[table] as Record<string, { type: string }>;
    const list = sql.raw(names.map((n) => `"${snake(n)}"`).join(', '));
    // Later changes get a higher `rev` and come with the next pull.
    const found = await db.all<Record<string, unknown>>(
      sql`SELECT id, updated_at, deleted, ${list} FROM ${sql.raw(sqlTable[table])}
        WHERE user_id = ${userId} AND rev > ${since} AND id > ${after} ORDER BY id LIMIT ${room + 1}`
    );
    const page = found.slice(0, room);
    if (page.length)
      rows[table] = page.map((r) => {
        const base = { id: r.id as string, updatedAt: r.updated_at as number };
        if (r.deleted) return { ...base, deleted: true as const };
        const row: Record<string, unknown> = { ...base };
        for (const n of names) {
          const value = r[snake(n)];
          row[n] = spec[n]!.type === 'bool' ? value === 1 : spec[n]!.type === 'json' && typeof value === 'string' ? JSON.parse(value) : value;
        }
        return row as WireRow;
      });
    if (found.length > room) return { ok: true, rows, next: { table: i, id: page[page.length - 1]!.id as string, upto }, rev: upto };
    room -= page.length;
    after = '';
    if (room <= 0 && i + 1 < tableNames.length) return { ok: true, rows, next: { table: i + 1, id: '', upto }, rev: upto };
  }
  return { ok: true, rows, next: null, rev: upto };
}

async function isMoving(userId: string): Promise<boolean> {
  const [book] = await db.all<{ moved_from: string | null; moved_at: number | null }>(
    sql`SELECT moved_from, moved_at FROM books WHERE user_id = ${userId}`
  );
  return !!book?.moved_from && book.moved_at === null;
}

/**
 * Decides whether a browser album may move into this account. Only the first
 * one can, and it may come back to finish after an interruption.
 */
export async function claimBook(userId: string, input: unknown): Promise<{ state: 'move' | 'done' | 'taken' }> {
  const bookId = (input as { bookId?: unknown } | null)?.bookId;
  if (!isId(bookId)) throw new Error('Bad request');
  await db.batch([
    db.run(ensureBook(userId)),
    db.run(sql`UPDATE books SET moved_from = ${bookId} WHERE user_id = ${userId} AND moved_from IS NULL AND rev = 0`)
  ]);
  const [book] = await db.all<{ moved_from: string | null; moved_at: number | null }>(
    sql`SELECT moved_from, moved_at FROM books WHERE user_id = ${userId}`
  );
  if (book?.moved_from !== bookId) return { state: 'taken' };
  return { state: book.moved_at === null ? 'move' : 'done' };
}

export async function finishClaim(userId: string, input: unknown): Promise<{ ok: boolean }> {
  const bookId = (input as { bookId?: unknown } | null)?.bookId;
  if (!isId(bookId)) throw new Error('Bad request');
  await db.run(sql`UPDATE books SET moved_at = ${Date.now()} WHERE user_id = ${userId} AND moved_from = ${bookId} AND moved_at IS NULL`);
  return { ok: true };
}

/** Removes the person and every row they had, in 1 transaction. */
export async function eraseUser(userId: string): Promise<void> {
  await db.batch([
    ...tableNames.map((t) => db.run(sql`DELETE FROM ${sql.raw(sqlTable[t])} WHERE user_id = ${userId}`)),
    db.run(sql`DELETE FROM books WHERE user_id = ${userId}`),
    db.run(sql`DELETE FROM verification WHERE identifier LIKE '%-otp-' || (SELECT email FROM user WHERE id = ${userId})`),
    db.run(sql`DELETE FROM session WHERE user_id = ${userId}`),
    db.run(sql`DELETE FROM account WHERE user_id = ${userId}`),
    db.run(sql`DELETE FROM user WHERE id = ${userId}`)
  ] as unknown as Parameters<typeof db.batch>[0]);
}
