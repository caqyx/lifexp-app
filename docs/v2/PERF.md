# LifeXP v2 — wydajność (q-perf, 2026-11-22)

Przegląd wydajności v2 poza grami (`v2/public/games` bez zmian). Liczby to pomiary, nie szacunki; skąd się
biorą i jak je powtórzyć — sekcja „Jak mierzone”. Wpis w planie: `PLAN.md` 9.1, wiersz q-perf.

## Jak mierzone

- Build produkcyjny (`npm run build --prefix v2`), serwer testów (`tests/support/static-server.js`, **bez
  gzip** — GitHub Pages kompresuje, więc w terenie bajty są ok. 3× mniejsze niż w kolumnie „surowe”).
- Playwright, profil **Pixel 7** (412×915, DPR 2,625, dotyk), **CPU 4×** przez CDP, emulatory Auth + Firestore
  (Functions się tu nie uruchamia), Service Worker zablokowany. „Wolne 4G”: 150 ms RTT, 1,6 Mb/s w dół.
- Konto: 150 zadań, 150 transakcji, 150 notatek, 150 wydarzeń, 60 aktywności i 60 dni `dailyLog`, Kalendarz
  włączony; przed pomiarem każdy ekran list odwiedzony raz (pamięć podręczna Firestore jak u stałego użytkownika).
- Zimny start: nowy kontekst przeglądarki z zapisaną sesją i IndexedDB, pusta pamięć HTTP. „Pierwszy ekran” = górny
  pasek z profilem; „treść” = Dziś bez żadnego szkieletu; „interaktywny” = koniec ostatniego długiego zadania
  (> 50 ms) przed 2 s ciszy.
- Maszyna jest dzielona z innymi agentami (obciążenie 2–16 na 4 rdzeniach), więc czasy ścienne szumią ±30 %.
  Dlatego: przed i po **naprzemiennie** w jednym przebiegu, mediana z 7 (zimny start) albo z 2 przebiegów,
  a obok liczby niezależne od szumu (bajty, żądania, nasłuchy, odczyty układu, profil CPU z mapami źródeł).
- Narzędzia pomiaru nie są w repo (jednorazowe); stałe strażniki są w „Budżety i testy”.

## Wyniki

Mediana; „przed” = `main` z 2026-11-21 (b14d5fa), „po” = q-perf. Czasy w ms od początku nawigacji, CPU 4×.

**Start (zimny, zalogowany, ekran Dziś)**

| Miara | Przed | Po |
|---|---|---|
| JS startu (wejście + statyczne importy), surowe / gzip | 288 / 98 kB | 224 / 78 kB |
| CSS startu | 49 kB | 49 kB |
| JS pobrany do pełnej treści Dziś (surowe) | 758 kB | 693 kB |
| Wolne 4G: pierwszy obraz (FCP) | 2404 | 2108 (−12 %) |
| Wolne 4G: pierwszy ekran z profilem | 4922 | 4664 (−5 %) |
| Wolne 4G: pełna treść Dziś = interaktywny | 6995 | 6173 (−12 %; wszystkie 7 prób „po” szybsze od wszystkich 7 „przed”) |
| Wolne 4G: żądanie chunku Dziś | 4943 | 4404 (w trakcie ładowania profilu) |
| Szybka sieć: FCP / pierwszy ekran / treść | 484 / 727 / 2063 | 496 / 763 / 2175 (w granicach szumu) |
| Szybka sieć: suma blokowania (TBT), najdłuższe zadanie | 202 / 127 | 160 / 105 |
| Nasłuchy Firestore na Dziś (z Kalendarzem) | 12 dodanych, 1 zdjęty (jednorazowe `getDocs`) | bez zmian |

Na szybkiej sieci czas do pełnej treści wyznacza odpowiedź emulatora na zapytania o puste kolekcje, nie aplikacja.

**Przełączanie ekranów, menu, arkusze, listy, pisanie**

