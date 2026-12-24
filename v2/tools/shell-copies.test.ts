import { expect, test } from 'vitest';
import { legacyV2Manifest, SHELL_COPIES, shellCopy } from './shell-copies';

const INDEX = `<!doctype html>
<html lang="pl">
  <head>
    <link rel="icon" type="image/png" href="icon-192.png" />
    <script type="module" crossorigin src="./assets/index-A.js"></script>
    <link rel="stylesheet" crossorigin href="./assets/index-B.css">
    <link rel="preconnect" href="https://fonts.example">
  <link rel="manifest" href="./manifest.json"></head>
  <body><div id="app"></div></body>
</html>`;

const copy = (file: string) => shellCopy(INDEX, SHELL_COPIES.find((c) => c.file === file)!);

test('app.html: the same shell, the root named, and the root address shown before the app starts', () => {
  const html = copy('app.html');
  expect(html).toContain('<meta name="lifexp-app-root" content="./">');
  expect(html).toContain('src="./assets/index-A.js"');
  expect(html).toContain('href="./manifest.json"');
  // No redirect: the address is changed in place (history.replaceState), not loaded again.
  expect(html).toContain('history.replaceState');
  expect(html).not.toMatch(/location\.(replace|assign)|http-equiv="refresh"/);
});

test('parent.html opens the parent view', () => {
  expect(copy('parent.html')).toContain('"#/parent"');
});

test('v2/: every page-relative reference points into the root, with its own manifest', () => {
  const html = copy('v2/index.html');
  expect(html).toContain('<meta name="lifexp-app-root" content="../">');
  expect(html).toContain('src="../assets/index-A.js"');
  expect(html).toContain('href="../assets/index-B.css"');
  expect(html).toContain('href="../icon-192.png"');
  expect(html).toContain('href="https://fonts.example"');
  expect(html).toContain('<link rel="manifest" href="./manifest.webmanifest">');
  // The address stays under v2/ (inside the installed app's old scope).
  expect(html).not.toContain('replaceState');
});

test("the /v2/ manifest keeps the installed app's identity (start_url) and widens its scope to the site", () => {
  const root = { name: 'LifeXP', start_url: './', scope: './', icons: [{ src: 'icon-192.png', sizes: '192x192' }] };
  const legacy = legacyV2Manifest(root);
  expect(legacy).toMatchObject({ name: 'LifeXP', start_url: './', scope: '../' });
  expect(legacy).not.toHaveProperty('id');
  expect(legacy.icons).toEqual([{ src: '../icon-192.png', sizes: '192x192' }]);
  // Resolved against /lifexp-app/v2/manifest.webmanifest: start /lifexp-app/v2/ inside scope /lifexp-app/.
  const base = 'https://x.github.io/lifexp-app/v2/manifest.webmanifest';
  expect(new URL(String(legacy.start_url), base).pathname).toBe('/lifexp-app/v2/');
  expect(new URL(String(legacy.scope), base).pathname).toBe('/lifexp-app/');
});

test('v1/ (closed in rel-4): the shell in place, its games address opens the games', () => {
  const html = copy('v1/app.html');
  expect(html).toContain('<meta name="lifexp-app-root" content="../">');
  expect(html).toContain('src="../assets/index-A.js"');
  expect(html).toContain('<link rel="manifest" href="./manifest.json">');
  expect(html).not.toContain('replaceState');
  expect(copy('v1/fps.html')).toContain('"#/games"');
  expect(copy('fps.html')).toContain('"#/games"');
});
