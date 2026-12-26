import { Link, useRouterState } from '@tanstack/react-router';
import { useTheme } from 'next-themes';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { plural } from '~/lib/dates';
import type { SyncState } from '~/store/album';
import { Client, ClientContext, useAlbum, useClient } from '~/store/client';
import { cn } from '~/lib/utils';
import { Logo } from './Logo';
import { BehindProvider } from './ui';

const TABS = [
  { to: '/', label: 'Home' },
  { to: '/album', label: 'Album' },
  { to: '/transactions', label: 'Transactions', short: 'Payments' },
  { to: '/months', label: 'Months' },
  { to: '/import', label: 'Import' }
] as const;

export function ClientProvider({ children }: { children: ReactNode }) {
  const [client] = useState(() => new Client());
  useEffect(() => {
    void client.start().catch(() => client.album.set({ failed: true }));
    if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, [client]);
  return (
    <ClientContext.Provider value={client}>
      <BehindProvider>{children}</BehindProvider>
      <Notices client={client} />
    </ClientContext.Provider>
  );
}

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** Says what changed with a way back, and listens for the undo keys. */
function Notices({ client }: { client: Client }) {
  useEffect(() => {
    const { album } = client;
    const off = album.onNotice(({ label, undo }) => {
      toast(label, { id: 'change', duration: undo ? 6000 : 2500, action: undo ? { label: 'Undo', onClick: () => album.undo() } : undefined });
    });
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || typing(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === 'z' ? (event.shiftKey ? album.redo() : album.undo()) : key === 'y' && album.redo()) event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => { off(); window.removeEventListener('keydown', onKey); };
  }, [client]);
  return null;
}

function syncWords(sync: SyncState, keeps: boolean): string {
  if (!keeps) return "This browser won't keep data. Export before you close it.";
  switch (sync.status) {
    case 'browser': return 'Kept in this browser only';
    case 'saved': return 'Saved to your account';
    case 'saving': return sync.waiting ? `Saving ${plural(sync.waiting, 'change')}` : 'Saving';
    case 'offline': return sync.waiting ? `Offline. ${plural(sync.waiting, 'change')} will save later` : 'Offline. Showing the last data';
    case 'signed-out': return 'Sign in again to save';
    case 'problem': return sync.message;
  }
}

export function useHidden(): [boolean, () => void] {
  const [hidden, setHidden] = useState(false);
  useEffect(() => setHidden(document.documentElement.hasAttribute('data-hide')), []);
  return [hidden, () => {
    const next = !hidden;
    document.documentElement.toggleAttribute('data-hide', next);
    try { localStorage.setItem('tuppence:hide', next ? '1' : ''); } catch { /* Storage is blocked. */ }
    setHidden(next);
  }];
}

/** The frame around every page: tabs, the album leaf, and the footer. */
export function Shell({ children, skeleton }: { children: ReactNode; skeleton?: ReactNode }) {
  const { ready: opened, filling, failed, mode, sync, canUndo, canRedo, album } = useAlbum();
  const ready = opened && !filling;
  const stuck = opened && filling && (sync.status === 'offline' || sync.status === 'signed-out');
  const client = useClient();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [hidden, toggleHidden] = useHidden();
  const main = useRef<HTMLElement>(null);
  return (
    <div className='desk'>
      <a className='skip' href='#main'>Skip to the page</a>
      <div className='top'>
        <Link to='/' className='wordmark'><Logo size={34} /><span>Tuppence</span></Link>
        <div className='tools'>
          <button type='button' className='btn btn-quiet' disabled={!canUndo} onClick={() => album.undo()} title='Undo (Ctrl or Command and Z)'>Undo</button>
          <button type='button' className='btn btn-quiet tools-redo' disabled={!canRedo} onClick={() => album.redo()}>Redo</button>
          <button type='button' className='btn btn-quiet' aria-pressed={hidden} aria-label={hidden ? 'Show amounts' : 'Hide amounts'} onClick={toggleHidden}>{hidden ? 'Show' : 'Hide'}<span className='long'> amounts</span></button>
          <Link to='/settings' className='btn btn-quiet' activeProps={{ 'aria-current': 'page' }}>Settings</Link>
        </div>
      </div>
      <nav className='tabs' aria-label='Pages'>
        {TABS.map((tab) => (
          <Link key={tab.to} to={tab.to} className='tab' activeOptions={{ exact: true }} aria-current={path === tab.to ? 'page' : undefined}>
            <span className={cn('short' in tab && 'long')}>{tab.label}</span>
            {'short' in tab ? <span className='short'>{tab.short}</span> : null}
          </Link>
        ))}
      </nav>
      <div className='leaf'>
        <main id='main' ref={main} className='leaf-inner' tabIndex={-1}>
          {failed ? (
            <div className='banner banner-alarm' role='alert'>
              <p>Your last change couldn't be saved in this browser. It may be out of space. Export your album in Settings before you close this page.</p>
              <Link to='/settings' className='btn'>Open Settings</Link>
            </div>
          ) : null}
          {ready && mode === 'sample' ? <SampleBanner home={path === '/'} /> : null}
          {ready ? children : stuck ? <NotHere signedOut={sync.status === 'signed-out'} retry={() => void client.syncNow()} /> : (skeleton ?? <Waiting />)}
        </main>
      </div>
      <Footer>
        <p className='sync' role='status'>
          <span className={cn('sync-dot', `sync-${sync.status}`)} aria-hidden />
          {ready || stuck ? syncWords(sync, client.keeps) : 'Opening your album'}
          {ready && sync.status === 'browser' && client.keeps ? <>. <Link to='/sign-up'>Sign up to sync it</Link></> : null}
          {sync.status === 'signed-out' ? <>. <Link to='/sign-in'>Sign in</Link></> : null}
        </p>
      </Footer>
    </div>
  );
}

/** Said in full on Home, and in 1 line on the other pages and on phones. */
function SampleBanner({ home }: { home: boolean }) {
  const { album, book } = useAlbum();
  const owner = book.settings.get('settings')?.ownerName;
  return (
    <div className={cn('banner banner-sample', !home && 'banner-slim')}>
      <p className='sample-short'>A made-up sample, kept in this browser.</p>
      <p className='sample-full'>You are looking at the sample album of {owner || 'Noor Whitfield'}, a made-up physical therapist in Asheville. Change anything you like. It stays in this browser.</p>
      <button type='button' className='btn' onClick={() => void album.startEmpty()}>Start with my own</button>
    </div>
  );
}

/** A new device without a connection has nothing to show yet. */
function NotHere({ signedOut, retry }: { signedOut: boolean; retry: () => void }) {
  return (
    <>
      <h1 className='modal-title'>Your album isn't here yet</h1>
      <p className='lede'>{signedOut ? 'Sign in again to bring it to this device.' : "It is safe in your account, but this device couldn't fetch it. Check your connection."}</p>
      <div className='row-actions'>{signedOut ? <Link to='/sign-in' className='btn btn-primary'>Sign in</Link> : <button type='button' className='btn btn-primary' onClick={retry}>Try again</button>}</div>
    </>
  );
}

/** Empty mounts while the album opens. */
function Waiting() {
  return (
    <div className='waiting' aria-busy='true'>
      <p className='sr-only'>Opening your album</p>
      <div className='wait-line' style={{ width: '46%', height: 34 }} />
      <div className='wait-line' style={{ width: '70%' }} />
      <div className='wait-mounts'>{Array.from({ length: 6 }, (_, i) => <span key={i} style={{ width: 150 - i * 11, height: 182 - i * 13 }} />)}</div>
    </div>
  );
}

export function Footer({ children }: { children?: ReactNode }) {
  return (
    <footer className='foot'>
      {children}
      <ThemeSwitch />
      <a className='badge' href='https://layerwise.app' target='_blank' rel='noopener noreferrer'>
        <img className='badge-light' src='https://layerwise.app/powered-by.png' alt='Powered by Layerwise' width={174} height={28} loading='lazy' />
        <img className='badge-dark' src='https://layerwise.app/powered-by-dark.png' alt='Powered by Layerwise' width={174} height={28} loading='lazy' />
      </a>
    </footer>
  );
}

const THEMES = [['light', 'Day'], ['dark', 'Lamp'], ['system', 'Auto']] as const;

export function ThemeSwitch() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <div className='choices' role='group' aria-label='Light'>
      {THEMES.map(([value, label]) => (
        <button key={value} type='button' aria-pressed={mounted && theme === value} onClick={() => setTheme(value)}>{label}</button>
      ))}
    </div>
  );
}
