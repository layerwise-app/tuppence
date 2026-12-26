import { createContext, useContext, useSyncExternalStore } from 'react';
import { authClient } from '~/lib/auth-client';
import { getAuthSession } from '~/lib/auth.functions';
import { claimAlbum, finishAlbumClaim, pullChanges, pushChanges } from '~/lib/book.functions';
import { today } from '~/lib/dates';
import type { PullResult } from '~/server/book.server';
import { Album, type AlbumState } from './album';
import { BrowserShelf, MemoryShelf, type Shelf } from './shelf';
import { enterAccount, Sync, type Api } from './sync';

export type User = { id: string; name: string; email: string; emailVerified: boolean };

const USER_KEY = 'tuppence:user';
const BROWSER_SHELF = 'tuppence-browser';

const api: Api = {
  push: (input) => pushChanges({ data: input }),
  pull: async (input) => JSON.parse(await pullChanges({ data: input })) as PullResult,
  claim: (input) => claimAlbum({ data: input }),
  finish: (input) => finishAlbumClaim({ data: input })
};

const kept = {
  get: (): User | null => {
    try { return JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as User | null; } catch { return null; }
  },
  set: (user: User | null) => {
    try {
      if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
      else localStorage.removeItem(USER_KEY);
    } catch { /* Storage is blocked. */ }
  }
};

async function openShelf(name: string): Promise<Shelf> {
  const shelf = new BrowserShelf(name);
  try {
    await shelf.load();
    return shelf;
  } catch {
    return new MemoryShelf();
  }
}

/** Joins the album, the account, sync, and the browser's own events. */
export class Client {
  album = new Album(new MemoryShelf());
  user: User | null = null;
  /** False when the browser won't store anything, as in some private windows. */
  keeps = true;
  private sync: Sync | null = null;
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<() => void>();
  private started = false;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    const off = this.album.subscribe(listener);
    return () => { this.listeners.delete(listener); off(); };
  };
  private changed() { this.version++; for (const l of this.listeners) l(); }
  version = 0;

  async start() {
    if (this.started) return;
    this.started = true;
    this.user = kept.get();
    await this.openAlbum(this.user ? `tuppence-${this.user.id}` : BROWSER_SHELF);
    window.addEventListener('online', () => void this.sync?.run());
    window.addEventListener('offline', () => void this.sync?.run());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (today() !== this.album.state.today) this.album.set({ today: today() });
      this.sync?.soon(100);
    });
    await this.checkSession();
  }

  private async openAlbum(name: string) {
    this.sync?.stop();
    this.sync = null;
    this.channel?.close();
    const shelf = await openShelf(name);
    this.keeps = shelf instanceof BrowserShelf;
    this.album.shelf = shelf;
    this.album.set({ today: today(), failed: false, filling: false, ready: false, sync: this.user ? { status: 'saving', waiting: 0 } : { status: 'browser' } });
    await this.album.open();
    const { meta, outbox } = this.album;
    this.album.set({ filling: meta.mode === 'account' && meta.since === 0 && !meta.moving && !outbox.size });
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(name);
      this.channel = channel;
      this.album.onSaved = () => channel.postMessage('saved');
      channel.onmessage = () => void this.album.open().catch(() => {});
    }
    if (this.album.meta.mode === 'account') {
      const sync = new Sync(this.album, api, () => navigator.onLine);
      this.sync = sync;
      this.album.onQueued = () => {
        this.album.set({ sync: { status: navigator.onLine ? 'saving' : 'offline', waiting: this.album.outbox.size } });
        sync.soon();
      };
      // The browser's own copy is only cleared once the account has it all.
      sync.onMoved = async () => (await openShelf(BROWSER_SHELF)).erase();
      void sync.run();
    } else this.album.onQueued = () => {};
    this.changed();
  }

  /** Checks who is signed in. Offline, the last album stays open. */
  private async checkSession() {
    if (!navigator.onLine) return;
    try {
      const session = await getAuthSession();
      if (session) {
        const switched = session.user.id !== this.user?.id;
        this.user = session.user;
        kept.set(session.user);
        if (switched) await this.enter(session.user);
        else this.changed();
      } else if (this.user) this.album.set({ sync: { status: 'signed-out', waiting: this.album.outbox.size } });
    } catch { /* No connection. The next visit tries again. */ }
  }

  /** After signing up or in. A new account takes this browser's album along. */
  async enter(user: User): Promise<'moved' | 'opened'> {
    await this.album.settled();
    const [browser, mine] = await Promise.all([openShelf(BROWSER_SHELF), openShelf(`tuppence-${user.id}`)]);
    const result = await enterAccount(browser, mine, api);
    this.user = user;
    kept.set(user);
    await this.openAlbum(`tuppence-${user.id}`);
    return result;
  }

  async refreshUser() {
    const session = await getAuthSession();
    if (session) { this.user = session.user; kept.set(session.user); this.changed(); }
  }

  get waiting() { return this.album.outbox.size; }
  syncNow = () => this.sync?.run() ?? Promise.resolve();

  /** Signs out and takes the account's data off this browser. */
  async leave(options: { server?: boolean } = { server: true }) {
    if (options.server) await authClient.signOut();
    this.sync?.stop();
    const { user } = this;
    this.user = null;
    kept.set(null);
    const old = this.album.shelf;
    await this.openAlbum(BROWSER_SHELF);
    if (user) await old.erase().catch(() => {});
  }
}

export const ClientContext = createContext<Client | null>(null);

export function useClient(): Client {
  const client = useContext(ClientContext);
  if (!client) throw new Error('useClient needs a ClientContext');
  useSyncExternalStore(client.subscribe, () => client.version, () => 0);
  return client;
}

export function useAlbum(): AlbumState & { album: Album } {
  const client = useContext(ClientContext);
  if (!client) throw new Error('useAlbum needs a ClientContext');
  const state = useSyncExternalStore(client.album.subscribe, client.album.getState, client.album.getState);
  return { ...state, album: client.album };
}
