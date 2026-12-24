# LifeXP — wskazówki dla asystentów AI

LifeXP to PWA do zdobywania punktów za produktywność i obowiązki. Od cutoveru (PLAN.md 9.1, C3) v2 jest główną
wersją w katalogu głównym strony, a v1 zostaje pod `/v1/` jako zapasowa, na tych samych danych. Pełny plan
i decyzje: `docs/v2/PLAN.md` (stan: sekcja 9.1).

## Mapa repo

| Ścieżka | Co to |
|---|---|
| `v2/` | **v2 — produkcja**, w katalogu głównym strony (`/`, jej `sw.js` i `manifest.json`). Vite + TypeScript strict + Preact |
| `v1/` | **v1 — wersja zapasowa** pod `/v1/` (własny `sw.js`, scope `/v1/`). Vanilla ES modules, Firebase SDK 10.12.0 z CDN, bez build stepu |
| `site/` | `fps.html` → `v1/fps.html` i `v2/sw.js` (wycofuje stary SW spod `/v2/`). Stare adresy `app.html`, `verify.html`, `parent.html` i `/v2/` to kopie powłoki v2 z builda (`v2/tools/shell-copies.ts`), bez przekierowań |
| `functions/` | Nowy backend (Cloud Functions, codebase `lifexp-v2`) |
| `tests/` | Playwright: v1 pod `/v1/` (`app`, `fps-gameplay`), v1 na emulatorach Firebase (`emulator`), v2 na emulatorach (`v2`). Serwer testowy (`tests/support/static-server.js`) układa pliki jak strona na Pages |
| `scripts/` | Skrypty Node: składanie strony, inwentaryzacja danych, stare skrypty push/raportu |
| `docs/v2/` | Plan, benchmark UI (`RESEARCH.md`), zachowania v1 (`GOLDEN.md`), dane (`INVENTORY.md`), backup |

## Komendy

```bash
npm test                      # testy v1 (Playwright, bez sieci)
npm run test:emulator         # v1 na emulatorach Auth + Firestore (wymaga Javy 21)
npm run check --prefix v2     # v2: typecheck + lint architektury + testy jednostkowe
npm run build --prefix v2     # v2: build do v2/dist
npm run gen:exus-schema --prefix v2  # po zmianie rejestru albo kontekstu Ex-us: schema.gen.json i fixture kontekstu w functions/ (check v2 pilnuje aktualności)
npm run test:v2               # v2: build + testy w przeglądarce na emulatorach (logowanie, powłoka; Java 21)
                              #   (też emulator Functions: exusTurn z fałszywym modelem, tests/v2/exus-ai.spec.js)
node scripts/build-site.js    # składa stronę Pages (v2/dist w /, site/, v1 w /v1/) w _site i sprawdza pliki
```

Deploy: workflow „Deploy” na każdy push do `main` (v2 w katalogu głównym, v1 bez zmian pod `/v1/`).

## Zasady nienaruszalne

- **Dane są wspólne dla v1 i v2** (projekt Firebase `faiobaj4`). Schemat tylko addytywny: nowe pola
  i kolekcje wolno dodawać; zmiana nazwy, typu albo usunięcie pola — nie. v1 musi czytać wszystko, co zapisze v2.
- **Repo jest publiczne.** Żadnych wartości danych, id dokumentów, e-maili, tokenów ani fragmentów sekretów
  w kodzie, logach Actions, artefaktach i dokumentacji.
- Funkcje wdrażaj wyłącznie jako `firebase deploy --only functions:lifexp-v2`. Goły deploy funkcji skasowałby
  stare funkcje, na których działa v1.
- Nie wyłączaj, nie pomijaj i nie oznaczaj jako „skip” testów, żeby CI przeszło.

## v1 (`v1/`, pod `/v1/`)

- Zmiana pliku z listy `STATIC`/`HTML` w `v1/sw.js` → podbij `CACHE` (`lifexp-v1-shell-*`), inaczej telefony dostaną
  stary plik. v1 kasuje tylko swoje `lifexp-v1-shell-*`; `lifexp-shell-*` (v1 sprzed cutoveru) kasuje SW v2.
- Nowy `sw.js` nie przejmuje stron sam (bez `skipWaiting` w `install`): strony pokazują pasek „Dostępna nowa wersja
  LifeXP — Odśwież” (`update-banner.js`), a SW przejmuje dopiero na wiadomość `SKIP_WAITING` po dotknięciu.
