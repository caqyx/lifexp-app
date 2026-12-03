# Łatki gier kopiowanych (Wartime, Gridlock)

Wartime i Gridlock to kopie gier właściciela z jego repozytoriów (PLAN.md 9.1, g-2). Wszystko, co LifeXP
w nich zmienia, robi `scripts/vendor-game.mjs` przy każdym kopiowaniu, więc zmiany przetrwają nową
wersję gry: `git -C <klon> pull && node scripts/vendor-game.mjs <gra> <klon>`. Zatwierdzona kopia
w `v2/public/games/<gra>/` = gra z commita zapisanego w `VENDORED.json` + łatki z tej listy.

## Jak działają łatki

- **Pliki LifeXP** (`add`) leżą w `scripts/vendor-patches/<gra>/` i są kopiowane do gry
  (np. `lifexp-polish.css`, `lifexp-polish.js`). Skrypt odmawia, gdy gra ma już plik o tej nazwie.
  To preferowany sposób: nowe zachowanie w osobnym pliku, gra nietknięta.
- **Wpięcie** (`find`/`replace` w `index.html`) dodaje `<link>`/`<script>` przy stałym miejscu strony
  (`</head>`, pierwszy skrypt gry).
- **Zamiana tekstu** (`find`/`replace`) tylko tam, gdzie inaczej się nie da (kod wewnątrz zamkniętej
  funkcji gry). Każda łatka musi trafić **dokładnie raz** — gdy gra się zmieni i kotwica zniknie albo
  pojawi się dwa razy, kopiowanie się zatrzymuje z nazwą łatki i pliku. Poprawia się wtedy kotwicę
  na liście `GAMES` w skrypcie.
- **Sprawdzenie** (`expect`) tylko potwierdza, że tekst w grze jest (np. wyłączone reklamy).
- `tests/vendor-game.spec.js` sprawdza, że zatwierdzona kopia ma każdą łatkę z listy, a `VENDORED.json`
  wymienia je wszystkie; że pliki LifeXP są w kopii bajt w bajt; że nazwy z gry, na których opiera się
  `lifexp-polish.js` (`tryDash`, `die`, `skinColor`, `_dashPressX`, `alive`, `cube`, `N`), nadal istnieją.
  `tests/v2/games.spec.js` gra w obie gry w ramce LifeXP (m.in. skok Gridlocka samym dotknięciem).

Pomiar przed i po (Pixel 7 w Playwright, procesor zwolniony 4× i 6× przez CDP, czasy klatek z
`requestAnimationFrame`): w piaskownicy Chromium rysuje canvas programowo, na głównym wątku, czego
prawdziwy telefon z GPU nie robi — liczby są więc pesymistyczne, ale różnice „przed/po” w kosztach
JS i stylu są prawdziwe także na telefonie.

## Gridlock

