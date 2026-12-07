// sw.js: caches the app's own files so StepWise opens offline after the
// first visit. It never fetches or stores anything from other sites.
const CACHE = 'stepwise-v1';
const FILES = [
  './', './index.html', './css/style.css', './css/print.css',
  './js/app.js', './js/splitter.js', './js/estimate.js', './js/extract.js', './js/timer.js',
  './js/exporter.js', './js/store.js', './js/speech.js', './js/chime.js', './js/examples.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Network first so updates arrive; cache when offline.
  e.respondWith(fetch(e.request).then((res) => {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html'))));
});
