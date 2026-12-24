/* v1's worker, the parts its retirement depends on: its cache, HTML from the network first,
   other files from its cache first, and waiting until the page says SKIP_WAITING. */
const CACHE = new URL(self.registration.scope).pathname === '/v1/' ? 'lifexp-v1-shell-v1' : 'lifexp-shell-v58';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['app.html', 'manifest.json'])));
});
self.addEventListener('message', (e) => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const keep = (resp) => { const copy = resp.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return resp; };
  const isHTML = url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  e.respondWith(isHTML
    ? fetch(e.request, { cache: 'no-store' }).then(keep).catch(() => caches.match(e.request))
    : caches.match(e.request).then((hit) => hit || fetch(e.request).then(keep)));
});
