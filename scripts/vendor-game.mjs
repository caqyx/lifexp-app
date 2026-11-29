#!/usr/bin/env node
/**
 * Kopiuje grę właściciela do v2 (PLAN.md 9.1, etap gier, decyzja 2026-10-26 pkt 3).
 * Gry są kopiami („vendored”): gdy właściciel powie, że jest nowa wersja, uruchamia się
 * ten skrypt jeszcze raz i commituje wynik.
 *
 *   node scripts/vendor-game.mjs <id> <katalog-źródła> [--out <katalog>] [--allow-dirty]
 *
 * Co robi, po kolei:
 *  1. Sprawdza źródło: repozytorium git bez niezapisanych zmian (inaczej VENDORED.json
 *     nie powie prawdy o tym, co skopiowano), z commitem, który trafi do VENDORED.json.
 *  2. Kopiuje tylko pliki gry z listy `include` (bez .git, README, testów, narzędzi)
 *     do v2/public/games/<id>/ — Vite publikuje public/ pod /v2/games/<id>/, a
 *     scripts/build-site.js składa to na stronę. Stara kopia jest najpierw kasowana.
 *  3. Nakłada łatki z listy gry. Każda łatka musi trafić dokładnie raz, więc zmiana
 *     w grze, po której łatka przestaje pasować, zatrzymuje kopiowanie zamiast po cichu
 *     przepuścić np. skrypt reklam. Łatka `add` dokłada plik LifeXP (scripts/vendor-patches/
 *     <gra>/, np. lifexp-polish.css/.js) i odmawia, gdy gra ma już plik o tej nazwie.
 *     Lista łatek i powody: docs/v2/VENDOR-PATCHES.md.
 *  4. Wpisuje do każdej strony HTML gry Content-Security-Policy, która pozwala tylko na
 *     ten origin: gra nie pobierze ani nie wyśle niczego gdzie indziej (grają dzieci).
 *  5. Odmawia, gdy w skopiowanych plikach zostaje adres zewnętrznego hosta (poza
 *     przestrzeniami nazw XML, np. SVG) albo coś, co sięga poza grę na wspólnym
 *     originie (FORBIDDEN: czyszczenie całego localStorage, kasowanie baz i cache,
 *     własny Service Worker). Gra działa na tym samym originie co LifeXP, więc np.
 *     localStorage.clear() skasowałoby motyw, szkice offline i kopie sesji grania.
 *  6. Zapisuje VENDORED.json: źródło, commit, data, łatki, liczba plików.
 *
 * Bez zależności; Node 18+.
 *
 * Aktualizacja gry (właściciel mówi „jest nowa wersja X”): pobrać najnowszy commit
 * repozytorium gry i uruchomić jedno polecenie, potem `npm run test:v2` i commit:
 *
 *   git -C <klon-Wartime> pull && node scripts/vendor-game.mjs wartime <klon-Wartime>
 *   git -C <klon-gridlock> pull && node scripts/vendor-game.mjs gridlock <klon-gridlock>
 *
 * Gdy łatka przestanie pasować albo pojawi się zewnętrzny host, skrypt się zatrzyma
 * i powie, co poprawić na liście gry niżej.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Polityka strony gry: wszystko z tego originu, nic z zewnątrz. Style inline zostają (gry ich używają). */
export const BASE_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

