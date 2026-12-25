// CACHE and FILES are injected at build time. Only public build artifacts are stored.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((store) =>
        store.addAll(
          FILES.map((path) => new Request(path, { cache: 'reload' }))
        )
      )
      // A newly built menu must be available on refresh, even with other tabs open.
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // A tab running the preceding build can still need one of its lazy chunks.
      const previous = (await caches.keys()).filter(
        (key) => key.startsWith('snackit-static-') && key !== CACHE
      );
      for (const key of previous.slice(0, -1)) await caches.delete(key);
      await self.clients.claim();
    })()
  );
});
self.addEventListener('fetch', (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    url.origin !== location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/__/')
  )
    return;
  const path = request.mode === 'navigate' ? '/index.html' : url.pathname;
  if (!FILES.includes(path)) {
    if (url.pathname.startsWith('/assets/')) {
      event.respondWith(
        (async () => {
          for (const key of await caches.keys()) {
            if (!key.startsWith('snackit-static-') || key === CACHE) continue;
            const asset = await caches.match(request, { cacheName: key });
            if (asset) return asset;
          }
          return fetch(request);
        })()
      );
    }
    return;
  }
  event.respondWith(
    caches
      .open(CACHE)
      .then(async (store) => (await store.match(path)) || fetch(request))
  );
});