| Miara | Przed | Po |
|---|---|---|
| Obieg 9 ekranów ×2: zapytania zarejestrowane / zdjęte | 52 / 41 | 21 / 3 |
| Druga wizyta (Zadania, Kalendarz, Pieniądze, Notatki, Obowiązki): długie zadania razem | 14–18 | 5–7 |
| Druga wizyta w Pieniądzach / Notatkach: najdłuższe zadanie | 108–118 / 152–185 | 0–108 / 0–86 |
| Przejście do ekranu (do zniknięcia szkieletu), mediana | 81–110 | 66–107 |
| Otwarcie menu ×3, profil CPU: odczyty układu wierszy (`placeOf`) | 128 ms | 0 |
| Otwarcie menu: najdłuższa klatka | 83–100 | 67 |
| Otwarcie arkusza „+”: p95 klatek | 16,8 | 16,7–16,8 (koszt to natywne `showModal`) |
| Wejście w Pieniądze (150 transakcji), profil CPU: tworzenie formaterów | 96 ms | ~0 |
| Wejście w Notatki (150 notatek), profil CPU: tworzenie formaterów | 71 ms | ~0 |
| Wejście w Notatki: najdłuższa klatka / przeliczanie stylów | ~300 / ~200 ms | ~180 / ~140 ms |
| Lista Zadań (150): najdłuższe zadanie przy renderze | 141–269 | 62–109 |
| Przewijanie list (Zadania, Pieniądze, Notatki, tydzień kalendarza): p95 klatek | 16,8 | 16,7–16,8 (0 klatek > 33 ms) |
| Pisanie 44 znaków (pole Ex-us na Dziś, notatka w arkuszu transakcji): najdłuższe zdarzenie | 24–32 | 24–32 (bez długich zadań) |
| Bezczynne Dziś przez 10 s: zmiany DOM / długie zadania | 0 / 0 | 0 / 0 |

**Bajty ekranów** (JS doładowywany przy pierwszej wizycie poza startem i Firebase, surowe / gzip; bez zmian):
Dziś 67 / 28 kB, Zadania 19 / 8, Kalendarz 41 / 16, Pieniądze 39 / 15, Notatki 24 / 10, Obowiązki 34 / 14,
Cele 20 / 8, Statystyki 24 / 11, Ustawienia 60 / 24, Ex-us 138 / 52, Zgłoszenia 60 / 24, Gry 21 / 9,
Czytnik 72 / 25 (+28 kB CSS). Firebase 395 / 117 kB. Precache Service Workera 1806 → 1776 KiB.

## Co zmieniono

| Zmiana | Dlaczego (pomiar przed) |
|---|---|
| Angielski słownik we własnym chunku (`i18n/index.ts` `loadLanguage`); pierwszy render czeka na język | Oba słowniki (~170 kB JSON) w chunku wejścia; polski użytkownik pobierał i parsował angielski |
| Ekran startowy i repozytoria Dziś (`FeatureDef.preload`) ściągane, gdy Auth zna osobę — w trakcie ładowania profilu | Chunk Dziś był żądany dopiero po profilu, repozytoria po zamontowaniu ekranu (dwa kolejne RTT) |
| Ekrany paska dolnego i rejestracja Service Workera w bezczynności 2,5 s po pierwszym ekranie (`app/idle.ts`) | Precache (~1,8 MB) startował razem z aplikacją i przy pierwszej wizycie dzielił łącze z jej żądaniami |
| Formatery `Intl` budowane raz na język i opcje (`lib/intl.ts`) | `formatMoney`/`formatDayKey`/`formatShortDate` tworzyły formater przy każdym wywołaniu: 40–60 ms CPU (4×) na liście 150 pozycji |
| `useListMotion(rowKeys(children))`: bez odczytu układu wierszy, gdy klucze się nie zmieniły | Każdy render listy czytał `offsetTop` wszystkich wierszy = wymuszony layout w trakcie renderu; otwarcie menu 3× = 128 ms w `placeOf` |
| Wjazd po kolei (`.ui-stagger`) tylko dla pierwszych 20 dzieci | 150 animacji (i warstw) startowało w jednej klatce; najdłuższa klatka wejścia w Notatki ~300 ms |
| `stores/shared.ts`: jeden nasłuch na konto dla ekranów i Ex-us, 30 s zapasu, stop po wylogowaniu, restart po błędzie | Każda wizyta w Pieniądzach/Notatkach/Obowiązkach/Dziś/Statystykach rejestrowała zapytania od nowa: ~300 ms CPU (4×) w IndexedDB Firestore na 150 dokumentów i szkielet w tym czasie |
| Manrope cyrylica/greka/wietnamski poza precache | Pobierane tylko dla tych pism (`unicode-range`); polski i angielski ich nie używają |

