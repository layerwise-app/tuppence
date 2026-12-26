// Keeps the app itself on the device, so an offline visit still opens the album.
// It stores pages, scripts, styles, and fonts. It never stores account answers:
// the album's data lives in IndexedDB, where the app puts it.
const CACHE = 'tuppence-app-2';
const PAGES = ['/', '/album', '/transactions', '/months', '/import', '/settings', '/sign-in', '/sign-up', '/forgot-password'];
const FILES = ['/logo.svg', '/logo.png', '/favicon.ico', '/site.webmanifest'];

/** Saves a page and everything its files point to. */
async function keep(cache, seen, path) {
  if (seen.has(path)) return;
  seen.add(path);
  const isAsset = path.startsWith('/assets/');
  let response = isAsset ? await cache.match(path) : undefined;
  if (!response) {
    response = await fetch(path, { credentials: isAsset ? 'same-origin' : 'omit' });
    if (!response.ok) return;
    await cache.put(path, response.clone());
  }
  if (!/html|javascript|css/.test(response.headers.get('content-type') ?? '')) return;
  const text = await response.text();
  const found = new Set();
  for (const [, name] of text.matchAll(/(?:\/?assets\/|["'(]\.\/)([\w.-]+\.(?:js|css|woff2))/g)) found.add(`/assets/${name}`);
  await Promise.all([...found].map((next) => keep(cache, seen, next).catch(() => {})));
}

async function keepAll() {
  const cache = await caches.open(CACHE);
  const seen = new Set();
  await Promise.all([...PAGES, ...FILES].map((path) => keep(cache, seen, path).catch(() => {})));
  // Drop files of older versions, but only after a complete pass.
  if (seen.size > PAGES.length + FILES.length)
    for (const request of await cache.keys()) if (!seen.has(new URL(request.url).pathname)) await cache.delete(request);
}

self.addEventListener('install', (event) => event.waitUntil(keepAll().then(() => self.skipWaiting())));
self.addEventListener('activate', (event) =>
  event.waitUntil(
    caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('tuppence-app') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())
  )
);

let refreshed = 0;

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(url.pathname, { ignoreVary: true })) ?? (await caches.match('/', { ignoreVary: true })) ?? Response.error())
    );
    // A new version may be out: refresh the kept copy at most every 10 minutes.
    if (navigator.onLine && Date.now() - refreshed > 600_000) {
      refreshed = Date.now();
      event.waitUntil(keepAll().catch(() => {}));
    }
    return;
  }
  if (url.pathname.startsWith('/assets/') || FILES.includes(url.pathname))
    event.respondWith(caches.match(url.pathname, { ignoreVary: true }).then((kept) => kept ?? fetch(request)));
});
