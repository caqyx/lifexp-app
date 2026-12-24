// The app shell at its old addresses (PLAN.md 9.1, C3 fix "pasek u góry"): an installed
// app keeps the scope and start page it was installed with. v1 apps start at ./ or
// app.html, apps installed while v2 lived under /v2/ start at v2/ with scope v2/. A
// redirect from there to the root is a navigation out of that scope, and the app window
// shows a browser bar ("https://… · Dziś · LifeXP ✕"). So each old address serves the
// v2 shell itself, in place: index.html, with what differs from it.
import type { Plugin } from 'vite';

export interface ShellCopy {
  /** Where the copy is written, relative to dist. */
  file: string;
  /** The site root relative to the copy (the app's assets, sw.js and routes live there). */
  root: './' | '../';
  /** The screen the old address meant, when it is not Today. */
  hash?: string;
  /** Show the root's own address once the shell is up (same folder only: no navigation). */
  canonical?: boolean;
  /** A manifest of its own for an app installed from this address (keeps its identity). */
  manifest?: string;
}

export const SHELL_COPIES: readonly ShellCopy[] = [
  { file: 'app.html', root: './', canonical: true },
  { file: 'verify.html', root: './', canonical: true },
  { file: 'parent.html', root: './', hash: '#/parent', canonical: true },
  // v1's FPS game is gone with v1 (rel-4): its address opens the games of v2.
  { file: 'fps.html', root: './', hash: '#/games', canonical: true },
  { file: 'v2/index.html', root: '../', manifest: 'manifest.webmanifest' },
  // v1 as it was under /v1/ after the cutover, until rel-4.
  { file: 'v1/index.html', root: '../', manifest: 'manifest.json' },
  { file: 'v1/app.html', root: '../', manifest: 'manifest.json' },
  { file: 'v1/verify.html', root: '../', manifest: 'manifest.json' },
  { file: 'v1/parent.html', root: '../', hash: '#/parent', manifest: 'manifest.json' },
  { file: 'v1/fps.html', root: '../', hash: '#/games', manifest: 'manifest.json' },
];

/** The meta tag lib/app-root.ts reads: where the app's root is, relative to this page. */
export const APP_ROOT_META = 'lifexp-app-root';

/** index.html → the copy at `copy.file`. */
export function shellCopy(indexHtml: string, copy: ShellCopy): string {
  let html = indexHtml;
  if (copy.root === '../') {
    // Every page-relative reference of the built index.html points into the root.
    html = html.replace(/(\s(?:src|href)=")(?!https?:|data:|#|\/)(?:\.\/)?/g, '$1../');
  }
  if (copy.manifest) html = html.replace(/<link rel="manifest" href="[^"]*">/, `<link rel="manifest" href="./${copy.manifest}">`);
  const head: string[] = [`<meta name="${APP_ROOT_META}" content="${copy.root}">`];
  const target = copy.canonical ? 'location.pathname.replace(/[^/]*$/, "")' : 'location.pathname';
  if (copy.hash || copy.canonical) {
    const hash = copy.hash ? JSON.stringify(copy.hash) : '""';
    // Before the app starts: the screen the old address meant, and (same folder) the
    // root's address. history.replaceState changes the address without loading anything.
    head.push(
      `<script>(function(){var h=location.hash||${hash};history.replaceState(history.state,"",${target}+location.search+h)})()</script>`,
    );
  }
  return html.replace('<head>', `<head>\n    ${head.join('\n    ')}`);
}

/**
 * The manifest of an app installed from another folder (v2 while it lived under /v2/, v1 under /v1/): the same start page (so the
 * same identity: Chrome's id is the start_url when no id is given) with the scope widened
 * to the whole site, so the root is no longer "outside the app".
 */
export function legacyV2Manifest(rootManifest: object): Record<string, unknown> {
  const icons = ((rootManifest as { icons?: { src: string }[] }).icons ?? []);
  return {
    ...rootManifest,
    start_url: './',
    scope: '../',
    icons: icons.map((icon) => ({ ...icon, src: `../${icon.src}` })),
  };
}

/** Writes the copies (and the /v2/ manifest) next to the built index.html. */
export function shellCopies(manifest: object): Plugin {
  return {
    name: 'lifexp-shell-copies',
    enforce: 'post',
    generateBundle(_, bundle) {
      const index = bundle['index.html'];
      if (!index || index.type !== 'asset') this.error('index.html is missing from the build');
      const html = String(index.source);
      const manifests = new Set<string>();
      for (const copy of SHELL_COPIES) {
        this.emitFile({ type: 'asset', fileName: copy.file, source: shellCopy(html, copy) });
        const dir = copy.file.slice(0, copy.file.lastIndexOf('/') + 1);
        if (copy.manifest && !manifests.has(dir)) {
          manifests.add(dir);
          this.emitFile({ type: 'asset', fileName: `${dir}${copy.manifest}`, source: JSON.stringify(legacyV2Manifest(manifest)) });
        }
      }
    },
  };
}
