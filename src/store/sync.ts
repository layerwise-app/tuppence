import { limits } from '~/config/tuppence';
import { emptyBook, tableNames, type TableName, type Tables } from '~/lib/model';
import type { PullInput, PullResult, PushInput, PushResult } from '~/server/book.server';
import { wholeOutbox, type Album } from './album';
import type { Shelf } from './shelf';

/** What sync needs from the server. Tests pass their own. */
export type Api = {
  push(input: PushInput): Promise<PushResult>;
  pull(input: PullInput): Promise<PullResult>;
  claim(input: { bookId: string }): Promise<{ state: 'move' | 'done' | 'taken' }>;
  finish(input: { bookId: string }): Promise<{ ok: boolean }>;
};

const isSignedOut = (error: unknown) => error instanceof Error && /unauthorized/i.test(error.message);

/** The next rows to send, parents before children, within the batch limits. */
export function nextBatch(album: Album): { rows: PushInput['rows']; sent: [string, number][] } {
  const rows: PushInput['rows'] = {};
  const sent: [string, number][] = [];
  let bytes = 0;
  const byTable = new Map<TableName, [string, number][]>();
  for (const [key, at] of album.outbox) {
    const slash = key.indexOf('/');
    const table = key.slice(0, slash) as TableName;
    const list = byTable.get(table);
    if (list) list.push([key.slice(slash + 1), at]);
    else byTable.set(table, [[key.slice(slash + 1), at]]);
  }
  for (const table of tableNames)
    for (const [id, at] of byTable.get(table) ?? []) {
      if (sent.length >= limits.batchRows || bytes >= limits.batchBytes / 2) return { rows, sent };
      const row = (album.state.book[table] as Map<string, Tables[TableName]>).get(id) ?? { id, updatedAt: at, deleted: true };
      (rows[table] ??= []).push(row);
      bytes += table === 'transactions' ? 420 : 600;
      sent.push([`${table}/${id}`, at]);
    }
  return { rows, sent };
}

/** Sends what waits, then fetches what's new. 1 run at a time. */
export class Sync {
  private running: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  stopped = false;
  /** Called once the browser's album is fully in the account. */
  onMoved: () => Promise<void> | void = () => {};

  constructor(private album: Album, private api: Api, private online: () => boolean = () => true) {}

  /** Runs soon, so a burst of edits goes out together. */
  soon(ms = 700) {
    clearTimeout(this.timer);
    if (this.stopped) return;
    this.timer = setTimeout(() => void this.run(), ms);
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  run(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.work().finally(() => {
      this.running = null;
      if (this.again && !this.stopped) {
        this.again = false;
        this.soon(50);
      }
    });
    return this.running;
  }

  private async work(): Promise<void> {
    const { album, api } = this;
    if (this.stopped || album.meta.mode !== 'account') return;
    const waiting = () => album.outbox.size;
    if (!this.online()) return album.set({ sync: { status: 'offline', waiting: waiting() } });
    try {
      if (waiting()) album.set({ sync: { status: 'saving', waiting: waiting() } });
      while (waiting() && !this.stopped) {
        await album.settled();
        const { rows, sent } = nextBatch(album);
        const result = await api.push({ rows });
        if (!result.ok) {
          if (result.code === 'slow') {
            this.soon(result.retryIn * 1000);
            return album.set({ sync: { status: 'problem', waiting: waiting(), message: 'Too many changes at once. Saving goes on in a few minutes.' } });
          }
          return album.set({ sync: { status: 'problem', waiting: waiting(), message: `Your account is full. It holds ${limits.transactions.toLocaleString('en-US')} transactions and ${limits.accounts} accounts.` } });
        }
        // Nobody else saved in between, so there is nothing to fetch.
        await album.sent(sent, result.rev === album.meta.since + 1 ? result.rev : null);
        album.set({ sync: { status: 'saving', waiting: waiting() } });
      }
      if (album.meta.moving && !this.stopped) {
        await api.finish({ bookId: album.meta.moving });
        await album.setMeta({ moving: null });
        await this.onMoved();
      }
      let at: PullInput['at'];
      do {
        const result: PullResult = await api.pull({ since: album.meta.since, ...(at ? { at } : {}) });
        if (this.stopped) return;
        if (!result.ok) { this.soon(result.retryIn * 1000); break; }
        await album.receive(result.rows as never, result.next ? null : result.rev);
        at = result.next ?? undefined;
      } while (at);
      album.set({ sync: { status: 'saved', waiting: waiting() }, ...(at ? {} : { filling: false }) });
    } catch (error) {
      if (this.stopped) return;
      if (isSignedOut(error)) return album.set({ sync: { status: 'signed-out', waiting: waiting() } });
      album.set({ sync: { status: 'offline', waiting: waiting() } });
      this.soon(15_000);
    }
  }
}

/**
 * Moves the browser's album into a new account. It is safe to stop anywhere:
 * the server remembers which album is moving, rows keep their IDs, and the
 * browser copy is only cleared after everything arrived.
 */
export async function enterAccount(browser: Shelf, account: Shelf, api: Api): Promise<'moved' | 'opened'> {
  const local = await browser.load();
  const mine = await account.load();
  if (mine.meta?.mode === 'account') return 'opened';
  const claim = local.meta ? await api.claim({ bookId: local.meta.bookId }) : { state: 'taken' as const };
  const meta = {
    bookId: local.meta?.bookId ?? crypto.randomUUID(), mode: 'account' as const,
    sampleDay: '', edited: true, since: 0, moving: null as string | null
  };
  if (claim.state === 'move' && local.meta) {
    meta.moving = local.meta.bookId;
    await account.replace(local.book, meta, wholeOutbox(local.book));
    return 'moved';
  }
  // The account has an album already. Open that one and leave this browser's
  // own album where it is.
  await account.replace(emptyBook(), meta, new Map());
  return 'opened';
}
