const CACHE_NAME = 'rehab-listen-pwa-v5';
const CORE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './catalog.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_URLS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // CRITICAL FOR iOS SAFARI:
  // Never intercept media files or Range requests in the Service Worker!
  // Let iOS AVFoundation fetch ./clips/s*.m4a natively via HTTPS Range requests.
  // Offline playback is handled transparently by the player via CacheStorage fallback.
  if (req.headers.has('range') || /\.(m4a|mp3|mp4|webm)$/i.test(url.pathname)) {
    return;
  }

  // HTML / JSON / Icons: network-first (so updates appear automatically), fallback to cache offline
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const net = await fetch(req);
      if (net && net.ok) cache.put(url.href, net.clone());
      return net;
    } catch {
      const cached = await cache.match(url.href, { ignoreSearch: true }) ||
                     await cache.match('./index.html');
      return cached || new Response('离线状态下请先联网缓存本课程', { status: 503 });
    }
  })());
});
