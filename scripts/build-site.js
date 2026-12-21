/**
 * Składa stronę GitHub Pages po cutoverze (PLAN.md 9.1, C3):
 *   /      — zbudowane v2 (najpierw: npm run build --prefix v2): index.html, sw.js (Service
 *            Worker v2, który przejmuje zainstalowane PWA v1 z zakresu /), manifest.json,
 *            assets/, gry w /games/<id>/ (v2/public/games),
 *            oraz kopie powłoki v2 pod starymi adresami (app.html, verify.html, parent.html,
 *            v2/ z własnym manifestem), żeby zainstalowane aplikacje otwierały v2 na miejscu,
 *            bez przekierowania poza swój zakres (v2/tools/shell-copies.ts),
 *   /      — oraz site/: fps.html → v1/fps.html i v2/sw.js (wycofuje stary Service Worker /v2/),
 *   /v1/   — v1 z katalogu v1/, bez żadnych zmian, jako zapasowa wersja z własnym SW.
 *
 * Po złożeniu skrypt sprawdza, że v1 ma wszystko, czego używa: pliki z listy Service
 * Workera, lokalne src/href w HTML i importy modułów JS, a v2 i przekierowania są na
 * miejscu. Brak czegokolwiek = błąd, zanim trafi to na produkcję.
 *
 * Uruchomienie: node scripts/build-site.js [--out _site]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const outArg = process.argv.indexOf('--out');
const OUT = path.resolve(ROOT, outArg > -1 ? process.argv[outArg + 1] : '_site');
const V1 = path.join(ROOT, 'v1');
const V2_DIST = path.join(ROOT, 'v2', 'dist');
const SITE = path.join(ROOT, 'site');
const OUT_V1 = path.join(OUT, 'v1');

/** Stare adresy w katalogu głównym, które muszą dalej działać (kopie powłoki z v2/dist i site/). */
const OLD_ADDRESSES = ['app.html', 'verify.html', 'parent.html', 'fps.html', 'v2/index.html', 'v2/manifest.webmanifest', 'v2/sw.js'];

function assemble() {
  if (!fs.existsSync(path.join(V2_DIST, 'index.html'))) {
    throw new Error('Brak v2/dist/index.html — najpierw: npm run build --prefix v2');
  }
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  fs.cpSync(V2_DIST, OUT, { recursive: true });
  for (const name of fs.readdirSync(SITE)) {
    const target = path.join(OUT, name);
    if (fs.existsSync(target) && !fs.statSync(target).isDirectory()) throw new Error(`site/${name} nadpisałby plik v2`);
    fs.cpSync(path.join(SITE, name), target, { recursive: true });
  }
  fs.cpSync(V1, OUT_V1, { recursive: true });
}