| # | Plik | Co | Dlaczego | Jak przenieść do gry (upstream) |
|---|---|---|---|---|
| 1 | `index.html` | Usunięty skrypt CrazyGames SDK | Zewnętrzny skrypt platformy z reklamami; bez niego `js/sdk.js` działa „standalone” | Wersja gry bez SDK (np. flaga przy budowaniu) |
| 2 | `js/main.js` | „Reset” kasuje tylko klucze `cm_*` zamiast `localStorage.clear()` | Gra działa na originie LifeXP; `clear()` skasowałoby motyw, szkice offline i sesje grania | Ta sama linijka w grze: `Object.keys(localStorage).filter(k => k.startsWith('cm_'))…` |
| 3 | `js/constants.js` | Sprawdzenie `ADS_ENABLED = false` | Reklamy i nagrody za reklamy wyłączone | — (już w grze) |
| 3a | `index.html` | Wpięcie: `<link rel="stylesheet" href="lifexp-polish.css">` przed `</head>`, `<script src="lifexp-polish.js">` przed `js/constants.js` | Pliki LifeXP ładują się po stylu gry i przed jej skryptami (płótno ostre od pierwszej klatki) | Niepotrzebne, gdy łatki 4–12 trafią do gry |
| 4 | `lifexp-polish.css` (nowy) | Ukryte ekrany bez animacji | Logo menu (pulsujący `text-shadow`), migający napis „Game over” i twarz Cubka animowały się pod planszą: w każdej klatce gry przeliczenie stylu i malowanie niewidocznych rzeczy. Wejścia ekranów grają od początku przy pokazaniu | W `showScreen()` dodawać ukrytym ekranom klasę i w CSS `animation: none` dla niej (albo `display: none` zamiast `visibility: hidden`) |
| 5 | `lifexp-polish.css` | Pulsowanie pól ostrzegawczych (`.block-charge`, `.laser-charge`) przez `opacity` zamiast `filter: brightness` | `filter` animuje się na głównym wątku; przy deszczu bloków bossa to dziesiątki pól co klatkę. `opacity` robi kompozytor; kolor i rytm bez zmian | Zmienić `@keyframes laser-pulse` na `opacity` |
| 6 | `lifexp-polish.css` | `#anim-canvas { width/height: 100% }` | Płótno ma bitmapę w gęstości ekranu (łatka 8), więc rozmiar CSS = plansza | Razem z łatką 8 |
| 7 | `lifexp-polish.css` | Dotyk: `touch-action: manipulation`, bez zaznaczania tekstu i menu długiego dotyku (pola tekstowe dalej zaznaczają) | Szybkie stukanie w planszę nie zaznacza napisów, nie przybliża strony i nie pokazuje dymka | Te reguły do `cube_master.css` (`html, body`) |
| 8 | `lifexp-polish.js` (nowy) + `js/board-render.js` | Ostra plansza: płótno animacji i pamięć wyglądu kostki rysowane w gęstości ekranu (`devicePixelRatio`, maks. 2×); gra dalej liczy w pikselach CSS (`lifexpHiDpiCanvas`). W `board-render.js` jedna zamiana: `skinCache = lifexpHiDpiCanvas(document.createElement('canvas'))` | Na telefonie (2,6×) płótno w 1× było rozmyte: kostka, linie siatki, lasery | W `buildBoard()`: `canvas.width = size * dpr; ctx.setTransform(dpr,0,0,dpr,0,0)` + CSS rozmiar; to samo dla `skinCache` |
| 9 | `lifexp-polish.js` | Skok przy **dotknięciu** pola, nie przy puszczeniu palca | Cel był już blokowany przy dotknięciu (`_dashPressX`), puszczenie dokładało tylko czas stuknięcia (~80–120 ms) do reakcji — w grze o unikach to dużo | W `pointerdown` komórki od razu `tryDash(x, y)` zamiast zapamiętywania do `pointerup` |
| 10 | `lifexp-polish.js` + `.css` | Pierścień w miejscu lądowania skoku (300 ms, kolor skórki) | Czytelne potwierdzenie ruchu (efekt tylko `transform`/`opacity`) | Ten sam element w grze albo pierścień na canvasie w `animLoop` |
| 11 | `lifexp-polish.js` + `.css` | Przy śmierci czerwony błysk krawędzi planszy i krótki wstrząs (340 ms) | Trafienie czuć od razu, zanim wjedzie ekran końca | Klasa na `#board-wrap` w `die()` |
| 12 | `lifexp-polish.css` | `prefers-reduced-motion`: bez wstrząsu (zostaje błysk), bez pływającego logo, wstrząsu pioruna, pętli dekoracyjnych i cząstek tła; ostrzeżenia na planszy zostają | Dostępność; gra nie miała żadnej reguły dla ograniczonego ruchu | Te reguły w `cube_master.css` |

Reguły gry, balans i zapisy (`cm_*`) bez zmian.

## Wartime

