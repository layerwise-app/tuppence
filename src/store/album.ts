import { limits, sample } from '~/config/tuppence';
import { today as dayNow, type Day } from '~/lib/dates';
import { emptyBook, newId, tableNames, type Book, type Change, type TableName, type Tables } from '~/lib/model';
import { bookFrom, makeSample, starterRows } from '~/lib/sample';
import { freshMeta, type Meta, type Outbox, type Shelf } from './shelf';

export type SyncState =
  | { status: 'browser' }
  | { status: 'saved' | 'saving' | 'offline' | 'signed-out'; waiting: number }
  | { status: 'problem'; waiting: number; message: string };

export type AlbumState = {
  ready: boolean;
  failed: boolean;
  /** A new device is still fetching the account's album, so it can't be changed yet. */
  filling: boolean;
  mode: Meta['mode'];
  today: Day;
  book: Book;
  canUndo: boolean;
  canRedo: boolean;
  sync: SyncState;
};

type Step = { label: string; back: Change[]; mode?: Meta['mode'] };

export type Notice = { label: string; undo: boolean };

/** Changes with the day and with the sample's config, so an untouched sample stays fresh. */
const sampleKey = (today: Day) => `${today}/${[...JSON.stringify(sample)].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) | 0, 7)}`;

/** Rows over a limit are refused before anything is saved. */
export class LimitError extends Error {}

/** A change with the time it was made. A removal has no row to carry it. */
type Stamped = Change & { at: number };

const keyOf = (change: Pick<Change, 't' | 'id'>) => `${change.t}/${change.id}`;

/**
 * Holds the open album. Every change goes through `commit`, which saves it in
 * the browser, remembers how to undo it, and queues it for the server.
 */
export class Album {
  state: AlbumState;
  meta: Meta = freshMeta('own');
  outbox: Outbox = new Map();
  private undoSteps: Step[] = [];
  private redoSteps: Step[] = [];
  private listeners = new Set<() => void>();
  private noticeListeners = new Set<(notice: Notice) => void>();
  private clock = 0;
  private writing: Promise<unknown> = Promise.resolve();
  /** Called after a change is queued, so sync can start. */
  onQueued: () => void = () => {};
  /** Called after the shelf changed, so other tabs can follow. */
  onSaved: () => void = () => {};