- `scripts/build-site.js` kopiuje cały `v1/` i sprawdza, że v1 ma każdy plik, którego używa (lista SW, src/href, importy).
- Testy są hermetyczne (`tests/support/hermetic.js`): żadnego ruchu poza localhost.
- „FPS gameplay” (~8 min, `.github/workflows/fps.yml`) CI uruchamia tylko przy zmianie `v1/fps.html`, jego specu,
  `playwright.config.js` albo zależności; ręcznie z zakładki Actions. Szybkie testy `fps.html` są w jobie „App”.
- `?emulator=1` na localhost podłącza v1 do emulatorów (`firebase-config.js`); na produkcji jest nieaktywne.

## v2 (`v2/`)

Warstwy (PLAN.md 4.2); każda importuje tylko warstwy „pod sobą”, lint to egzekwuje (`v2/eslint.config.js`):

```
app → features → services / stores / offline → data → domain → lib
ui (design system) i i18n nie znają domeny ani danych
```

- Importy między warstwami przez alias `@/` (np. `@/domain/points`), nie przez `../../`.
- Każda zmiana danych przez serwis; serwis = czysta funkcja z `domain` + zapis w transakcji. Domena ma testy.
- Nowe pole Firestore: dodaj je do konwertera z wartością domyślną; istniejących pól nie zmieniaj.
- Zero inline `style` (wyjątek: zmienne CSS, np. `style={{ '--progress': x }}`), zero `innerHTML`/
  `dangerouslySetInnerHTML` poza komponentem Markdown, zero globali na `window`.
- Klucz tekstu zawsze z nazwą części w literale (`'money.saved'`, `` `goals.${x}` ``): po niej build dołącza polskie teksty
  do ekranu (`tools/dictionary-parts.ts`). Raport o awarii (`domain/crash`) nie może zawierać niczego o osobie.
- Każdy tekst przez i18n, każda kwota przez `formatMoney`, każda data przez `lib/dates` (od etapu 1/2).
- Ikony tylko obok tekstu, nigdy zamiast niego (D9): `lucide-preact`, w `ui` przez `IconTile` albo jako `svg` z
  `aria-hidden`. Telefon: dolny pasek + drawer (D10). Motywy: LifeXP ciemny/jasny (jasny = styl referencyjny
  właściciela), iOS, Gold (PLAN.md 4.9).
- Firebase SDK w v2 przypięty do 10.12.x, dopóki działa v1. Jedna aplikacja Firebase (`data/firebase.ts`), ładowana
  leniwie; ta sama sesja logowania co v1. `?emulator=1` na localhost działa jak w v1 (`lib/emulator.ts`).
- Testy przeglądarkowe v2 logują się na emulatorach (`tests/support/v2.js`: fixture `account`, `openSignedIn`).
  Service Worker jest w nich zablokowany, poza `tests/v2/offline.spec.js`.
- Service Worker v2: `src/sw.ts` (Workbox, scope = katalog główny strony, cache `lifexp-v2-*`), rejestracja w
  `app/pwa.ts`, manifest `manifest.json` w `vite.config.ts` (ten sam adres i `start_url` co manifest v1, więc
  zainstalowane PWA v1 przechodzą na v2). Nawigacje pod `/v1/` zostawia innym; kasuje `lifexp-shell-*`.
- Start nie czeka na sieć (PERF.md „Słaby internet”): nawigację podaje zainstalowana powłoka, dane pokazuje pamięć
  Firestore. Nie dodawaj przed pierwszym ekranem niczego, co czeka na serwer. Ekran potrzebny od razu offline wpisz
  w `v2/tools/start-files.ts`; pozostałe trafiają do `lifexp-v2-screens` (`src/swFill.ts`).
- Zainstalowana aplikacja nie może wychodzić poza swój zakres (pasek przeglądarki u góry): stare adresy podają
  powłokę na miejscu (`tools/shell-copies.ts`), nigdy przekierowanie. Adresy w kodzie (sw.js, gry, v1, build-check)
  przez `lib/app-root.ts`, nie względem strony.
- Push w v2: Ustawienia → Powiadomienia (`data/messaging.ts`): token FCM na SW strony, zapis w `fcmTokens` jak v1.
- Dni `dailyLog` (M4, PLAN.md 5.4): `dayKey(date, profile.dayKeyMode)` dla nowych wpisów, `entryDayKey` dla istniejących
  (przed `migrations.M4` UTC). Nie używaj `utcDayKey` dla `dailyLog`.
- Testy v2 otwierają aplikację w katalogu głównym (`appUrl` w `tests/support/v2.js`); „Co nowego” jest w nich
  pominięte, chyba że spec ustawi `showWelcome: true`.
