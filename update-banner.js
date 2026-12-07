// Pasek „Dostępna nowa wersja LifeXP — Odśwież” (docs/v2/PLAN.md 9.1, C2; decyzja
// właściciela 2026-12-03). Zastępuje „zamknij aplikację dwa razy”: sw.js instaluje nową
// wersję w tle i czeka (bez skipWaiting), a ta strona pokazuje u góry pasek. Aplikacja
// działa dalej pod nim; przeładowanie jest WYŁĄCZNIE po dotknięciu „Odśwież” (nic
// wpisanego nie ginie samo). „Później” chowa pasek do następnego uruchomienia.
//
// Zwykły skrypt (nie moduł), bez Firebase i bez i18next, więc działa na każdej stronie
// v1 (index, app, verify, parent) i w testach bez sieci. Nowy plik, a nie część core.js:
// strona z nowym HTML-em pod STARYM Service Workerem dostaje stare moduły z jego cache
// (cache-first), a tego pliku stary SW nie zna, więc przychodzi z sieci.
(function () {
  if (!('serviceWorker' in navigator)) return;

  var TEXT = {
    pl: { message: 'Dostępna nowa wersja LifeXP', reload: 'Odśwież', later: 'Później' },
    en: { message: 'A new version of LifeXP is available', reload: 'Refresh', later: 'Later' },
  };
  // Jak często strona wracająca na ekran pyta o nowy sw.js (przeglądarka sama sprawdza
  // go tylko przy nawigacji, a v1 przełącza ekrany bez nawigacji).
  var CHECK_EVERY_MS = 5 * 60 * 1000;
  // Ile czekamy, aż nowy SW przejmie stronę, zanim przeładujemy i tak.
  var TAKE_OVER_MS = 4000;

  var registration = null;
  var banner = null;
  var dismissed = false;

  function lang() {
    var l = window.i18next && window.i18next.language;
    if (!l) {
      try { l = localStorage.getItem('lifexp-lang'); } catch (e) { l = null; }
    }
    return l === 'en' ? 'en' : 'pl';
  }

  function applyUpdate() {
    var waiting = registration && registration.waiting;
    if (!waiting) { location.reload(); return; }
    var reloading = false;
    function reload() {
      if (reloading) return;
      reloading = true;
      location.reload();
    }
    navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true });
    waiting.postMessage({ type: 'SKIP_WAITING' });
    setTimeout(reload, TAKE_OVER_MS);
  }

  function hide() {
    dismissed = true;
    if (!banner) return;
    var el = banner;
    banner = null;
    el.classList.add('update-banner--leaving');
    setTimeout(function () { el.remove(); }, 200);
  }

  function show() {
    if (banner || dismissed || !document.body) return;
    var t = TEXT[lang()];
    banner = document.createElement('section');
    banner.className = 'update-banner';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-label', t.message);
    var text = document.createElement('p');
    text.className = 'update-banner__text';
    text.textContent = t.message;
    var later = document.createElement('button');
    later.type = 'button';
    later.className = 'update-banner__later';
    later.textContent = t.later;
    later.addEventListener('click', hide);
    var reload = document.createElement('button');
    reload.type = 'button';
    reload.className = 'update-banner__reload';
    reload.textContent = t.reload;
    reload.addEventListener('click', applyUpdate);
    var actions = document.createElement('div');
    actions.className = 'update-banner__actions';
    actions.append(later, reload);
    banner.append(text, actions);
    document.body.appendChild(banner);
  }

  function watch(reg) {
    registration = reg;
    // Czekający SW pod stroną, którą już ktoś kontroluje = nowe wdrożenie. Pierwsza
    // instalacja (bez kontrolera) przejmuje stronę od razu i nie ma o co pytać.
    if (reg.waiting && navigator.serviceWorker.controller) show();
    reg.addEventListener('updatefound', function () {
      var worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', function () {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) show();
      });
    });
  }

  var lastCheck = 0;
  function check() {
    if (!registration || document.visibilityState !== 'visible' || Date.now() - lastCheck < CHECK_EVERY_MS) return;
    lastCheck = Date.now();
    registration.update().catch(function () {});
  }

  navigator.serviceWorker.getRegistration().then(function (reg) {
    if (reg) watch(reg);
    else navigator.serviceWorker.ready.then(watch);
  }).catch(function () {});
  document.addEventListener('visibilitychange', check);
  setInterval(check, CHECK_EVERY_MS);
})();