  constructor(public shelf: Shelf, now: Day = dayNow()) {
    this.state = {
      ready: false, failed: false, filling: false, mode: 'sample', today: now, book: emptyBook(),
      canUndo: false, canRedo: false, sync: { status: 'browser' }
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  onNotice = (listener: (notice: Notice) => void) => {
    this.noticeListeners.add(listener);
    return () => void this.noticeListeners.delete(listener);
  };
  getState = () => this.state;

  set(patch: Partial<AlbumState>) {
    this.state = {
      ...this.state, ...patch,
      canUndo: this.undoSteps.length > 0, canRedo: this.redoSteps.length > 0
    };
    for (const listener of this.listeners) listener();
  }

  /** Opens what the shelf holds, or a new sample album. */
  async open(): Promise<void> {
    const { book, meta, outbox } = await this.shelf.load();
    const today = this.state.today;
    this.undoSteps = [];
    this.redoSteps = [];
    this.outbox = outbox;
    if (!meta || (meta.mode === 'sample' && !meta.edited && meta.sampleDay !== sampleKey(today))) {
      this.meta = { ...freshMeta('sample'), sampleDay: sampleKey(today) };
      const fresh = makeSample(today);
      this.set({ ready: true, book: fresh, mode: 'sample' });
      await this.shelf.replace(fresh, this.meta, new Map());
      return;
    }
    this.meta = meta;
    this.set({ ready: true, book, mode: meta.mode });
  }

  private tick(after = 0): number {
    this.clock = Math.max(Date.now(), this.clock + 1, after + 1);
    return this.clock;
  }

  /** Puts changes in the album in memory and returns how to take them back. */
  private apply(changes: Change[], stamp: boolean): { stamped: Stamped[]; back: Change[] } {
    const book = { ...this.state.book };
    const copied = new Set<TableName>();
    const stamped: Stamped[] = [];
    const back: Change[] = [];
    for (const change of changes) {
      if (!copied.has(change.t)) {
        (book as Record<TableName, unknown>)[change.t] = new Map(book[change.t] as Map<string, never>);
        copied.add(change.t);
      }
      const table = book[change.t] as Map<string, Tables[TableName]>;
      const before = table.get(change.id) ?? null;
      if (!before && !change.row) continue;
      back.push({ t: change.t, id: change.id, row: before } as Change);
      const at = stamp ? this.tick(before?.updatedAt) : 0;
      const row = change.row && (stamp ? { ...change.row, updatedAt: at } : change.row);
      if (row) table.set(change.id, row);
      else table.delete(change.id);
      stamped.push({ t: change.t, id: change.id, row, at } as Stamped);
    }
    this.state = { ...this.state, book };
    return { stamped, back: back.reverse() };
  }

  private save(stamped: Stamped[]) {
    const account = this.meta.mode === 'account';
    if (this.meta.mode === 'sample' && !this.meta.edited) this.meta = { ...this.meta, edited: true };
    const queue: [string, number][] = account
      ? stamped.map((c) => [keyOf(c), c.at])
      : [];
    for (const [key, at] of queue) this.outbox.set(key, at);
    const { shelf, meta } = this;
    this.writing = this.writing
      .then(() => shelf.write({ changes: stamped, queue, meta }))
      .then(() => this.onSaved())
      .catch(() => this.set({ failed: true }));
    if (account) this.onQueued();
    return this.writing;
  }

  private check(changes: Change[]) {
    for (const [table, limit, words] of [
      ['transactions', limits.transactions, `An album holds up to ${limits.transactions.toLocaleString('en-US')} transactions.`],
      ['accounts', limits.accounts, `An album holds up to ${limits.accounts} accounts.`]
    ] as const) {
      const have = this.state.book[table];
      let size = have.size;
      const seen = new Set<string>();
      for (const c of changes) {
        if (c.t !== table || seen.has(c.id)) continue;
        seen.add(c.id);
        size += (c.row ? 1 : 0) - (have.has(c.id) ? 1 : 0);
      }
      if (size > limit && size > have.size) throw new LimitError(words);
    }
  }

  /** The 1 way to change the album. Resolves once it is saved here. */
  commit(label: string, changes: Change[], options: { quiet?: boolean; join?: boolean; mode?: Meta['mode'] } = {}): Promise<unknown> {
    if (changes.length === 0) return Promise.resolve();
    this.check(changes);
    const { stamped, back } = this.apply(changes, true);
    const step: Step = { label, back, ...(options.mode ? { mode: this.meta.mode } : {}) };
    const last = this.undoSteps[this.undoSteps.length - 1];
    // Typing in 1 field is 1 step to undo, not 1 per letter.
    if (options.join && last?.label === label) last.back = [...back, ...last.back];
    else this.undoSteps.push(step);
    if (this.undoSteps.length > 100) this.undoSteps.shift();
    this.redoSteps = [];
    if (options.mode && this.meta.mode !== 'account') this.meta = { ...this.meta, mode: options.mode, edited: true };
    this.set({ mode: this.meta.mode });
    if (!options.quiet) this.tell({ label, undo: true });
    return this.save(stamped);
  }

  private tell(notice: Notice) {
    for (const listener of this.noticeListeners) listener(notice);
  }

  undo(): boolean { return this.travel(this.undoSteps, this.redoSteps, 'Undone'); }
  redo(): boolean { return this.travel(this.redoSteps, this.undoSteps, 'Done again'); }

  private travel(from: Step[], to: Step[], word: string): boolean {
    const step = from.pop();
    if (!step) return false;
    const { stamped, back } = this.apply(step.back, true);
    to.push({ label: step.label, back, ...(step.mode ? { mode: this.meta.mode } : {}) });
    if (step.mode && this.meta.mode !== 'account') this.meta = { ...this.meta, mode: step.mode };
    this.set({ mode: this.meta.mode });
    this.tell({ label: `${word}: ${step.label.charAt(0).toLowerCase()}${step.label.slice(1)}`, undo: false });
    void this.save(stamped);
    return true;
  }

  /** Swaps every row for another album's. This can be undone too. */
  replaceBook(label: string, next: Book, mode: Meta['mode']): Promise<unknown> {
    const changes: Change[] = [];
    for (const t of tableNames) {
      const rows = next[t] as Map<string, Tables[TableName]>;
      for (const id of this.state.book[t].keys()) if (!rows.has(id)) changes.push({ t, id, row: null } as Change);
      for (const [id, row] of rows) changes.push({ t, id, row } as Change);
    }
    return this.commit(label, changes, { mode });
  }

  startEmpty = () => this.replaceBook('Started an empty album', bookFrom(starterRows()), 'own');
  openSample = () => this.replaceBook('Opened the sample album', makeSample(this.state.today), 'sample');

  /** Rows from the server. Ones still waiting to be sent win over them. */
  async receive(rows: Partial<Record<TableName, { id: string; deleted?: true }[]>>, since: number | null): Promise<void> {
    const changes: Change[] = [];
    for (const t of tableNames)
      for (const row of rows[t] ?? [])
        if (!this.outbox.has(`${t}/${row.id}`)) changes.push({ t, id: row.id, row: row.deleted ? null : row } as unknown as Change);
    if (since !== null) this.meta = { ...this.meta, since };
    if (changes.length) {
      this.apply(changes, false);
      this.set({});
    }
    const { shelf, meta } = this;
    this.writing = this.writing.then(() => shelf.write({ changes, meta }));
    await this.writing;
    if (changes.length) this.onSaved();
  }

  /** Forgets queued rows the server has, unless they changed again since. */
  async sent(rows: [string, number][], since: number | null): Promise<void> {
    const gone: string[] = [];
    for (const [key, at] of rows) if (this.outbox.get(key) === at) { this.outbox.delete(key); gone.push(key); }
    if (since !== null) this.meta = { ...this.meta, since };
    const { shelf, meta } = this;
    this.writing = this.writing.then(() => shelf.write({ sent: gone, meta }));
    await this.writing;
  }

  async setMeta(patch: Partial<Meta>): Promise<void> {
    this.meta = { ...this.meta, ...patch };
    const { shelf, meta } = this;
    this.writing = this.writing.then(() => shelf.write({ meta }));
    await this.writing;
  }

  /** Waits until everything so far is on the shelf. */
  settled = () => this.writing;
}

/** Queues every row of an album, for its first trip to the server. */
export function wholeOutbox(book: Book): Outbox {
  const outbox: Outbox = new Map();
  for (const t of tableNames) for (const row of book[t].values()) outbox.set(`${t}/${row.id}`, row.updatedAt);
  return outbox;
}

export { newId };
