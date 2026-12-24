/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import { VitePWA, type ManifestOptions } from 'vite-plugin-pwa';
import { dictionaryParts } from './tools/dictionary-parts';
import { bundleBudget } from './tools/bundle-budget.ts';
import { shellCopies } from './tools/shell-copies.ts';
import { startFilesPlugin } from './tools/start-files.ts';

/** The web app manifest (manifest.json, at v1's old address). */
const MANIFEST: Partial<ManifestOptions> = {
  name: 'LifeXP',
  short_name: 'LifeXP',
  description: 'Zarabiaj punkty za produktywność i obowiązki, zamieniaj je na realne pieniądze.',
  lang: 'pl',
  start_url: './',
  scope: './',
  display: 'standalone',
  background_color: '#0e0f13',
  theme_color: '#0e0f13',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    // v1's maskable icon, so an installed app's icon does not change at the cutover.
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

const startFiles = startFilesPlugin();

export default defineConfig({
  // Relative base: the same build works at /lifexp-app/ on GitHub Pages and at any path in
  // local previews and tests (copies in other folders say where the root is: tools/shell-copies.ts).
  base: './',
  plugins: [
    // Each screen brings its own Polish texts (tools/dictionary-parts.ts).
    dictionaryParts(),
    preact(),
    // The start-up JS and CSS stay within budget (docs/v2/PERF.md).
    bundleBudget(),
    // What the app needs to open: hinted in index.html, installed first (tools/start-files.ts).
    startFiles.plugin,
    // The shell also at v1's old addresses and at /v2/, in place (tools/shell-copies.ts).
    shellCopies(MANIFEST),
    // Service Worker (src/sw.ts) and the web app manifest (docs/v2/PLAN.md 4.8, stage 1f).
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // Registered by src/app/pwa.ts: the plugin's own helper reloads pages on update.
      injectRegister: false,
      injectManifest: {
        // Classic script: module Service Workers are too new on older iPhones.
        rollupFormat: 'iife',
        // Workbox passes the extra field through to src/sw.ts.
        manifestTransforms: [startFiles.markLater],
        globPatterns: ['**/*.{js,css,html,woff2,png,webmanifest,json}'],
        // Vendored games (public/games, stage g-1) are cached when first played, not
        // installed with the app: Wartime alone is ~4.5 MB (src/sw.ts). The same for the opt-in
        // reader's pdf.js, JSZip and Literata.
        // Manrope's Cyrillic, Greek and Vietnamese files are fetched only for text in those
        // scripts (unicode-range), so Polish and English never need them (docs/v2/PERF.md).
        globIgnores: [
          'games/**',
          'assets/reader-pdf-*',
          'assets/reader-epub-*',
          'assets/pdf.worker*',
          'assets/literata-*',
          'assets/manrope-cyrillic-*',
          'assets/manrope-greek-*',
          'assets/manrope-vietnamese-*',
        ],
      },
      // The address v1's manifest had: an installed v1 app keeps its identity (start_url ./)
      // and picks up this one at the cutover (PLAN.md 9.1, C3).
      manifestFilename: 'manifest.json',
      manifest: MANIFEST,
    }),
  ],
  define: {
    // The commit in CI (Deploy, Tests), "dev" elsewhere; exusTurn logs it with each turn.
    __LIFEXP_CLIENT_VERSION__: JSON.stringify(`v2-${(process.env.GITHUB_SHA ?? 'dev').slice(0, 7)}`),
  },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.ts', 'tools/**/*.test.ts'],
  },
});
