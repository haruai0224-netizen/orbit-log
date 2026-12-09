// Orbit Log app shell. Bump VERSION when shipped files change.
const VERSION = 'orbit-log-v4';
const SCOPE = self.registration.scope;
const INDEX = new URL('index.html', SCOPE).href;
const SHELL = [
  './', 'index.html', 'app.js', 'styles.css', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'
].map(path => new URL(path, SCOPE).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION)
    .then(cache => cache.addAll(SHELL))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys
      .filter(key => /^orbit-log-v\d+$/.test(key) && key !== VERSION)
      .map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return;
  const url = new URL(request.url);
  const code = request.mode === 'navigate' || /\.(?:html|js|css|webmanifest)$/.test(url.pathname);

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const key = request.mode === 'navigate' ? INDEX : request;
    if (!code) {
      const cached = await cache.match(key);
      if (cached) return cached;
    }
    try {
      const response = await fetch(request);
      if (response.ok) {
        // A full browser cache must not prevent an online page from opening.
        try { await cache.put(key, response.clone()); } catch (error) {}
        return response;
      }
      return await cache.match(key) || response;
    } catch (error) {
      const cached = await cache.match(key);
      if (cached) return cached;
      return new Response('オフラインです。接続後にもう一度開いてください。', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
