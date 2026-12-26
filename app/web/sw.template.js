// Sizeup in the browser, offline (S28): every file of the app is kept on the phone when this
// version is installed, and served from there first. VERSION and FILES are filled in by build.sh.
// The test area's map files are not in this list: the app copies them into its own storage
// the first time it uses them, as it does on the phone.
const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = `sizeup-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('sizeup-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return; // live data goes to the network as usual
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    // Any page address is the app.
    const hit = await c.match(r.mode === 'navigate' ? '/index.html' : r, { ignoreSearch: r.mode === 'navigate' });
    return hit ?? fetch(r);
  })());
});
