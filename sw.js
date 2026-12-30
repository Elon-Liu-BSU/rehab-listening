const CACHE_NAME = 'rehab-listen-pwa-v3';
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

// Handle Range requests from CacheStorage so iOS Safari <audio> works 100% offline with seeking!
async function serveWithRange(request, cachedResponse) {
  const rangeHeader = request.headers.get('Range');
  if (!rangeHeader) return cachedResponse;

  const buf = await cachedResponse.arrayBuffer();
  const total = buf.byteLength;
  const m = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
  if (!m) return cachedResponse;

  const start = m[1] ? parseInt(m[1], 10) : 0;
  const end = m[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
  if (start > end || start >= total) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${total}` }
    });
  }

  const sliced = buf.slice(start, end + 1);
  const headers = new Headers(cachedResponse.headers);
  headers.set('Content-Range', `bytes ${start}-${end}/${total}`);
  headers.set('Content-Length', String(sliced.byteLength));
  headers.set('Accept-Ranges', 'bytes');

  return new Response(sliced, {
    status: 206,
    statusText: 'Partial Content',
    headers
  });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Audio: fetch full Response cleanly (player converts to in-memory Blob URL for instant iOS seeking!)
  // Video: support Range slicing if cached
  if (/\.(m4a|mp3)$/i.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(url.href, { ignoreSearch: true });
      if (cached) return req.headers.get('Range') ? serveWithRange(req, cached) : cached;
      const net = await fetch(req);
      if (net && net.status === 200) cache.put(url.href, net.clone());
      return net;
    })());
    return;
  }
  if (/\.(mp4|webm)$/i.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(url.href, { ignoreSearch: true });
      if (cached) return serveWithRange(req, cached);
      return fetch(req);
    })());
    return;
  }

  // HTML / JSON: network-first (so updates appear automatically), fallback to cache offline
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
