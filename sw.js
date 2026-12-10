// App-shell cache only. Food APIs (OpenFoodFacts/USDA) always hit network.
const CACHE = 'fuelhybrid-v12';
const SHELL = ['./', './index.html', './styles.css', './app.js', './seed-foods.js', './manifest.webmanifest', './icon-512.png', './icon-192.png', './apple-touch-icon.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return; // let OFF/USDA go to network
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }))
  );
});