| # | Plik | Co | Dlaczego | Jak przenieść do gry (upstream) |
|---|---|---|---|---|
| 1 | `css/mobile.css` | Menu (arkusz u dołu) mieści się w ekranie i przewija się | Na telefonie w poziomie (360 px) górne pozycje wychodziły poza ekran | `max-height` + `overflow-y: auto` w regule `.dropdown` |
| 2 | `js/ui/render.js` | Nazwy państw: szerokość każdej nazwy mierzona raz (na 100 px, potem skalowana), czcionka ustawiana tylko dla nazw, które się rysują | Każda klatka przesuwania mapy ustawiała czcionkę i `letterSpacing` i mierzyła wszystkie ~200 nazw, także poza ekranem i zasłonięte — największy koszt JS klatki (ok. 11 % próbek profilu przy przesuwaniu, po łatce ok. 3 %) | Ta sama zmiana w `drawCountryLabels()`: `L.lxW` liczone raz, `tw = L.lxW * px` |
| 3 | `js/core/goals.js` + `lifexp-patches.js` (nowy) | **Błąd: misja nie zaliczała się od razu.** Objaw: po zdobyciu kilku prowincji naraz (traktat pokojowy, umowa terytorialna) karta „Posiadaj 6 prowincji” pokazywała „7 / 6” z pełnym paskiem, a misja zaliczała się dopiero na końcu następnej tury. Przyczyna: misje (i osiągnięcia) sprawdzał tylko krok końca tury `WT.goals.processTurn` — porównanie `have >= need` było dobre, ale nie było wywoływane po zmianie stanu w środku tury. Poprawka: `goals.js` udostępnia `checkMissions` i `checkAchievements`; `lifexp-patches.js` wywołuje je po każdej zmianie właściciela prowincji (`WT.state.setOwner`), po zdarzeniach `peace`, `annex`, `vassal`, `released`, `goal`, po każdym stuknięciu/kliknięciu/klawiszu gracza (np. uniwersytety w God Mode, badania, odpowiedź na wydarzenie) i po wczytaniu zapisu (`goals.attach`), więc zapis już „przekroczony” zalicza się przy wczytaniu. Sprawdzenie na końcu tury zostaje. W trakcie `newGame` nic się nie sprawdza, a misje nie są tworzone w połowie akcji | Wywołać `checkMissions(); checkAchievements();` po zmianie właściciela prowincji i po akcjach gracza (albo jedno `onStateChanged`) |
| 4 | `js/ui/ui.js` | **Błąd: decyzja zapisana w grze nie pokazywała się po wczytaniu.** Objaw: wydarzenie czekające na wybór gracza (np. „Boom gospodarczy”) zapisane w slocie po wczytaniu nie otwierało okna aż do końca następnej tury, a do tego czasu blokowało nowe wydarzenia. Przyczyna: `enterGame()` wołał tylko `checkProposals`, a `checkEvents` tylko koniec tury. Poprawka: `enterGame()` woła `checkEvents` (który na końcu woła `checkProposals`) | Ta sama zamiana w `enterGame()` |
| 5 | `js/core/world.js`, `js/ui/ui.js`, `lifexp-patches.js`, `lifexp-patches.css` (nowy), `index.html` | **Ustawienia wydarzeń losowych** (prośba właściciela) w oknie „Ustawienia gry”: każde wydarzenie losowe (kryzys, boom, strajk, klęska, epidemia, złoża, przełom naukowy, ochotnicy, dezercje, afera, rewolucja), bunty, wojny koalicji, wybory i wydarzenia historyczne — włącz/wyłącz; losowe, bunty i koalicje także „Jak często”: Rzadko ×0,5 / Normalnie ×1 / Często ×2 szansy gry; bunty także „Siła”: Łagodny ×0,6 / Normalny / Ostry ×1,5 armii powstańców. Domyślnie wszystko jak w grze (przy domyślnych ustawieniach działa kod gry bez zmian, to samo ziarno daje tę samą grę). Ustawienia w tej przeglądarce (`wartime_lifexp_events`, `{ v: 1, events }`; zły lub stary wpis = domyślne), dla każdej gry, nowej i wczytanej; trwająca gra bierze zmianę od razu (czytane przy losowaniu); dotyczą wszystkich państw, nie tylko gracza. Wpięcia w `world.js` to krótkie wywołania `WT.lifexpEvents` przy losowaniu wydarzeń, buncie (szansa i armia), koalicji, wyborach i wydarzeniach historycznych | Ustawienia w `G.settings` albo w osobnym kluczu i te same mnożniki w `world.js` |
| 5a | `index.html` | Wpięcie: `lifexp-patches.css` po `css/mobile.css`, `lifexp-patches.js` przed `js/main.js` | Pliki LifeXP po stylach i skryptach gry, przed startem | Niepotrzebne, gdy 3–5 trafią do gry |
| 6 | `lifexp-island.js` (nowy), `js/ui/ui.js`, `lifexp-patches.css`, `index.html` | **Wyspa zamiast powiadomień na cały ekran** (zgłoszenie właściciela: na telefonie powiadomienia zajmowały cały ekran). Ciemna pigułka u góry na środku (z odstępem od wcięcia ekranu; na komputerze pod górnym paskiem) rośnie w baner z powiadomieniem i po kilku sekundach znika; powiadomienia idą w kolejce (znak „+N”), stuknięcie otwiera listę wszystkich, kolejne zamyka. **Podsumowanie tury** to karta wyspy z powiadomieniami tej tury (stuknięcie: pełne, z podpowiedziami gry; ✕ albo stuknięcie: zamknij). **Decyzje** (wydarzenia świata, propozycje dyplomatyczne) mają pierwszeństwo: wyspa otwiera się w karty — wszystkie oczekujące naraz, każda z odpowiedziami na miejscu; „Zwiń” robi z nich pigułkę („Decyzje: 2”), żeby zobaczyć mapę; koniec tury przy oczekujących decyzjach rozwija je (jak wcześniej blokowały okna). Mapa zostaje widoczna i działa — dotyk przyjmuje tylko sama wyspa. Ruch tylko `transform`/`opacity` (FLIP), reguła `prefers-reduced-motion` gry go wyłącza. Wpięcia w `ui.js`: `toast()` → `note()`, `showTurnSummary()` → `summary()` (element gry przenoszony do karty, jego przyciski działają; bez znikania po 7 s), `checkEvents()`/`checkProposals()` → `decisions()`, `endTurn()` → `blockEndTurn()`, `UI.lifexp` udostępnia stan UI, `refreshAll`, `proposalText`. Kolejka to osobny model bez DOM (`createModel`, testy w `v2/tests/wartime-island.test.ts`). Własny wygląd, tylko ten wzorzec zachowania | Powiadomienia gry w jednym komponencie u góry z kolejką i kartami decyzji zamiast toastów i okien `openModal` |
| 7 | `js/ui/ui.js` | **Ruch wojsk tylko przeciąganiem** (zgłoszenie: zaznaczenie armii i stuknięcie drugiej od razu chciało tam iść). Stuknięcie własnej armii ją zaznacza (z informacją o prowincji), stuknięcie innej prowincji albo obcej armii pokazuje panel prowincji (budynki, właściciel, jednostki) i nie wydaje rozkazu. Rozkaz: przeciągnięcie od armii na cel — próg 9 px zanim to przeciąganie (gra), linia trasy z liczbą tur i podświetlenie celu, czerwone przy celu nieosiągalnym (gra), upuszczenie na prowincji startowej albo poza mapą anuluje (łatka), po upuszczeniu pasek rozkazu z liczbą żołnierzy i „Rozkaż”. Podpowiedzi gry (pomoc „Sterowanie”, dymek, panel armii, podpowiedź po zaznaczeniu) zmienione na przeciąganie. Komputer: klik = zaznacz/informacja, przeciągnięcie myszą = rozkaz jak na telefonie; zostaje prawy przycisk myszy na cel jako skrót (zwykły w grach strategicznych, nie da się go wywołać przypadkiem). Tryby wybrane przyciskiem (punkt pośredni trasy, cel nalotu, cel ostrzału, God Mode, zaznaczanie wielu) dalej działają stuknięciem | `onTap()`: stuknięcie nigdy nie wydaje rozkazu; `onDragDrop()`: upuszczenie na starcie = anuluj |
| 8 | `lifexp-patches.css`, `lifexp-island.js` | **Wyspa nie zasłania skarbca** (zgłoszenie właściciela z telefonu: „ledwo widać, ile mam kasy”). Na telefonie wyspa siedzi tuż pod górnym paskiem (data, skarbiec i „Koniec tury” zawsze czytelne), mniejsza (węższa, niższa, mniejsze litery); na komputerze pod paskiem jak wcześniej | Komponent powiadomień poza paskiem stanu |
| 9 | `js/ui/ui.js`, `lifexp-island.js`, `lifexp-patches.js` | **Mniej powiadomień** (zgłoszenie: „się sumują”, „+10”). Każda wiadomość dostaje grupę (wojna, pokój, niepokoje, cele, państwo, zajęte prowincje, bitwy, budowy, nauka, wojsko, pieniądze, inne) i wagę: ważne to wypowiedzenie wojny, pokój, bunt i rewolucja, misja i osiągnięcie, utrata prowincji, bankructwo, nowa stolica. Koniec tury (`turnToasts`, wcześniej do 4 pasków i „+N”): jedna karta podsumowania z ważnymi na górze i resztą w zwijanych grupach („Budowy 4”), a bez podsumowania najwyżej dwa banery. Wiadomości poza końcem tury: ważne jako baner, reszta po cichu do dziennika; dwie pierwsze po stuknięciu gracza to odpowiedź na nie i zawsze się pokazują. Ta sama ważna wiadomość (np. bankructwo co turę) najwyżej raz na 10 tur. Przycisk dziennika dostaje kropkę z liczbą wiadomości, które trafiły tam po cichu (znika po otwarciu dziennika). Ustawienie **„Powiadomienia: Wszystkie / Ważne / Tylko decyzje”** (domyślnie Ważne) w „Ustawieniach gry”, nad wydarzeniami losowymi; w tej przeglądarce (`wartime_lifexp_notify`, `{ v: 1, level }`). „Wszystkie” = baner na grupę (nadal najwyżej dwa naraz), „Tylko decyzje” = bez banerów i bez karty podsumowania (decyzje dalej w wyspie). Reguły to czysty kod (`digest`, `classify`) testowany w `v2/tests/wartime-island.test.ts` | Kategorie i waga przy `addLog`/`toast` zamiast zgadywania z tekstu |
| 10 | `lifexp-patches.css`, `lifexp-patches.js` | **Więcej mapy na telefonie.** W ramce LifeXP (`html.lx-framed`, gdy gra nie jest stroną główną) górny pasek, panele i wyspa zaczynają się tuż pod paskiem dotyku LifeXP u góry ekranu (28 px; dwa stuknięcia tam pokazują „Zakończ”, wt-exit) — o 20–24 px niżej; mapa dalej zajmuje cały ekran. Telefon poziomo: niższy górny pasek (46 px), mniejsze przyciski paska, „Koniec tury” zwarty, cieńszy pasek trybów mapy, dziennik jako sama ikona (z kropką nieprzeczytanych), przyciski +/− schowane na ekranie dotykowym (zoom dwoma palcami i podwójnym stuknięciem, jak było), panele boczne węższe (46 % szerokości zamiast 52 %) | Zwarty układ poziomy w `mobile.css` |