## Budżety i testy

- `v2/tools/bundle-budget.ts` — wtyczka Vite: `npm run build` pada, gdy JS startu (chunk wejścia + jego statyczne
  importy) > **200 KiB** (240 do rel-2) albo CSS startu > **58 KiB**, albo gdy Firebase, `en.json`, marked/DOMPurify lub
  pdf.js/JSZip trafią do startu. Teraz: JS 220 KiB, CSS 49 KiB (stan sprzed q-perf by go przekroczył). Podnoszenie budżetu = świadoma decyzja z wpisem tutaj.
- `v2/tools/bundle-budget.test.ts`, `v2/src/stores/shared.test.ts` — testy jednostkowe.
- `tests/v2/perf.spec.js` (e2e, Pixel 7): nasłuchy Firestore na Dziś (9 — od q-ui-2 z zadaniami; 11 z Kalendarzem), druga wizyta na
  ekranach bez nowych zapytań i po 30 s tylko nasłuchy Dziś; polski start bez chunku `en`, angielski od pierwszego
  renderu; otwarcie menu bez odczytów układu wierszy listy; bezczynne Dziś bez zmian DOM przez 5 s. Liczy rzeczy
  niezależne od szybkości maszyny — testu z progami czasu w CI nie ma (byłby niestabilny).

## Plan zawsze włączony (pl-1, 2026-12-21)

Kalendarz i zadania to jeden moduł, włączony u wszystkich, więc Dziś ma 11 nasłuchów Firestore u każdego (wcześniej 9
bez Kalendarza, 11 z nim): dochodzą wydarzenia i ich kategorie.

## Budżet CSS startu 58 KiB (ac-1, 2026-12-21)

Z 56 KiB: lista kont w menu jest częścią powłoki (surowe +0,9 kB, po kompresji ok. +0,3 kB). JS startu zostaje w 240 KiB:
liczenie motywów (`lib/custom-theme`) ładuje się z edytorem, start czyta tylko gotowy zapis (`lib/applied-theme`).

## Portfel na Dziś (rw-1, 2026-12-21)

Dwunasty nasłuch Firestore na Dziś: transakcje bieżącego miesiąca (`watchMoneySince`), dla wpływów, wydatków i ostatniej
transakcji na karcie portfela.

Pytanie „czy to admin” (`data/repos/admin`, od rw-2 na starcie) to nie nasłuch: jedno zapytanie na urządzenie, tylko dla konta
z potwierdzonym adresem; odmowę serwera urządzenie pamięta. Licznik w `perf.spec.js` go pomija.

## Słaby internet (net-1, 2026-12-21)

Decyzje właściciela: aplikacja otwiera się od razu z urządzenia, zapisane dane widać przed odpowiedzią serwera
(ze znacznikiem „Aktualizuję…”), a na słabej sieci pobiera się najpierw to, co potrzebne.

Pomiar: przed i po naraz w jednym przebiegu, ten sam emulator; serwer strony z gzip, 400 ms RTT i 50 kB/s na całe
łącze, zapytania do Auth i Firestore opóźnione o 400 ms. Jeden przebieg pierwszej wizyty, trzy powroty.

