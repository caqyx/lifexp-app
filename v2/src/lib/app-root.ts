// Where the app's root is (PLAN.md 9.1, C3 fix): the shell is served at the root and, in
// place, at older addresses (v2/ for apps installed while v2 lived there; see
// tools/shell-copies.ts). A copy in another folder says where the root is with
// <meta name="lifexp-app-root">; everything the app finds by address (sw.js, the
// deployed index.html, the games, v1) is resolved against the root, not the page.

export const APP_ROOT_META = 'lifexp-app-root';

/** The root's absolute URL (ending in "/") for a page at `pageUrl` declaring `declared`. */
export function rootFrom(pageUrl: string, declared: string | null | undefined): string {
  return new URL(declared || './', pageUrl).href;
}

/** The root's absolute URL, ending in "/". */
export function appRootUrl(): string {
  return rootFrom(document.baseURI, document.querySelector(`meta[name="${APP_ROOT_META}"]`)?.getAttribute('content'));
}

/** `path` (relative, e.g. "sw.js", "games/x/index.html") under the root. */
export function appUrl(path: string): string {
  return new URL(path, appRootUrl()).href;
}