Testy 8–10: `v2/tests/wartime-island.test.ts` (waga i grupy, „Ważne”: 10 rutynowych = 0 banerów, najwyżej 2,
„Wszystkie”, „Tylko decyzje”, powtórka ważnej) i `tests/v2/games.spec.js` na 412×915, 915×412 i 1000×450: gra
na całym ekranie, „Zakończ” nie zasłania nazwy państwa, przy banerze skarbiec i data widoczne, 10 rutynowych
→ najwyżej 2 banery i kropka „10” na dzienniku, koniec tury najwyżej 2 banery, otwarcie dziennika gasi kropkę,
„Tylko decyzje” zapisane i bez banera.

Testy 6–7: `v2/tests/wartime-island.test.ts` (kolejka: kolejność i czasy, lista po stuknięciu, podsumowanie
z powiadomieniami tury, decyzje pierwsze, razem, zwijanie, nowa rozwija) i `tests/v2/games.spec.js` na Pixel 7
pionowo i poziomo: baner u góry, niski, sam znika; dwie decyzje razem i obie odpowiedziane; stuknięcie
prowincji przy zaznaczonej armii pokazuje panel i nie rusza wojska; przeciągnięcie wydaje rozkaz marszu.

Testy: `v2/tests/wartime.test.ts` (logika gry w node na prawdziwej mapie: misja przy dwóch prowincjach
naraz, zapis przekroczony przy wczytaniu, Imperium od razu, uniwersytety w God Mode po stuknięciu,
mapowanie częstości i siły, wyłączony bunt przez 60 tur pełnych niepokojów, wyłączone wydarzenia przez
400 tur, „Często” > „Rzadko”, domyślne = gra bez zmian); `tests/v2/games.spec.js` (telefon poziomo:
ustawienia zapisane i po przeładowaniu, decyzja z zapisu po wczytaniu). Testy gry z jej repozytorium
(`tests/run_tests.js`, 50) przechodzą na kopii z łatkami.

