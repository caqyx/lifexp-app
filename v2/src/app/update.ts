// "Dostępna nowa wersja LifeXP — Odśwież" (stage C2, owner's decision 2026-12-03): on
// every deploy, not only the cutover, a page running an older build offers to reload
// into the new one, and reloads only when the person taps it (never by itself, so
// nothing typed is lost). Replaces "close the app twice".
//
// How a new build is noticed:
// - The service worker (src/sw.ts) installs a new version in the background and lets it
//   wait instead of taking over. A waiting worker under this page means a deploy, but
//   also happens right after one under a page that already runs the new build (it
//   loaded index.html from the network). So the page asks the server which build is
//   deployed: a newer one → the banner; its own → the waiting worker takes over quietly.
// - Without a service worker (or before it notices), the same check runs when the page
//   comes back into view and every few minutes while it stays open.
import { signal } from '@preact/signals';
import { appUrl } from '@/lib/app-root';

/** A newer build is deployed: the banner offers to reload into it. */
export const updateReady = signal(false);
/** "Później": hidden for this page; the next start asks again. */
export const updateDismissed = signal(false);

/** The message src/sw.ts waits for before a new version takes over. */
export const SKIP_WAITING = { type: 'SKIP_WAITING' } as const;

/** The entry script of a built index.html; its file name changes with every build. */
const ENTRY_SCRIPT = /<script[^>]*type="module"[^>]*src="([^"]+)"/;

export type BuildVerdict = 'newer' | 'same' | 'unknown';

/** Compares this page's entry script with the deployed index.html's. */
export function buildVerdict(own: string | null, deployedHtml: string | null): BuildVerdict {
  const deployed = deployedHtml ? ENTRY_SCRIPT.exec(deployedHtml)?.[1] : undefined;
  if (!own || !deployed) return 'unknown';
  return entryName(deployed) === entryName(own) ? 'same' : 'newer';
}

/** The entry's path from the site root: a copy of the shell under v2/ names it "../assets/…" (tools/shell-copies.ts). */
const entryName = (src: string): string => src.replace(/^(?:\.{1,2}\/)+/, '');

function ownEntry(): string | null {
  return document.querySelector('script[type="module"][src]')?.getAttribute('src') ?? null;
}

/** Asks the server which build is deployed (a query the precache does not know, so it reaches the network). */
async function checkBuild(): Promise<BuildVerdict> {
  try {
    const response = await fetch(appUrl(`index.html?build-check=${Date.now()}`), { cache: 'no-store' });
    return buildVerdict(ownEntry(), response.ok ? await response.text() : null);
  } catch {
    return 'unknown';
  }
}

let registration: ServiceWorkerRegistration | null = null;

/** A new worker is waiting: offer the reload, or let it take over if this page already runs its build. */
async function onWaiting(worker: ServiceWorker): Promise<void> {
  const verdict = await checkBuild();
  if (verdict === 'same') worker.postMessage(SKIP_WAITING);
  else updateReady.value = true;
}

/** Follows the worker's updates (called once it is registered). */
export function watchRegistration(reg: ServiceWorkerRegistration): void {
  registration = reg;
  if (reg.waiting && navigator.serviceWorker.controller) void onWaiting(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;
    worker?.addEventListener('statechange', () => {
      // The first install has no controller and takes over at once: nothing to offer.
      if (worker.state === 'installed' && navigator.serviceWorker.controller) void onWaiting(worker);
    });
  });
}

/** At most this often, a page that comes back into view asks whether a deploy happened. */
const CHECK_EVERY_MS = 5 * 60_000;

export function watchForNewBuild(): void {
  if (!import.meta.env.PROD || !ownEntry()) return;
  let lastCheck = 0;
  const check = () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastCheck < CHECK_EVERY_MS) return;
    lastCheck = Date.now();
    // The browser checks sw.js only on navigations, which a single-page app hardly makes.
    void registration?.update().catch(() => undefined);
    // Under a worker the banner waits until the new version is installed (onWaiting): the
    // page starts from the installed one, so a reload before that would change nothing.
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) return;
    void checkBuild().then((verdict) => {
      if (verdict === 'newer') updateReady.value = true;
    });
  };
  document.addEventListener('visibilitychange', check);
  setInterval(check, CHECK_EVERY_MS);
}

/** How long a waiting worker gets to take over before the page reloads anyway. */
const TAKE_OVER_MS = 4000;

/** "Odśwież": the waiting worker takes over, then this page reloads into the new build. */
export function applyUpdate(): void {
  const waiting = registration?.waiting;
  if (!waiting || !('serviceWorker' in navigator)) {
    location.reload();
    return;
  }
  let reloading = false;
  const reload = () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true });
  waiting.postMessage(SKIP_WAITING);
  setTimeout(reload, TAKE_OVER_MS);
}

/** How long a stale page waits for the new version to download before it reloads anyway. */
const INSTALL_MS = 30_000;

/**
 * A file of this page's build is gone from the server. When a newer build is out, moves to
 * it: downloaded first, because a start serves the installed version. Otherwise the
 * network failed, and the screen offers to try again.
 */
export async function leaveStaleBuild(): Promise<void> {
  if ((await checkBuild()) !== 'newer') return;
  if (registration && navigator.serviceWorker.controller) {
    await registration.update().catch(() => undefined);
    const worker = registration.installing;
    if (worker) {
      await new Promise<void>((resolve) => {
        worker.addEventListener('statechange', () => worker.state !== 'installing' && resolve());
        setTimeout(resolve, INSTALL_MS);
      });
    }
  }
  applyUpdate();
}