| Miara (ms) | Przed | Po |
|---|---|---|
| Powrót do aplikacji (SW zainstalowany, zalogowany): punkty na Dziś | 1232–1240 | 230–242 |
| Pierwsza wizyta: pierwszy obraz (znak LifeXP) | 2762 | 459 |
| Pierwsza wizyta: formularz logowania | 7061 | 6763 |
| Pobieranie potrzebne do instalacji (gzip) | ~680 kB | ~390 kB; ~180 kB reszty na dobrej sieci albo przy otwarciu ekranu |

Powrót nie zależy już od sieci: wcześniej strona czekała na nią do 3 s, a Auth na odpowiedź serwera do 30 s
(60 s na telefonie), zanim Firestore oddał cokolwiek z pamięci.

- **Start z urządzenia** (`src/sw.ts` `shellFirst`): nawigacja dostaje zainstalowaną powłokę bez pytania sieci. Nowa
  wersja instaluje się w tle, a pasek „Dostępna nowa wersja” pokazuje się, gdy jest gotowa do przejęcia.
- **Sesja z urządzenia** (`data/firebase.ts`): pominięte pytanie SDK o konto przed startem; `data/auth.ts`
  `confirmSession` pyta zaraz po nim i wylogowuje konto, którego serwer już nie uznaje. To wewnętrzny krok SDK
  12.14: przy zmianie wersji Firebase sprawdź go (`tests/v2/weak-network.spec.js` padnie, jeśli zniknie).
- **Podział plików** (`tools/start-files.ts`): do instalacji start, logowanie, angielski i ekrany paska dolnego;
  reszta w `lifexp-v2-screens` (`src/swFill.ts`): z wyprzedzeniem na dobrej sieci, przerywana przy < ~1 Mb/s,
  oszczędzaniu danych albo 3G. Worker pdf.js (110 kB) nie jest już pobierany przez każdego.
- **Pierwszy obraz**: znak LifeXP jest w `index.html`, a kod logowania i profilu ma podpowiedzi `modulepreload`.

## Liquid glass (ios-2, 2026-11-24)

Więcej szkła w motywie iOS (`PLAN.md` 9.1, wiersz ios-2) przy warunku „bez regresji ponad szum”. Pomiar jak wyżej
(Pixel 7, CPU 4×, motyw iOS jasny, tryb z załamaniem), „przed” = `main` 239d249 i „po” naprzemiennie w jednym przebiegu,
3 powtórzenia; podano zakres. Liczby klatek z `requestAnimationFrame`; GPU w piaskownicy to SwiftShader (programowy),
więc koszt filtrów jest tu zawyżony względem telefonu.

| Miara | Przed | Po | Po, samo rozmycie (słabe urządzenie) |
|---|---|---|---|
| Przewijanie Dziś (6 rzutów, baner powiadomienia na ekranie): p95 / klatki > 33 ms | 16,7–16,8 / 0 | 16,7 / 0 | 16,8 / 0 |
| Menu otwarte i zamknięte ×3 (~610 klatek): klatki > 33 ms | 6–12 | 2–10 | 6–12 |
| Arkusz „+” ×3 (~285 klatek): p95 / klatki > 33 ms | 33,3–33,4 / 6–10 | 33,4 / 7–10 | 16,8 / 4–12 |
| Przełącznik widoków Pieniędzy, 6 przełączeń: p95 / klatki > 33 ms | 16,8 / 1–4 | 16,7–16,8 / 2–3 | 16,7–16,8 / 0–1 |
| Filtry SVG zamontowane po całym przebiegu | 5 | 5 (limit 8) | 0 |
| JS startu (wejście + modulepreload, surowe) | 230,8 kB | 230,3 kB (soczewka 2,7 kB we własnym chunku) | — |
| CSS startu (surowe) | 52,4 kB | 54,5 kB (budżet 56 KiB) | — |