// Lokalna ścieżka z atrybutu/importu → ścieżka pliku w OUT, albo null dla adresów zewnętrznych.
function localTarget(ref, fromFile) {
  if (!ref || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref) || ref.includes('${')) return null;
  const clean = ref.split(/[?#]/)[0];
  if (!clean) return null;
  const base = clean.startsWith('/') ? OUT : path.dirname(fromFile);
  return path.join(base, clean.replace(/^\//, ''));
}

function missingReferences() {
  const missing = new Set();
  const expect = (target, from) => {
    if (target && !fs.existsSync(target)) missing.add(`${path.relative(OUT, target)} (z ${path.relative(OUT, from)})`);
  };

  // 1. Pliki precache'owane przez Service Worker v1.
  const swPath = path.join(OUT_V1, 'sw.js');
  const sw = fs.readFileSync(swPath, 'utf8');
  for (const list of ['STATIC', 'HTML']) {
    const m = sw.match(new RegExp(`const ${list}\\s*=\\s*\\[([^\\]]*)\\]`));
    if (!m) throw new Error(`Nie znaleziono listy ${list} w v1/sw.js`);
    for (const [, file] of m[1].matchAll(/'([^']+)'/g)) expect(path.join(OUT_V1, file), swPath);
  }

  // 2. Lokalne src/href w HTML i importy w JS v1 (także w <script type="module"> wewnątrz HTML).
  const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g;
  const ASSET_LITERAL = /['"`]((?:\.\/)?[\w./-]+\.(?:html|js|json|css|png|svg|webmanifest))[?#'"`]/g;
  for (const name of fs.readdirSync(OUT_V1)) {
    const file = path.join(OUT_V1, name);
    const ext = path.extname(name);
    if (ext !== '.html' && ext !== '.js') continue;
    const text = fs.readFileSync(file, 'utf8');
    if (ext === '.html') {
      for (const [, ref] of text.matchAll(/\s(?:src|href)=["']([^"']+)["']/g)) expect(localTarget(ref, file), file);
    }
    for (const [, ref] of text.matchAll(IMPORT)) expect(localTarget(ref, file), file);
    // Nazwy plików w literałach, np. clients.openWindow('app.html') albo register('sw.js').
    for (const [, ref] of text.matchAll(ASSET_LITERAL)) expect(localTarget(ref, file), file);
  }

  // 3. v2 w katalogu głównym (strona, Service Worker, manifest) i przekierowania starych adresów.
  for (const file of ['index.html', 'sw.js', 'manifest.json', ...OLD_ADDRESSES]) expect(path.join(OUT, file), OUT);

  // 4. Gry v2 (v2/public/games → /games/<id>/): każda ze stroną z CSP i z metryczką:
  //    kopia (scripts/vendor-game.mjs) ma VENDORED.json, który mówi, skąd i z którego
  //    commitu jest; gra LifeXP pisana w tym repo (Flappy Bird) ma GAME.json z
  //    "source": "lifexp", zamiast udawać kopię. Katalog zaczynający się od "_" (np. _engine,
  //    wspólny silnik Wave Rush i Ship Rush) to kod współdzielony przez gry, nie gra: nie ma
  //    własnej strony.
  const gamesDir = path.join(OUT, 'games');
  if (fs.existsSync(gamesDir)) {
    for (const id of fs.readdirSync(gamesDir)) {
      const dir = path.join(gamesDir, id);
      if (!fs.statSync(dir).isDirectory()) continue;
      if (id.startsWith('_')) {
        if (fs.existsSync(path.join(dir, 'index.html'))) missing.add(`${path.relative(OUT, dir)}: kod współdzielony nie może mieć strony (index.html)`);
        continue;
      }
      const page = path.join(dir, 'index.html');
      expect(page, dir);
      if (fs.existsSync(page) && !/http-equiv=["']Content-Security-Policy["']/i.test(fs.readFileSync(page, 'utf8'))) {
        missing.add(`${path.relative(OUT, page)}: brak Content-Security-Policy`);
      }
      if (!fs.existsSync(path.join(dir, 'VENDORED.json')) && gameSource(dir) !== 'lifexp') {
        missing.add(`${path.relative(OUT, dir)}/VENDORED.json (albo GAME.json z "source": "lifexp")`);
      }
    }
  }
  return [...missing].sort();
}

/** "source" z GAME.json gry pisanej w tym repo, albo null. */
function gameSource(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'GAME.json'), 'utf8')).source ?? null;
  } catch {
    return null;
  }
}

function main() {
  assemble();
  const missing = missingReferences();
  if (missing.length) {
    console.error(`Złożona strona nie ma plików, których używa v1:\n  ${missing.join('\n  ')}`);
    process.exit(1);
  }
  const count = fs.readdirSync(OUT).length;
  console.log(`Strona złożona w ${path.relative(ROOT, OUT) || '.'}: v2 w katalogu głównym (${count} wpisów), v1 w /v1/.`);
}

if (require.main === module) {
  try { main(); } catch (e) { console.error(e.message); process.exit(1); }
}

module.exports = { localTarget };
