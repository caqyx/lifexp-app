// Zastępca Service Workera v1 spod /v1/ (PLAN.md 9.1, rel-4: v1 zamknięte). Przeglądarka,
// która sprawdzi aktualizację /v1/sw.js, dostaje ten plik: przejmuje od razu, kasuje cache
// v1 i wyrejestrowuje się. Pod starymi adresami jest powłoka v2 na miejscu
// (v2/tools/shell-copies.ts), a stronami zajmuje się Service Worker z katalogu głównego.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('lifexp-v1-shell-')).map((k) => caches.delete(k)));
    await self.registration.unregister();
  })());
});
