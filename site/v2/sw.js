// Zastępca starego Service Workera v2 spod /v2/ (PLAN.md 9.1, C3). Przeglądarka, która
// sprawdzi aktualizację /v2/sw.js, dostaje ten plik: przejmuje od razu, kasuje precache
// zakresu /v2/, wyrejestrowuje się i przenosi otwarte okna do katalogu głównego, gdzie
// działa już v2 ze swoim Service Workerem.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  const scope = self.registration.scope;
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.endsWith(scope)).map((k) => caches.delete(k)));
    await self.registration.unregister();
    const windows = await self.clients.matchAll({ type: 'window' });
    await Promise.all(windows.map((w) => {
      const url = new URL(w.url);
      return w.navigate(new URL('../' + url.search + (url.hash || '#/today'), scope).href).catch(() => null);
    }));
  })());
});
