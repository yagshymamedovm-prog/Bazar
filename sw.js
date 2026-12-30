// Sarga Service Worker v2 — Anlık Güncelleme (Network-First Kod) + Hızlı Medya & Harita Önbelleği
const SHELL_CACHE = 'sarga-shell-v2';
const MEDIA_CACHE = 'sarga-media-v2';
const TILE_CACHE  = 'sarga-tiles-v1';
const MAX_TILES   = 280;

const PRECACHE_URLS = [
  './',
  './index.html'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  const keep = new Set([SHELL_CACHE, MEDIA_CACHE, TILE_CACHE]);
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => !keep.has(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'CLEAR_ALL_CACHES') {
    event.waitUntil(
      caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k))))
    );
  }
});

async function trimCache(cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxItems) {
    await Promise.all(keys.slice(0, keys.length - maxItems).map(k => cache.delete(k)));
  }
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 1) Canlı Supabase API & Nominatim adres çevirisi: Her zaman doğrudan ağdan
  if (url.hostname.includes('supabase.co') || url.hostname.includes('nominatim.openstreetmap.org')) {
    return;
  }

  // 2) Harita kareleri (CARTO & OSM): Cache-First (2. açılışta 0 KB ile anında gelir)
  if (url.hostname.includes('basemaps.cartocdn.com') || url.hostname.includes('tile.openstreetmap.org')) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async cache => {
        const hit = await cache.match(req);
        if (hit) return hit;
        try {
          const res = await fetch(req);
          if (res && (res.ok || res.type === 'opaque')) {
            cache.put(req, res.clone());
            trimCache(TILE_CACHE, MAX_TILES);
          }
          return res;
        } catch {
          return new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  // 3) HTML, JS, CSS, JSON: Network-First (cache: 'no-store') -> Repoya her yeni push anında gelir
  const isSameOrigin = url.origin === self.location.origin;
  const isAppCode =
    req.mode === 'navigate' ||
    (isSameOrigin && (
      url.pathname === '/' ||
      url.pathname.endsWith('/') ||
      /\.(html|js|css|json)(\?|$)/i.test(url.pathname)
    ));

  if (isAppCode) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async cache => {
        try {
          const freshReq = new Request(req, { cache: 'no-store' });
          const res = await fetch(freshReq);
          if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
          return res;
        } catch {
          const cached = await cache.match(req);
          if (cached) return cached;
          if (req.mode === 'navigate') {
            return (await cache.match('./index.html')) || (await cache.match('./')) || new Response('Çevrimdışı', { status: 503 });
          }
          return new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  // 4) Görseller, CDN kütüphaneleri ve Fontlar: Hızlı önbellek + arka planda sessiz yenileme
  const isAsset =
    /\.(webp|png|jpe?g|gif|svg|ico|woff2?)(\?|$)/i.test(url.pathname) ||
    url.hostname.includes('cdn.jsdelivr.net') ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com');

  if (isAsset) {
    event.respondWith(
      caches.open(MEDIA_CACHE).then(async cache => {
        const hit = await cache.match(req);
        const netPromise = fetch(req).then(res => {
          if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {});
          return res;
        }).catch(() => hit || new Response('', { status: 504 }));
        return hit || netPromise;
      })
    );
  }
});
