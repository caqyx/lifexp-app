// Service Worker of v2 (docs/v2/PLAN.md 4.8, stage 1f). Since the cutover (C3) it is the
// site's sw.js with scope /lifexp-app/: it replaces v1's worker in installed apps (the
// same registration), deletes v1's old `lifexp-shell-*` caches, and leaves /v1/ (the
// fallback v1, with its own worker and longer scope) and the retired /v2/ alone.
//
// - Precache: index.html and what the app needs to open (tools/start-files.ts), installed
//   as one set, so every start gets one consistent build (v1's bug B1 cannot happen).
// - The other screens' files have their own cache: fetched with the install, or after a
//   later start, on a good connection; on a weak one when the screen is opened (swFill.ts).
// - Navigations: the installed shell at once, without asking the network (owner's
//   decision 2026-12-21, for weak connections). A deploy installs in the background and
//   the page offers it.
// - Updates install in the background and wait (stage C2): the page offers
//   "Dostępna nowa wersja LifeXP — Odśwież" and the new version takes over when the
//   person taps it (app/update.ts); a page that already runs the new build lets it
//   take over quietly. app/pwa.ts still reloads a page that asks for a chunk the
//   deploy removed.
// - Games (public/games/<id>/, stage g-1) are not precached (Wartime alone is ~4.5 MB):
//   each file is cached the first time it is played. Their code (pages, scripts, styles,
//   data) is network first (3 s, revalidated past the HTTP cache), the cache only
//   offline: the Rush games share their engine (games/_engine/), so a stale engine file
//   next to a newer game would mix two deploys — Flip Rush's portals ran on Ship Rush's
//   cached engine and said "wave" (hotfix after f-1). Media (images, sound, fonts) stay
//   stale-while-revalidate. The game's own page is a frame navigation, so the app shell's
//   navigation route leaves it alone.
// - The reader's big parts (pdf.js and its worker, JSZip, the Literata font files) are
//   not precached either: the reader is opt-in, and pdf.js alone is ~1.8 MB. Each is
//   cached the first time it is used (cache first: the names carry a content hash),
//   and a newer build of the same file replaces the older one in that cache.
// - Only same-origin GETs are touched; Firebase traffic goes straight to the network.
// - Push (stage 6-8): shows the reminders and opens their link on a tap (swPush.ts).
//   v2 does not subscribe before the cutover (R7), so until then nothing arrives here.
/// <reference lib="webworker" />
import { clientsClaim, setCacheNameDetails } from 'workbox-core';
import { cleanupOutdatedCaches, PrecacheController, PrecacheRoute, type PrecacheEntry } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { clickUrl, openWindowUrl, parsePushData, readPush } from './swPush';
import { fill, type Connection } from './swFill';
import { shellPath } from './swShell';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | PrecacheEntry)[] };

/** v1's sw.js deletes every cache that is not its own `lifexp-shell-*`; ours start with this. */
setCacheNameDetails({ prefix: 'lifexp-v2' });

/** A game's code waits this long for the network before its cached copy. */
const NETWORK_TIMEOUT_MS = 3000;

/** Workbox's list, with the mark tools/start-files.ts puts on files that can wait. */
const MANIFEST = self.__WB_MANIFEST as (PrecacheEntry & { later?: true })[];
const precache = new PrecacheController();
precache.addToCacheList(MANIFEST.filter((entry) => !entry.later).map(({ url, revision }) => ({ url, revision })));

/** The other screens' files: hashed names, so a cached one is never out of date. */
const LATER_CACHE = 'lifexp-v2-screens';
const LATER = new Set(MANIFEST.filter((entry) => entry.later).map((entry) => new URL(entry.url, self.location.href).href));

/**
 * The shell for a navigation: index.html, or its copy at that address (app.html,
 * parent.html, v2/ for apps installed there: tools/shell-copies.ts), so an old address
 * opens the app in place, offline too.
 */
async function precachedShell(url: string): Promise<Response | undefined> {
  const path = shellPath(url, self.registration.scope);
  return path ? precache.matchPrecache(path) : undefined;
}

/** The installed shell at once, whatever the network; a page the build does not have (fps.html) from the network. */
async function shellFirst(request: Request): Promise<Response> {
  const installed = await precachedShell(request.url);
  if (installed) return installed;
  try {
    return await fetch(request);
  } catch {
    return (await precache.matchPrecache('index.html')) ?? Response.error();
  }
}

/** Everything under games/ next to the worker (its scope), the frame's page included. */
const GAMES_PREFIX = () => new URL('games/', self.registration.scope).href;

/** A game's code: its pages and what they run, never served older than the rest of the deploy online. */
const GAME_CODE = /\.(html?|m?js|css|json|wasm)$/i;
const isGameCode = (url: URL, request: Request) => request.mode === 'navigate' || url.pathname.endsWith('/') || GAME_CODE.test(url.pathname);

// First, so a game's page (a navigation inside the frame) is never answered with the app shell.
registerRoute(
  ({ url, request }) => request.method === 'GET' && url.href.startsWith(GAMES_PREFIX()) && isGameCode(url, request),
  new NetworkFirst({ cacheName: 'lifexp-v2-games', networkTimeoutSeconds: NETWORK_TIMEOUT_MS / 1000, fetchOptions: { cache: 'no-cache' } }),
);
registerRoute(
  ({ url, request }) => request.method === 'GET' && url.href.startsWith(GAMES_PREFIX()),
  new StaleWhileRevalidate({ cacheName: 'lifexp-v2-games' }),
);

