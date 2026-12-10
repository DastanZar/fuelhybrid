// App-shell cache only. Food APIs (OpenFoodFacts/USDA) always hit network.
// v13 fix: delete stale caches on activate + match ONLY the current cache.
// (v≤12 bug: caches.match() searched every cache, so the oldest shell won forever
// and installed PWAs never updated — found 2026-12-11 by user report.)
const CACHE = 'fuelhybrid-v13';
const SHELL = ['./', './index.html', './styles.css', './app.js', './seed-foods.js', './manifest.webmanifest', './icon-512.png', './icon-192.png', './apple-touch-icon.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const network = fetch(e.request).then((res) => {
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    }).catch(() => hit);
    return hit || network; // stale-while-revalidate within current cache only
  })());
});