Wartime miał już dobre sterowanie dotykiem (zdarzenia `pointer`, `touch-action: none`, szczypanie,
bezwładność, długie przytrzymanie, bezpieczne obszary) i regułę `prefers-reduced-motion`; zmienione jest
tylko to, czym wydaje się rozkaz ruchu (łatka 7).

**Przegląd błędów (2026-11-25), bez poprawki:** symulacje 150–200 tur na prawdziwej mapie (2026, 1939,
1914, 1385; gracze POL, UKR, RUS, DEU) ze sprawdzaniem po każdej turze (NaN, zakresy stabilności i
niepokojów, martwi właściciele i okupanci, indeksy, armie, wojny, zapis → odczyt) i przejście UI na
Pixel 7 pionowo i poziomo oraz na komputerze (menu, cele, ustawienia, nauka, ranking, statystyki,
zapis, wynik; wychodzenie poza ekran) — bez dalszych błędów. Do decyzji właściciela:
- gra jest tylko po polsku (`?lang=en` z LifeXP nic nie zmienia);
- komentarz w `goals.js` mówi, że misje są „uzupełniane po wykonaniu”, ale kod tworzy je raz na partię;
- odpowiedź na wydarzenie działa na stan z chwili odpowiedzi (np. „Odkrycie złóż” w prowincji, która
  zdążyła zmienić właściciela); w zwykłej grze okno wydarzenia otwiera się od razu, więc tego nie widać.

## Do przeniesienia do gry, ale nie łatane tutaj

- Wartime: po końcu tury przebudowa granic (`drawCountryBorders`: `getImageData` + `edgeDetect`) to jedno
  zadanie ~0,6 s przy CPU 4× — do rozbicia na kafle w kolejnych klatkach.
- Wartime: pierwsze otwarcie to parsowanie `data/map.js` (3,7 MB) — dane w JSON albo w mniejszej precyzji
  skróciłyby start.
- Gridlock: `render()` przy każdym wywołaniu zeruje klasy i style wszystkich 256 pól, a potem ustawia je
  znowu — lepiej porównać ze stanem poprzednim i zmieniać tylko różnice.