/** assets/<name>-<hash>.<ext> of the reader's lazily cached parts (vite.config.ts globIgnores). */
const READER_ASSET = /\/assets\/((?:reader-pdf|reader-epub|pdf\.worker\.min|literata-[a-z-]+)-)[\w-]+\.(?:m?js|woff2)$/;

registerRoute(
  ({ url, request }) => request.method === 'GET' && url.origin === self.location.origin && READER_ASSET.test(url.pathname),
  new CacheFirst({
    cacheName: 'lifexp-v2-reader',
    plugins: [
      {
        // One copy per file: a new deploy's build of it drops the old one.
        cacheDidUpdate: async ({ cacheName, request }) => {
          const name = new URL(request.url).pathname.match(READER_ASSET)?.[1];
          if (!name) return;
          const cache = await caches.open(cacheName);
          for (const key of await cache.keys()) {
            if (key.url !== request.url && new URL(key.url).pathname.match(READER_ASSET)?.[1] === name) await cache.delete(key);
          }
        },
      },
    ],
  }),
);

/** v1 under /v1/ is another app: its pages are never answered with v2's shell. */
const OTHER_APPS = () => [new URL('v1/', self.registration.scope).pathname];

// Registered before the precache route, so an old address gets its own copy of the shell.
registerRoute(
  ({ request, url }) => request.mode === 'navigate' && !OTHER_APPS().some((prefix) => url.pathname.startsWith(prefix)),
  ({ request }) => shellFirst(request),
);

registerRoute(({ url, request }) => request.method === 'GET' && LATER.has(url.href), new CacheFirst({ cacheName: LATER_CACHE }));
registerRoute(new PrecacheRoute(precache));
cleanupOutdatedCaches();

async function missingLater(): Promise<string[]> {
  const cache = await caches.open(LATER_CACHE);
  const have = new Set((await cache.keys()).map((request) => request.url));
  const missing: string[] = [];
  for (const url of LATER) {
    if (have.has(url)) continue;
    // The same file from the previous version, which had everything in its precache.
    const known = await caches.match(url);
    if (known) await cache.put(url, known);
    else missing.push(url);
  }
  return missing;
}

async function downloadLater(url: string): Promise<number> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(String(response.status));
  const body = await response.clone().arrayBuffer();
  await (await caches.open(LATER_CACHE)).put(url, response);
  return body.byteLength;
}

let filling: Promise<unknown> | null = null;
function fillLater(): Promise<unknown> {
  filling ??= fill({
    missing: missingLater,
    download: downloadLater,
    connection: () => (self.navigator as Navigator & { connection?: Connection }).connection,
    now: () => performance.now(),
  })
    // Never a reason for the install to fail: the app opens without these files.
    .catch(() => false)
    .finally(() => (filling = null));
  return filling;
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache.install(event).then(fillLater));
});

// A new version waits until the page says so (app/update.ts): "Odśwież" in the banner,
// or at once when the page already runs this build. The first install has nobody to
// wait for and takes over straight away.
// v1's app-shell caches from before the cutover (its sw.js was this registration's script).
// The fallback v1 under /v1/ names its caches `lifexp-v1-shell-*`, so they stay.
self.addEventListener('activate', (event) => {
  event.waitUntil(precache.activate(event));
  event.waitUntil(
    caches.open(LATER_CACHE).then(async (cache) => {
      const old = (await cache.keys()).filter((request) => !LATER.has(request.url));
      await Promise.all(old.map((request) => cache.delete(request)));
    }),
  );
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('lifexp-shell-')).map((key) => caches.delete(key)))),
  );
});

self.addEventListener('message', (event) => {
  const type = (event.data as { type?: unknown } | null)?.type;
  if (type === 'SKIP_WAITING') void self.skipWaiting();
  // After a start (app/pwa.ts): the screens an earlier, weaker connection left out.
  if (type === 'FILL') event.waitUntil(fillLater());
});
clientsClaim();

// ── Push (docs/v2/PLAN.md 9.1, row 6-8) ──

/** The manifest's icon (vite.config.ts), next to the worker's scope. */
const ICON = () => new URL('icon-192.png', self.registration.scope).href;

self.addEventListener('push', (event) => {
  const raw = event.data ? parsePushData(() => event.data!.json(), () => event.data!.text()) : {};
  const notice = readPush(raw);
  event.waitUntil(
    self.registration
      .showNotification(notice.title, {
        body: notice.body,
        icon: ICON(),
        badge: ICON(),
        data: { url: clickUrl(notice.link, self.registration.scope) },
      })
      // No permission (or a browser that cannot show one): nothing to show, and the worker carries on.
      .catch(() => undefined),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data as { url?: unknown } | null;
  // Re-checked here: only our origin, else v2's start.
  const url = clickUrl(typeof data?.url === 'string' ? data.url : null, self.registration.scope);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // A v2 window is reused only for a v2 address; a link outside the scope (v1 until the cutover) opens its own.
      const inScope = url.startsWith(self.registration.scope);
      const open = inScope ? windows.find((w) => w.url.startsWith(self.registration.scope)) : undefined;
      if (open) {
        await open.focus();
        const target = openWindowUrl(open.url, url, self.registration.scope);
        if (open.url !== target && 'navigate' in open) await open.navigate(target).catch(() => null);
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
