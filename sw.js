// Offline cache for booth use: after one online load, the game and the leaderboard monitor run with no Wi-Fi.
const CACHE = 'scouted-v2';
const CORE = ['./', './index.html', './board.html', './manifest.webmanifest', './icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })));
      // Pull the hashed bundles referenced by both pages.
      for (const page of ['./index.html', './board.html']) {
        const html = await (await fetch(page, { cache: 'reload' })).text();
        const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);
        await cache.addAll(assets);
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Pages: network first, so a new deployment reaches booth devices; the cache is the offline fallback.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const res = await fetch(req);
          if (res.ok) event.waitUntil(cache.put(req, res.clone()));
          return res;
        } catch {
          return (await cache.match(req, { ignoreSearch: true })) ?? (await cache.match('./index.html')) ?? Response.error();
        }
      })(),
    );
    return;
  }
  // Hashed bundles and icons: cache first.
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok) event.waitUntil(cache.put(req, res.clone()));
        return res;
      } catch {
        return (await cache.match('./index.html')) ?? Response.error();
      }
    })(),
  );
});
