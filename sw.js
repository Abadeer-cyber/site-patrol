const scope = self.registration.scope;
const prefix = 'site-patrol:' + scope + ':';
const cacheName = prefix + '0.2.0';
const shell = new URL('index.html', scope).href;
const assets = ['index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']
  .map(path => new URL(path, scope).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    // Fetch a complete release before activation, bypassing the HTTP cache.
    await cache.addAll(assets.map(url => new Request(url, {cache: 'reload'})));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Only delete caches belonging to this installation path.
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const page = request.mode === 'navigate' &&
    (url.origin + url.pathname === scope || url.origin + url.pathname === shell);
  if (!page && !assets.includes(url.href)) return;

  // Handle launch from cache without a network attempt, including in airplane mode.
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(page ? shell : request)) || fetch(request);
  })());
});
