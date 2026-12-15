// Zastępca starego Service Workera v2 spod /v2/ (PLAN.md 9.1, C3). Przeglądarka, która
// sprawdzi aktualizację /v2/sw.js, dostaje ten plik: przejmuje od razu, kasuje precache
// zakresu /v2/ i wyrejestrowuje się. Okien nie przenosi: /v2/ podaje aplikację na miejscu
// (v2/dist/v2/index.html, tools/shell-copies.ts), a od następnego otwarcia stronami pod
// /v2/ zarządza Service Worker z katalogu głównego. Przeniesienie okna poza zakres
// zainstalowanej aplikacji pokazywało pasek przeglądarki u góry.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  const scope = self.registration.scope;
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.endsWith(scope)).map((k) => caches.delete(k)));
    await self.registration.unregister();
  })());
});