/** Rzeczy, które sięgają poza grę na wspólnym originie; każda wymaga łatki. */
export const FORBIDDEN = [
  { pattern: /\b(?:localStorage|sessionStorage)\.clear\s*\(/, why: 'czyści cały magazyn originu, także dane LifeXP' },
  { pattern: /\bindexedDB\.deleteDatabase\s*\(/, why: 'kasuje bazę IndexedDB (Firestore i logowanie LifeXP są w IndexedDB)' },
  { pattern: /\bcaches\.(?:delete|keys)\s*\(/, why: 'sięga do cache Service Workerów LifeXP' },
  { pattern: /\bserviceWorker\.register\s*\(/, why: 'własny Service Worker gry pod zakresem v2' },
  { pattern: /\bdocument\.cookie\b/, why: 'ciasteczka są wspólne dla originu' },
];

/** Adresy, które nie są żądaniami: przestrzenie nazw XML (SVG, XHTML, XLink). */
const ALLOWED_URL = /^https?:\/\/www\.w3\.org\//;

/**
 * Gry do skopiowania. `patches`: { file, why, find, replace } zastępuje dokładnie jedno
 * trafienie `find`; { file, why, expect } tylko sprawdza, że tekst jest (np. że reklamy
 * są wyłączone w stałej gry); { file, why, add } kopiuje plik LifeXP `add` (ścieżka od
 * katalogu repozytorium) do gry jako `file`. Łatki idą po kolei, więc `add` przed łatką,
 * która wpina dodany plik w stronę.
 */
export const GAMES = {
  wartime: {
    source: 'https://github.com/szymonrogalski098-collab/Wartime',
    include: ['index.html', 'css', 'data', 'js'],
    patches: [
      {
        file: 'css/mobile.css',
        why: 'Menu (arkusz u dołu) mieści się w ekranie i przewija: na telefonie w poziomie (360 px wysokości) górne pozycje wychodziły poza ekran i nie dało się ich stuknąć.',
        find: /(\n {2}\.dropdown \{ position: fixed; top: auto; left: calc\(8px \+ var\(--sa-l\)\); right: calc\(8px \+ var\(--sa-r\)\); bottom: calc\(8px \+ var\(--sa-b\)\); min-width: 0; z-index: 75; padding: 6px;) \}/,
        replace:
          '$1\n    max-height: calc(100vh - 16px - var(--sa-t) - var(--sa-b)); max-height: calc(100dvh - 16px - var(--sa-t) - var(--sa-b));\n    overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }',
      },
      {
        file: 'js/ui/render.js',
        why: 'Nazwy państw na mapie: szerokość każdej nazwy mierzona raz (na 100 px, potem skalowana), a czcionka ustawiana tylko dla nazw, które się rysują. Wcześniej każda klatka przesuwania mapy ustawiała czcionkę i mierzyła wszystkie nazwy, także poza ekranem — największy koszt JS klatki na telefonie.',
        find: /( {6})ctx\.font = '700 ' \+ px\.toFixed\(1\) \+ 'px ' \+ FONT_SANS;\n {6}setLetterSpacing\(track\);\n {6}var tw = ctx\.measureText\(L\.text\)\.width;\n {6}if \(tw > maxW && maxW > 0\) \{ px \*= maxW \/ tw; if \(px < 8\.5\) continue; track = px \* 0\.2; ctx\.font = '700 ' \+ px\.toFixed\(1\) \+ 'px ' \+ FONT_SANS; setLetterSpacing\(track\); tw = ctx\.measureText\(L\.text\)\.width; \}\n([\s\S]{0,400}?)( {6})placed\.push\(box\);\n/,
        replace:
          "$1// [lifexp] szerokość nazwy na 1 px czcionki, zmierzona raz (tekst z odstępem liter skaluje się liniowo)\n" +
          "$1if (L.lxW === undefined) { ctx.font = '700 100px ' + FONT_SANS; setLetterSpacing(20); L.lxW = ctx.measureText(L.text).width / 100; }\n" +
          '$1var tw = L.lxW * px;\n' +
          '$1if (tw > maxW && maxW > 0) { px *= maxW / tw; if (px < 8.5) continue; track = px * 0.2; tw = L.lxW * px; }\n' +
          '$2$3placed.push(box);\n' +
          "$3ctx.font = '700 ' + px.toFixed(1) + 'px ' + FONT_SANS;\n" +
          '$3setLetterSpacing(track);\n',
      },
      {
        file: 'js/core/goals.js',
        why: 'Udostępnia sprawdzenie misji i osiągnięć (checkMissions, checkAchievements) dla lifexp-patches.js, żeby zaliczały się od razu, a nie dopiero na końcu następnej tury.',
        find: /missions: missions, progress: progress, score: score,/,
        replace: 'missions: missions, progress: progress, checkMissions: checkMissions, checkAchievements: checkAchievements /* [lifexp] */, score: score,',
      },
      {
        file: 'js/core/world.js',
        why: 'Ustawienia wydarzeń: losowe wydarzenia gracza i AI przez WT.lifexpEvents.rollFor, gdy któreś nie jest domyślne (domyślnie kod gry bez zmian).',
        find: /( {6})var c = S\.country\(cc\);\n( {6})if \(isPlayer\(cc\)\) \{\n/,
        replace: '$&$1  if (WT.lifexpEvents && WT.lifexpEvents.rollFor(cc, PLAYER_EVENT_CHANCE, PLAYER_EVENT_GAP, AI_EVENT_CHANCE)) return; // [lifexp]\n',
      },
      {
        file: 'js/core/world.js',
        why: 'Ustawienia wydarzeń: bunt — wyłączenie i częstość (mnożnik szansy gry).',
        find: /U\.chance\(REVOLT_CHANCE\)\) revolt\(id\);/,
        replace: "U.chance(REVOLT_CHANCE * (WT.lifexpEvents ? WT.lifexpEvents.chance('revolt') : 1))) revolt(id); // [lifexp]",
      },
      {
        file: 'js/core/world.js',
        why: 'Ustawienia wydarzeń: bunt — siła (mnożnik armii powstańców).',
        find: /army: Math\.round\(U\.clamp\(pop \* 5000, 8000, 60000\)\)/,
        replace: "army: Math.round(U.clamp(pop * 5000, 8000, 60000) * (WT.lifexpEvents ? WT.lifexpEvents.strength('revolt') : 1)) /* [lifexp] */",
      },
      {
        file: 'js/core/world.js',
        why: 'Ustawienia wydarzeń: wojny koalicji — wyłączenie i częstość.',
        find: /if \(ae >= AE_WAR && U\.chance\(0\.05\)\) coalitionWar\(cc\);/,
        replace: "if (ae >= AE_WAR && U.chance(0.05 * (WT.lifexpEvents ? WT.lifexpEvents.chance('coalition') : 1))) coalitionWar(cc); // [lifexp]",
      },
      {
        file: 'js/core/world.js',
        why: 'Ustawienia wydarzeń: wybory — wyłączenie.',
        find: /( {6})if \(c\.ideology !== 'demokracja'\) return;/,
        replace: "$1if (WT.lifexpEvents && !WT.lifexpEvents.enabled('election')) return; // [lifexp]\n$&",
      },
      {
        file: 'js/core/world.js',
        why: 'Ustawienia wydarzeń: wydarzenia historyczne — wyłączenie (pominięte nie wracają po włączeniu, jak w grze).',
        find: /( {6})if \(!alive\(h\.who\) \|\| !h\.cond\(\)\) return;/,
        replace: "$1if (WT.lifexpEvents && !WT.lifexpEvents.enabled('history')) return; // [lifexp]\n$&",
      },
      {
        file: 'js/ui/ui.js',
        why: 'Błąd: po wczytaniu zapisu wydarzenie czekające na decyzję nie pokazywało się aż do końca następnej tury (i do tego czasu blokowało nowe). Wejście do gry sprawdza teraz wydarzenia (checkEvents, które potem sprawdza propozycje), a nie tylko propozycje.',
        find: /( {4})setTimeout\(checkProposals, 300\);\n( {2})\}\n( {2})UI\.enterGame = enterGame;/,
        replace: '$1setTimeout(checkEvents, 300); // [lifexp] was checkProposals; checkEvents ends with checkProposals\n$2}\n$3UI.enterGame = enterGame;',
      },
      {
        file: 'js/ui/ui.js',
        why: 'Ustawienia wydarzeń w oknie „Ustawienia gry”.',
        find: /openModal\(\{ title: icon\('sliders'\) \+ ' Ustawienia gry', body, onOpen: \(el\) => \{\n/,
        replace: "$&      if (WT.lifexpEvents) WT.lifexpEvents.mountSettings(el.querySelector('.modal-body')); // [lifexp]\n",
      },
      {
        file: 'js/ui/ui.js',
        why: 'Wyspa: zwykłe powiadomienia (toast) trafiają do wyspy u góry zamiast pasków na mapie.',
        find: /( {2})function toast\(text, kind, ms\) \{\n/,
        replace: "$&$1  if (WT.lifexpIsland) { WT.lifexpIsland.note(text, kind, ms); return; } // [lifexp]\n",
      },
      {
        file: 'js/ui/ui.js',
        why: 'Wyspa: podsumowanie tury jako karta wyspy (z powiadomieniami tej tury), bez osobnego okna i bez znikania po 7 s na telefonie.',
        find: /( {4})el\.innerHTML = h;\n {4}el\.classList\.remove\('hidden'\);\n {4}clearTimeout\(S\.tsTimer\);\n {4}if \(isMobile\(\)\) S\.tsTimer/,
        replace: "$1el.innerHTML = h;\n$1if (WT.lifexpIsland) WT.lifexpIsland.summary(el); else el.classList.remove('hidden'); // [lifexp]\n$1clearTimeout(S.tsTimer);\n$1if (isMobile() && !WT.lifexpIsland) S.tsTimer",
      },
      {
        file: 'js/ui/ui.js',
        why: 'Wyspa: propozycje dyplomatyczne jako decyzje w wyspie (wszystkie naraz), nie okno na cały ekran.',
        find: /( {4})const g = G\(\); if \(!g \|\| !S\.inGame \|\| S\.proposalOpen\) return;\n/,
        replace: '$1if (WT.lifexpIsland && WT.lifexpIsland.decisions()) return; // [lifexp]\n$&',
      },
      {
        file: 'js/ui/ui.js',
        why: 'Wyspa: wydarzenia świata (decyzje) w wyspie razem z propozycjami.',
        find: /( {4})const g = G\(\); if \(!g \|\| !S\.inGame \|\| S\.proposalOpen \|\| !WT\.world\) return;\n/,
        replace: '$1if (WT.lifexpIsland && WT.lifexpIsland.decisions()) return; // [lifexp]\n$&',
      },
      {
        file: 'js/ui/ui.js',
        why: 'Wyspa: decyzje dalej wstrzymują koniec tury (jak wcześniej okna) — koniec tury rozwija je w wyspie.',
        find: /( {4})if \(S\.modals\.length\) \{ toast\('Najpierw odpowiedz na otwarte okno'/,
        replace: "$1if (WT.lifexpIsland && WT.lifexpIsland.blockEndTurn()) return; // [lifexp]\n$&",
      },
      {
        file: 'js/ui/ui.js',
        why: 'Wyspa: karty decyzji potrzebują stanu UI, odświeżania i tekstu propozycji (UI.lifexp).',
        find: /( {2})UI\.checkProposals = checkProposals;\n/,
        replace: '$&$1UI.lifexp = { S: S, refreshAll: refreshAll, proposalText: proposalText, PROPOSAL_TITLES: PROPOSAL_TITLES, call: call, icon: icon }; // [lifexp]\n',
      },
      {
        file: 'js/ui/ui.js',
        why: 'Ruch wojsk tylko przeciąganiem: stuknięcie innej prowincji albo obcej armii przy zaznaczonej armii nie otwiera rozkazu marszu — pokazuje panel prowincji (stuknięcie własnej armii ją zaznacza).',
        find: /( {4})const selU = unitObj\(S\.sel\);\n {4}if \(unit\) \{\n {6}if \(unit\.owner === me\(\) \|\| !selU \|\| selU\.owner !== me\(\)\) \{ onUnitClick\(unit\); return; \}\n {6}prov = unit\.prov;\n {4}\}\n {4}const t = unit \? prov : orderTarget\(prov, sea\);\n {4}if \(selU && selU\.owner === me\(\) && t >= 0 && t !== selU\.prov\) \{ openOrderBar\(t\); return; \}\n/,
        replace: '$1// [lifexp] a tap never orders a march: own army = select it, anything else = its info; move by dragging\n$1if (unit) { onUnitClick(unit); return; }\n',
      },
      {
        file: 'js/ui/ui.js',
        why: 'Ruch wojsk przeciąganiem: upuszczenie na prowincji startowej anuluje (wcześniej otwierało rozkaz do tej samej prowincji).',
        find: /( {4})if \(t >= 0 && S\.sel\) openOrderBar\(t\);\n {4}else R\(\)\.view\.preview = null;/,
        replace: "$1if (t >= 0 && S.sel && t !== u.prov) openOrderBar(t); // [lifexp] dropped back on the start = cancel\n$1else { R().view.preview = null; R().requestDraw(); }",
      },
      {
        file: 'js/ui/ui.js',
        why: 'Ruch wojsk tylko przeciąganiem: podpowiedzi gry (stuknięcie celu) zgodne z nowym sterowaniem — pomoc „Sterowanie”.',
        find: /\['Przeciągnij armię', 'Rozkaz ruchu'\], \['Armia zaznaczona \+ stuknij cel', 'Rozkaz ruchu \(pasek z suwakiem\)'\]\);/,
        replace: "['Przeciągnij armię', 'Rozkaz ruchu (pasek z suwakiem)'], ['Stuknięcie prowincji przy zaznaczonej armii', 'Informacje o prowincji, bez ruchu']); // [lifexp]",
      },
      {
        file: 'js/ui/ui.js',
        why: 'Ruch wojsk tylko przeciąganiem: podpowiedź po zaznaczeniu armii.',
        find: /toast\('Stuknij prowincję docelową albo przeciągnij jednostkę na cel', '', 2600\);/,
        replace: "toast('Przeciągnij jednostkę na prowincję docelową, żeby wydać rozkaz', '', 2600); // [lifexp]",
      },
      {
        file: 'js/ui/ui.js',
        why: 'Ruch wojsk tylko przeciąganiem: podpowiedź w panelu armii.',
        find: /'Przeciągnij armię na cel lub stuknij prowincję docelową, aby wydać rozkaz\.'/,
        replace: "'Przeciągnij armię na prowincję docelową, aby wydać rozkaz.' /* [lifexp] */",
      },
      {
        file: 'js/ui/ui.js',
        why: 'Ruch wojsk tylko przeciąganiem: podpowiedź w dymku armii.',
        find: /'Przeciągnij na cel lub stuknij armię, potem cel'/,
        replace: "'Przeciągnij na cel, aby wydać rozkaz' /* [lifexp] */",
      },
      {
        file: 'js/ui/ui.js',
        why: 'Mniej powiadomień: wiadomości z końca tury (gra pokazywała do 4 pasków i „+N”) idą do wyspy jako jedna karta podsumowania z ważnymi na górze i resztą w grupach, albo najwyżej dwa banery; reszta trafia do dziennika (kropka z liczbą).',
        find: /( {4})mine\.slice\(0, 4\)\.forEach\(\(t\) => toast\(t, classifyText\(t\), 5000\)\);\n/,
        replace: '$1if (WT.lifexpIsland) { WT.lifexpIsland.turnNews(mine.map((t) => ({ text: t, tone: classifyText(t) }))); return; } // [lifexp]\n$&',
      },
      {
        file: 'lifexp-island.js',
        why: 'Wyspa (skrypt LifeXP): powiadomienia, podsumowanie tury i decyzje w jednym miejscu u góry ekranu, w kolejce, bez zasłaniania mapy.',
        add: 'scripts/vendor-patches/wartime/lifexp-island.js',
      },
      {
        file: 'index.html',
        why: 'Wpina lifexp-island.js przed js/main.js.',
        find: /<script src="js\/main\.js"><\/script>/,
        replace: '<script src="lifexp-island.js"></script>\n  $&',
      },
      {
        file: 'lifexp-patches.js',
        why: 'Łatki LifeXP (skrypt): misje zaliczane od razu (zmiana właściciela prowincji, pokój, aneksja, wasal, wczytanie zapisu) i ustawienia wydarzeń losowych (WT.lifexpEvents).',
        add: 'scripts/vendor-patches/wartime/lifexp-patches.js',
      },
      {
        file: 'lifexp-patches.css',
        why: 'Łatki LifeXP (styl): sekcja ustawień wydarzeń, wygodna na telefonie.',
        add: 'scripts/vendor-patches/wartime/lifexp-patches.css',
      },
      {
        file: 'index.html',
        why: 'Wpina lifexp-patches.css po stylach gry.',
        find: /<link rel="stylesheet" href="css\/mobile\.css">/,
        replace: '$&\n  <link rel="stylesheet" href="lifexp-patches.css">',
      },
      {
        file: 'index.html',
        why: 'Wpina lifexp-patches.js po skryptach gry, przed js/main.js (start).',
        find: /<script src="js\/main\.js"><\/script>/,
        replace: '<script src="lifexp-patches.js"></script>\n  $&',
      },
    ],
  },
  gridlock: {
    source: 'https://github.com/szymonrogalski098-collab/gridlock',
    include: ['index.html', 'cube_master.css', 'js'],
    patches: [
      {
        file: 'index.html',
        why: 'Bez CrazyGames SDK: zewnętrzny skrypt platformy z reklamami. Bez niego js/sdk.js działa „standalone”, a reklamy i nagrody za reklamy się nie pokazują.',
        find: /<!-- \[2\.0-sdk\] CrazyGames SDK\.[\s\S]*?-->\s*<script src="https:\/\/sdk\.crazygames\.com\/crazygames-sdk-v3\.js"><\/script>\n?/,
        replace: '',
      },
      {
        file: 'js/main.js',
        why: '„Reset” gry kasuje tylko jej klucze (cm_*), nie cały localStorage wspólny z LifeXP.',
        find: /localStorage\.clear\(\);/,
        replace:
          "Object.keys(localStorage).filter((k) => k.startsWith('cm_')).forEach((k) => localStorage.removeItem(k));",
      },
      {
        file: 'js/constants.js',
        why: 'Reklamy i nagrody za reklamy wyłączone w samej grze (ADS_ENABLED = false).',
        expect: /\bconst ADS_ENABLED = false;/,
      },
      {
        file: 'lifexp-polish.css',
        why: 'Szlif LifeXP (styl): ukryte ekrany bez animacji (mniej przeliczeń stylu w grze), płótno planszy w rozmiarze planszy, dotyk bez zaznaczania i zoomu, pierścień po skoku, błysk i wstrząs przy śmierci, ograniczony ruch przy prefers-reduced-motion.',
        add: 'scripts/vendor-patches/gridlock/lifexp-polish.css',
      },
      {
        file: 'lifexp-polish.js',
        why: 'Szlif LifeXP (skrypt): ostra plansza na ekranach o dużej gęstości pikseli (do 2×), skok od razu przy dotknięciu zamiast przy puszczeniu palca, efekty pierścienia i trafienia.',
        add: 'scripts/vendor-patches/gridlock/lifexp-polish.js',
      },
      {
        file: 'index.html',
        why: 'Wpina lifexp-polish.css po stylu gry.',
        find: /<\/head>/,
        replace: '<link rel="stylesheet" href="lifexp-polish.css">\n</head>',
      },
      {
        file: 'index.html',
        why: 'Wpina lifexp-polish.js przed skryptami gry (płótno ostre od pierwszej klatki).',
        find: /<script src="js\/constants\.js[^"]*"><\/script>/,
        replace: '<script src="lifexp-polish.js"></script>\n$&',
      },
      {
        file: 'js/board-render.js',
        why: 'Pamięć podręczna wyglądu kostki rysowana w gęstości ekranu (lifexpHiDpiCanvas z lifexp-polish.js), żeby kostka nie była rozmyta na telefonie.',
        find: /skinCache = document\.createElement\('canvas'\);/,
        replace:
          "skinCache = window.lifexpHiDpiCanvas ? window.lifexpHiDpiCanvas(document.createElement('canvas')) : document.createElement('canvas'); // [lifexp]",
      },
    ],
  },
};

function fail(message) {
  console.error(`vendor-game: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = { positional: [], out: null, allowDirty: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') args.out = argv[++i];
    else if (argv[i] === '--allow-dirty') args.allowDirty = true;
    else args.positional.push(argv[i]);
  }
  return args;
}

function git(dir, ...args) {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
}

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.')) return [];
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(full) : [full];
  });
}

const TEXT = new Set(['.html', '.htm', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.xml', '.webmanifest']);

/** Wstawia CSP zaraz po <meta charset>, albo na początku <head>. */
export function withCsp(html, csp = BASE_CSP) {
  if (/http-equiv=["']Content-Security-Policy["']/i.test(html)) {
    throw new Error('strona ma już własną Content-Security-Policy; połącz ją ręcznie z BASE_CSP');
  }
  // Bez <link rel="icon"> przeglądarka pyta o /favicon.ico, którego strona nie ma (404 w konsoli).
  const icon = /<link[^>]+rel=["'](?:shortcut )?icon["']/i.test(html) ? '' : '\n<link rel="icon" href="data:,">';
  const meta = `<meta http-equiv="Content-Security-Policy" content="${csp}">${icon}`;
  const charset = html.match(/<meta charset=[^>]*>/i);
  if (charset) return html.replace(charset[0], `${charset[0]}\n${meta}`);
  const head = html.match(/<head[^>]*>/i);
  if (!head) throw new Error('brak <head>, nie ma gdzie wpisać CSP');
  return html.replace(head[0], `${head[0]}\n${meta}`);
}

/** Adresy hostów spoza originu w tekście pliku. */
export function externalUrls(text) {
  return [...text.matchAll(/\b(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s"'`)<>]*/gi)]
    .map((m) => m[0])
    .filter((url) => /^https?:/i.test(url) || /^\/\/[a-z0-9-]+\.[a-z]/i.test(url))
    .filter((url) => !ALLOWED_URL.test(url));
}

function applyPatches(outDir, patches) {
  for (const patch of patches) {
    const file = path.join(outDir, patch.file);
    if (patch.add) {
      if (fs.existsSync(file)) fail(`łatka „${patch.why}”: gra ma już plik ${patch.file} — zmień nazwę pliku LifeXP`);
      const from = path.join(ROOT, patch.add);
      if (!fs.existsSync(from)) fail(`łatka „${patch.why}”: brak pliku LifeXP ${patch.add}`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.copyFileSync(from, file);
      continue;
    }
    if (!fs.existsSync(file)) fail(`łatka „${patch.why}”: brak pliku ${patch.file}`);
    const text = fs.readFileSync(file, 'utf8');
    const global = new RegExp(patch.find?.source ?? patch.expect.source, 'g');
    const hits = [...text.matchAll(global)].length;
    if (hits !== 1) fail(`łatka „${patch.why}”: ${hits} trafień w ${patch.file} zamiast 1 — gra się zmieniła, popraw łatkę`);
    if (patch.find) fs.writeFileSync(file, text.replace(patch.find, patch.replace));
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const [id, sourceArg] = args.positional;
  const game = GAMES[id];
  if (!id || !sourceArg) fail(`użycie: node scripts/vendor-game.mjs <${Object.keys(GAMES).join('|')}> <katalog-źródła>`);
  if (!game) fail(`nieznana gra „${id}”; znane: ${Object.keys(GAMES).join(', ')}`);
  const source = path.resolve(sourceArg);
  if (!fs.existsSync(path.join(source, 'index.html'))) fail(`${source} nie ma index.html`);

  let commit;
  try {
    commit = git(source, 'rev-parse', 'HEAD');
  } catch {
    fail(`${source} nie jest repozytorium git`);
  }
  if (git(source, 'status', '--porcelain') && !args.allowDirty) {
    fail(`${source} ma niezapisane zmiany; VENDORED.json musi wskazywać commit, który skopiowano (--allow-dirty tylko do prób)`);
  }

  const outDir = path.resolve(args.out ?? path.join(ROOT, 'v2', 'public', 'games', id));
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  for (const entry of game.include) {
    const from = path.join(source, entry);
    if (!fs.existsSync(from)) fail(`w źródle nie ma „${entry}” z listy include`);
    fs.cpSync(from, path.join(outDir, entry), { recursive: true, filter: (p) => !path.basename(p).startsWith('.') });
  }

  applyPatches(outDir, game.patches);

  const files = listFiles(outDir);
  const external = [];
  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    if (!TEXT.has(ext)) continue;
    let text = fs.readFileSync(file, 'utf8');
    if (ext === '.html' || ext === '.htm') {
      text = withCsp(text, game.csp ?? BASE_CSP);
      fs.writeFileSync(file, text);
    }
    for (const url of externalUrls(text)) external.push(`${path.relative(outDir, file)}: ${url}`);
    for (const { pattern, why } of FORBIDDEN) {
      if (pattern.test(text)) external.push(`${path.relative(outDir, file)}: ${pattern.source} — ${why}`);
    }
  }
  if (external.length) {
    fs.rmSync(outDir, { recursive: true, force: true });
    fail(`gra odwołuje się do zewnętrznych hostów albo sięga poza siebie (dodaj łatkę):\n  ${[...new Set(external)].join('\n  ')}`);
  }

  const vendored = {
    game: id,
    source: game.source,
    commit,
    vendoredAt: new Date().toISOString(),
    dirty: Boolean(args.allowDirty && git(source, 'status', '--porcelain')),
    include: game.include,
    patches: game.patches.map((p) => `${p.file}: ${p.why}`),
    csp: game.csp ?? BASE_CSP,
    files: files.length,
  };
  fs.writeFileSync(path.join(outDir, 'VENDORED.json'), JSON.stringify(vendored, null, 2) + '\n');
  const bytes = files.reduce((sum, f) => sum + fs.statSync(f).size, 0);
  console.log(`${id}: ${files.length} plików (${(bytes / 1024 / 1024).toFixed(1)} MB) z ${commit.slice(0, 7)} → ${path.relative(ROOT, outDir) || outDir}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
