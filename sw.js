// sw.js — offline support and "update every time it opens".
//
// App files: served instantly from the cache, then re-fetched in the
// background. If anything changed, the page is told so it can offer a reload.
// No version number needs bumping when deploying.
//
// Map tiles: tiles you have viewed are kept (up to MAX_TILES) for offline use
// and re-fetched after a week. Nothing is downloaded in advance.
//
// eBird and place search are not touched here (the app caches eBird itself).

const SHELL_CACHE = 'shell-v1';
const TILE_CACHE = 'tiles-v1';
const MAX_TILES = 2500;
const TILE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const TILE_HOSTS = ['tile.openstreetmap.org', 'server.arcgisonline.com'];

const SHELL = [
  './',
  'index.html',
  'app.css',
  'app.js',
  'store.js',
  'ebird.js',
  'manifest.webmanifest',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/leaflet.css',
  'vendor/markercluster/leaflet.markercluster.js',
  'vendor/markercluster/MarkerCluster.css',
  'icons/favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = [SHELL_CACHE, TILE_CACHE];
    for (const key of await caches.keys()) if (!keep.includes(key)) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (url.pathname.endsWith('/sw.js')) return;
    event.respondWith(shell(event, url));
  } else if (TILE_HOSTS.includes(url.hostname)) {
    event.respondWith(tile(req));
  }
});

let notifyTimer;
function notifyUpdated() {
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(async () => {
    for (const client of await self.clients.matchAll({ type: 'window' })) client.postMessage({ type: 'app-updated' });
  }, 800);
}

async function sameBody(a, b) {
  try {
    const [x, y] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
    if (x.byteLength !== y.byteLength) return false;
    const u = new Uint8Array(x); const v = new Uint8Array(y);
    for (let i = 0; i < u.length; i++) if (u[i] !== v[i]) return false;
    return true;
  } catch {
    return true;
  }
}

async function shell(event, url) {
  const cache = await caches.open(SHELL_CACHE);
  const isNav = event.request.mode === 'navigate';
  // Ignore query strings; all navigations share the cached index page.
  const key = isNav ? new URL('./', self.location.href).href : url.origin + url.pathname;
  const cached = await cache.match(key);
  const cachedCopy = cached?.clone(); // the original is handed to the page

  const network = fetch(key, { cache: 'no-cache', credentials: 'same-origin' })
    .then(async (res) => {
      if (res.ok && res.type === 'basic') {
        if (cachedCopy && !(await sameBody(cachedCopy, res.clone()))) notifyUpdated();
        await cache.put(key, res.clone());
      }
      return res;
    })
    .catch(() => undefined);

  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  return (await network) || new Response('Offline and not cached yet.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
}

let putsSinceTrim = 0;
async function trimTiles(cache) {
  if (++putsSinceTrim < 50) return;
  putsSinceTrim = 0;
  const keys = await cache.keys();
  const excess = keys.length - MAX_TILES;
  for (let i = 0; i < excess; i++) await cache.delete(keys[i]);
}

async function tile(req) {
  const cache = await caches.open(TILE_CACHE);
  const cached = await cache.match(req.url);
  if (cached) {
    const age = Date.now() - Number(cached.headers.get('x-fetched-at') || 0);
    if (age < TILE_MAX_AGE) return cached;
  }
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'cors') {
      const body = await res.clone().blob();
      const stored = new Response(body, {
        status: 200,
        headers: { 'Content-Type': res.headers.get('Content-Type') || 'image/png', 'x-fetched-at': String(Date.now()) },
      });
      cache.put(req.url, stored).then(() => trimTiles(cache)).catch(() => {});
    }
    return res;
  } catch (err) {
    if (cached) return cached;
    throw err;
  }
}