- Aktualizacja v2: nowy SW czeka; `app/update.ts` pokazuje pasek „Dostępna nowa wersja LifeXP” (`UpdateBanner`) albo,
  gdy strona już działa na wdrożonym buildzie, każe mu przejąć po cichu. Przeładowanie tylko po dotknięciu „Odśwież”.
  Testy wdrożenia: `tests/support/deploy.js` (ciasteczko, z którym serwer testowy oddaje zmieniony `sw.js`).
- Kilka kont (`data/accounts.ts`, `stores/accounts.ts`): używane konto jest zawsze w domyślnym `auth`. Dane zapisywane
  na urządzeniu trzymaj pod uid konta; zmiana konta przeładowuje stronę, nie próbuj przełączać danych w miejscu.
- Własny motyw użytkownika (`lib/custom-theme.ts`) nadpisuje tokeny kolorów i rogów na `<html>`: nowy token koloru
  dopisz też tam, inaczej zostanie z motywu LifeXP. Wybory z nagród czytaj przez `rewardsInForce`, nie z `profile.rewards`,
  a zdobyte osiągnięcia przez `heldAchievements` (`stores/achievements.ts`), nie z `profile.achievements`.
- Akcent jako tekst albo ikona na powierzchni: `--color-accent-text`, nie `--color-accent` (to wypełnienie).
- Ekran modułu (`view` w `app/registry.ts`) dostaje z routera `RouteProps` (`path`, `params`, `navigate`). Kilka widoków
  jednego modułu przełącza `ViewSwitch` (linki: każdy widok ma własny adres).
- Kilka widoków jednego ekranu (`ViewSwitch`) wpisz w `views` modułu w `app/registry.ts`, a treść pod przełącznikiem
  owiń w `ViewPanel`: przejście między nimi nie odtwarza wjazdu ekranu, tylko przesuwa wskaźnik i treść.
- Zapis nie czeka na serwer: serwis zwraca wynik od razu i `saved` (Promise); ekran idzie dalej, a odrzucone `saved`
  zgłasza toastem. Offline zapisy kolejkuje Firestore, a nasłuch pokazuje je od razu.
- Ruch (decyzja właściciela: wszystkie animacje płynne): każda zmiana stanu przechodzi płynnie, nic nie przeskakuje.
  Ruch (przesunięcie, pojawienie się, wzrost) tylko przez `transform` i `opacity`; kolor przy hover/press może
  przechodzić `transition`. Czasy i krzywe wyłącznie z tokenów (`--duration-enter/exit`, `--ease-out/in`);
  wejście zwalnia do miejsca, wyjście jest krótsze. `prefers-reduced-motion` = 0 ms (tokeny robią to same). Czego nie
  zrobi CSS, to `ui/motion.ts` (`playEnter`, `cssDurationMs`). Test: `tests/v2/motion.spec.js`. Testy mierzące
  pozycję elementów ekranu czekają na `screenSettled(page)` (`tests/support/v2.js`), inaczej łapią klatkę wjazdu.
- Wykresy: `ui/components/BarChart` (jedna seria, jedna oś od zera, każda wartość także w tekście). Dwie miary
  o różnych jednostkach = dwa wykresy, nigdy dwie osie.

## Praca

- Scalanie i testy (decyzja właściciela 2026-10-02, zastępuje przerwy na zgłoszenia z 2026-10-01): AI samo scala swoje
  PR-y, gdy CI jest zielone i nie ma konfliktu, i samo testuje każdy etap: e2e na emulatorach, telefon w Playwright
  (np. Pixel 7), zrzuty ekranu w motywach, po deployu strona produkcyjna bez logowania. Etapy idą jeden po drugim bez
  czekania. Zatrzymaj się i czekaj na właściciela tylko wtedy, gdy czegoś nie da się sprawdzić samemu (prawdziwe konto
  i dane produkcyjne, prawdziwy telefon, wysyłka e-maili, powiadomienia push): powiedz wtedy dokładnie, co sprawdzić.
- Przed PR: `npm run check --prefix v2` (i `npm test`, gdy ruszasz v1).
- Małe PR-y: jeden element etapu, moduł albo serwis na PR. Opis PR i komentarze w kodzie po polsku albo
  angielsku, tak jak w otaczającym kodzie.
- Commity i opisy PR od AI kończą się linią `Co-Authored-By: Claude …`. **Bez linku do sesji Claude**
  (`claude.ai/code/session_…`) — decyzja właściciela, repo jest publiczne.
