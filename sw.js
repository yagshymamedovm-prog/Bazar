// Sarga Service Worker — Hızlı Açılış, Çevrimdışı Önbellek ve Harita Karesi Saklama
const SHELL_CACHE = 'sarga-shell-v1';
const MEDIA_CACHE = 'sarga-media-v1';
const TILE_CACHE  = 'sarga-tiles-v1';
const MAX_TILES   = 280;

const PRECACHE_URLS = [
  './',
  './index.html',
  './burger-hero.webp'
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

  // 1) Canlı Supabase API & Nominatim adres çevirisi: Her zaman güncel ağdan
  if (url.hostname.includes('supabase.co') || url.hostname.includes('nominatim.openstreetmap.org')) {
    return;
  }

  // 2) CARTO harita kareleri: Cache-First (Mahalle haritası 2. açılışta 0 KB ile anında gelir)
  if (url.hostname.includes('basemaps.cartocdn.com')) {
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

  // 3) Görseller (.webp, .png, .jpg), CDN kütüphaneleri (Supabase JS, Leaflet) ve Fontlar: Cache-First
  const isAsset =
    /\.(webp|png|jpe?g|svg|woff2?)(\?|$)/i.test(url.pathname) ||
    url.hostname.includes('cdn.jsdelivr.net') ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com');

  if (isAsset) {
    event.respondWith(
      caches.open(MEDIA_CACHE).then(async cache => {
        const hit = await cache.match(req);
        if (hit) return hit;
        try {
          const res = await fetch(req);
          if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
          return res;
        } catch {
          return hit || new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  // 4) Ana sayfa (index.html): Stale-While-Revalidate (Anında önbellekten aç, arkada güncelle)
  if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html')) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async cache => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req).then(res => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        }).catch(() => cached);
        return cached || networkPromise;
      })
    );
  }
});