Przy obciążonej maszynie (inny agent uruchamiał testy) pojedyncze przebiegi „po” dawały 1–2 długie klatki przy
przewijaniu i do 34 przy arkuszu, a „przed” do 17 — rozrzut tej samej wielkości po obu stronach, więc to szum.
Długie klatki arkusza są też bez szkła (natywne `showModal`, sekcja wyżej).

Co trzyma koszt w miejscu, choć szkła jest więcej:

- Nowe kontrolki na szkle (dzwonek, kciuk segmentów, przyciski arkusza i dialogu) nie mają własnego `backdrop-filter`:
  połysk i krawędź są rysowane, koszt na klatkę zerowy. Soczewkę dostał tylko „Wyjdź” w pełnym ekranie czytnika.
- Filtr w jednostkach elementu (`objectBoundingBox`) i kubełki rozmiaru: toasty, banery i arkusze różnej wysokości
  dzielą filtry; najwyżej 8 żywych, 3 nieużywane czekają na ponowne otwarcie; mapy w pamięci.
- Filtr tylko dla elementu na ekranie (`IntersectionObserver`); nowa mapa w bezczynności, nigdy w klatce animacji.
- Kod soczewki ładuje się tylko w trybie z załamaniem; inne motywy, Safari, Firefox i słabe urządzenia go nie pobierają
  (`tests/v2/glass.spec.js`, strażnik w `tools/bundle-budget.ts`).
- Wstrzymywanie soczewki na czas przewijania sprawdzone i odrzucone: przewijanie z soczewką i z samym rozmyciem jest
  takie samo (0 długich klatek), a podmiana filtra w ruchu mrugałaby.

## Polski słownik w częściach (rel-2, 2026-12-24)

`pl.json` zostaje jednym plikiem (typy, testy, tłumaczenie), ale w buildzie każdy jego klucz pierwszego poziomu to osobny
moduł. `tools/dictionary-parts.ts` dopisuje import części do każdego pliku, który nazywa jej klucz (`'money.saved'`), więc
teksty przychodzą razem z ekranem, który ich używa, i niczego nie trzeba wpisywać na listę.

| | Przed | Po |
|---|---|---|
| JS startu (surowe, z nowym ekranem awarii) | 241,9 KiB | 185,0 KiB |

Budżet JS startu: 240 → 200 KiB, żeby zysk został. Angielski nadal jest jednym plikiem (80 kB, tylko dla używających go).

## Firebase 12.14, nie najnowszy (rel-5, 2026-12-24)

Rozmiar pliku `firebase-*.js` naszej aplikacji (surowo / gzip):

| Wersja | Rozmiar |
|---|---|
| 10.12.0 (poprzednia) | 406 / 120 kB |
| **12.14.0 (obecna)** | 422 / 126 kB |
| 12.15.0 | 638 / 187 kB |
| 13.5.1 | 677 / 200 kB |

Od 12.15 plik rośnie o połowę, choć niczego nowego z niego nie używamy. Przed następną zmianą wersji zmierz to samo.

## Co zostaje (świadomie nie ruszone)

- Firebase (Auth + Firestore) to 395 kB surowo / 117 kB gzip — największy plik startu; przypięty dokładnie (12.14.0, niżej) i
  już ładowany leniwie. Na wolnym 4G to on wyznacza czas do pierwszego ekranu.
- i18next (~43 kB) w wejściu: wymiana biblioteki to osobna, większa zmiana.
- Otwarcie arkusza: koszt to głównie natywne `showModal()`/`close()` (styl całego dokumentu, `inert`), ~25 ms przy 4×.
- Ex-us (138 kB surowo, ładowany przy pierwszym użyciu) i czytnik (opt-in) bez zmian; przewijanie list ze 150
  pozycjami jest płynne (p95 16,8 ms, 0 klatek > 33 ms) — wirtualizacja niepotrzebna.
- Pomiar wpływu precache na pierwszą wizytę: emulacja sieci w Playwright nie dławi żądań Service Workera, więc
  korzyść z późniejszej rejestracji jest z rozumowania, nie z liczby. Do sprawdzenia na telefonie.
