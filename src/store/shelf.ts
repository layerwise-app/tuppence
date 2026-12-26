import { emptyBook, tableNames, type Book, type Change, type TableName, type Tables } from '~/lib/model';

export type Meta = {
  /** Names this browser's album, so it can move into 1 account once. */
  bookId: string;
  mode: 'sample' | 'own' | 'account';
  /** The day the sample was built for, and whether it was touched since. */
  sampleDay: string;
  edited: boolean;
  /** The last change number this browser has from the server. */
  since: number;
  /** The browser album that is still moving into this account. */
  moving: string | null;
};

export const freshMeta = (mode: Meta['mode']): Meta => ({
  bookId: crypto.randomUUID(), mode, sampleDay: '', edited: false, since: 0, moving: null
});

/** Row key (`table/id`) → when it changed. These rows wait for the server. */
export type Outbox = Map<string, number>;

export type Write = {
  changes?: Change[];
  queue?: Iterable<[string, number]>;
  sent?: Iterable<string>;
  meta?: Meta;
};

/** Where 1 album is kept in this browser. */
export interface Shelf {
  load(): Promise<{ book: Book; outbox: Outbox; meta: Meta | null }>;
  write(write: Write): Promise<void>;
  /** Swaps the whole album in 1 step, so a closed tab can't leave half. */
  replace(book: Book, meta: Meta, outbox: Outbox): Promise<void>;
  erase(): Promise<void>;
}

/** For tests, and for browsers that block storage. */
export class MemoryShelf implements Shelf {
  book = emptyBook();
  outbox: Outbox = new Map();
  meta: Meta | null = null;

  async load() {
    const book = Object.fromEntries(tableNames.map((t) => [t, new Map(this.book[t] as Map<string, never>)])) as unknown as Book;
    return { book, outbox: new Map(this.outbox), meta: this.meta && { ...this.meta } };
  }
  async write({ changes = [], queue = [], sent = [], meta }: Write) {
    for (const change of changes) {
      const table = this.book[change.t] as Map<string, Tables[TableName]>;
      if (change.row) table.set(change.id, change.row);
      else table.delete(change.id);
    }
    for (const [key, at] of queue) this.outbox.set(key, at);
    for (const key of sent) this.outbox.delete(key);
    if (meta) this.meta = { ...meta };
  }
  async replace(book: Book, meta: Meta, outbox: Outbox) {
    this.book = Object.fromEntries(tableNames.map((t) => [t, new Map(book[t] as Map<string, never>)])) as unknown as Book;
    this.meta = { ...meta };
    this.outbox = new Map(outbox);
  }
  async erase() {
    this.book = emptyBook();
    this.outbox = new Map();
    this.meta = null;
  }
}

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
const finished = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });

const STORES = [...tableNames, 'outbox', 'meta'];

export class BrowserShelf implements Shelf {
  private opened: Promise<IDBDatabase> | null = null;
  constructor(readonly name: string) {}

  private open(): Promise<IDBDatabase> {
    return (this.opened ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(this.name, 1);
      request.onupgradeneeded = () => {
        for (const store of STORES)
          if (store === 'outbox' || store === 'meta') request.result.createObjectStore(store);
          else request.result.createObjectStore(store, { keyPath: 'id' });
      };
      request.onsuccess = () => {
        const database = request.result;
        // Another tab may erase this album. Let go so it can.
        database.onversionchange = () => { database.close(); this.opened = null; };
        resolve(database);
      };
      request.onerror = () => reject(request.error);
    }));
  }

  async load() {
    const tx = (await this.open()).transaction(STORES, 'readonly');
    const [meta, keys, times, ...tables] = await Promise.all([
      done(tx.objectStore('meta').get('meta') as IDBRequest<Meta | undefined>),
      done(tx.objectStore('outbox').getAllKeys()),
      done(tx.objectStore('outbox').getAll() as IDBRequest<number[]>),
      ...tableNames.map((t) => done(tx.objectStore(t).getAll() as IDBRequest<Tables[TableName][]>))
    ]);
    const book = Object.fromEntries(tableNames.map((t, i) => [t, new Map(tables[i]!.map((row) => [row.id, row]))])) as unknown as Book;
    return { book, meta: meta ?? null, outbox: new Map(keys.map((k, i) => [String(k), times[i]!])) };
  }

  async write({ changes = [], queue = [], sent = [], meta }: Write) {
    const tx = (await this.open()).transaction(STORES, 'readwrite', { durability: 'relaxed' });
    for (const change of changes) {
      const store = tx.objectStore(change.t);
      if (change.row) store.put(change.row);
      else store.delete(change.id);
    }
    const outbox = tx.objectStore('outbox');
    for (const [key, at] of queue) outbox.put(at, key);
    for (const key of sent) outbox.delete(key);
    if (meta) tx.objectStore('meta').put(meta, 'meta');
    await finished(tx);
  }

  async replace(book: Book, meta: Meta, queue: Outbox) {
    const tx = (await this.open()).transaction(STORES, 'readwrite');
    for (const store of STORES) tx.objectStore(store).clear();
    for (const t of tableNames) {
      const store = tx.objectStore(t);
      for (const row of book[t].values()) store.put(row);
    }
    for (const [key, at] of queue) tx.objectStore('outbox').put(at, key);
    tx.objectStore('meta').put(meta, 'meta');
    await finished(tx);
  }

  async erase() {
    (await this.open()).close();
    this.opened = null;
    await done(indexedDB.deleteDatabase(this.name));
  }
}
