/**
 * Składa stronę GitHub Pages:
 *   /      — zbudowane v2 (najpierw: npm run build --prefix v2): index.html, sw.js (Service
 *            Worker, który przejął też zainstalowane PWA v1), manifest.json, assets/, gry
 *            w /games/<id>/ (v2/public/games) oraz kopie powłoki pod starymi adresami
 *            (app.html, verify.html, parent.html, fps.html, v1/, v2/), żeby zainstalowane
 *            aplikacje otwierały v2 na miejscu, bez przekierowania poza swój zakres
 *            (v2/tools/shell-copies.ts),
 *   /      — oraz site/: v1/sw.js i v2/sw.js, które wycofują stare Service Workery.
 *
 * Po złożeniu skrypt sprawdza, że strona, stare adresy i gry są na miejscu. Brak
 * czegokolwiek = błąd, zanim trafi to na produkcję.
 *
 * Uruchomienie: node scripts/build-site.js [--out _site]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const outArg = process.argv.indexOf('--out');
const OUT = path.resolve(ROOT, outArg > -1 ? process.argv[outArg + 1] : '_site');
const V2_DIST = path.join(ROOT, 'v2', 'dist');
const SITE = path.join(ROOT, 'site');

/** Stare adresy w katalogu głównym, które muszą dalej działać (kopie powłoki z v2/dist i site/). */
const OLD_ADDRESSES = ['app.html', 'verify.html', 'parent.html', 'fps.html', 'v1/index.html', 'v1/app.html', 'v1/verify.html', 'v1/parent.html', 'v1/fps.html', 'v1/manifest.json', 'v1/sw.js', 'v2/index.html', 'v2/manifest.webmanifest', 'v2/sw.js'];

function assemble() {
  if (!fs.existsSync(path.join(V2_DIST, 'index.html'))) {
    throw new Error('Brak v2/dist/index.html — najpierw: npm run build --prefix v2');
  }
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  fs.cpSync(V2_DIST, OUT, { recursive: true });
  for (const name of fs.readdirSync(SITE)) {
    const target = path.join(OUT, name);
    // errorOnExist: plik z site/ nie może po cichu nadpisać pliku z builda.
    fs.cpSync(path.join(SITE, name), target, { recursive: true, force: false, errorOnExist: true });
  }
}

function missingReferences() {
  const missing = new Set();
  const expect = (target, from) => {
    if (target && !fs.existsSync(target)) missing.add(`${path.relative(OUT, target)} (z ${path.relative(OUT, from)})`);
  };

  // 1. Strona, Service Worker, manifest i stare adresy.
  for (const file of ['index.html', 'sw.js', 'manifest.json', ...OLD_ADDRESSES]) expect(path.join(OUT, file), OUT);

  // 2. Gry (v2/public/games → /games/<id>/): każda ze stroną z CSP i z metryczką:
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
    console.error(`Złożonej stronie brakuje plików:\n  ${missing.join('\n  ')}`);
    process.exit(1);
  }
  const count = fs.readdirSync(OUT).length;
  console.log(`Strona złożona w ${path.relative(ROOT, OUT) || '.'} (${count} wpisów w katalogu głównym).`);
}

if (require.main === module) {
  try { main(); } catch (e) { console.error(e.message); process.exit(1); }
}
