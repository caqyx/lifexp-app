// Installs v2's Service Worker (src/sw.ts) and recovers from a deploy that happened
// while the page was open (docs/v2/PLAN.md 4.8, stage 1f); the "new version" banner
// is app/update.ts (stage C2).
import { effect } from '@preact/signals';
import { session } from '@/stores/session';
import { appRootUrl, appUrl } from '@/lib/app-root';
import { whenIdle } from './idle';
import { leaveStaleBuild, watchRegistration } from './update';

/**
 * Production builds only: the dev server has no sw.js. Failure (private mode, blocked) is harmless.
 * Registered once the start is over: installing downloads the app's files (src/sw.ts), which on
 * a first visit over a phone network would otherwise share the line with the app's own start.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  afterFirstScreen(() => {
    // At the root, also from a copy of the shell in another folder (lib/app-root.ts).
    navigator.serviceWorker
      .register(appUrl('sw.js'), { scope: appRootUrl() })
      .then((registration) => {
        watchRegistration(registration);
        registration.active?.postMessage({ type: 'FILL' });
      })
      .catch(() => undefined);
  });
}

/** After the first real screen (the login, or the signed-in person's profile) its data gets this long. */
const FIRST_SCREEN_GRACE_MS = 2500;

/** Runs `task` when idle a moment after the first real screen (app/idle.ts). */
export function afterFirstScreen(task: () => void): void {
  let done = false;
  const stop = effect(() => {
    const current = session.value;
    const settled = current.status !== 'loading' && (current.status !== 'signedIn' || current.profile !== 'loading');
    if (!settled || done) return;
    done = true;
    whenIdle(task, { afterMs: FIRST_SCREEN_GRACE_MS });
    queueMicrotask(() => stop());
  });
}

const RELOADED_AT_KEY = 'lifexp-v2-stale-reload';
/** A reload that did not help within this window is not retried: the screen shows its own error. */
const RELOAD_GUARD_MS = 30_000;

/**
 * A deploy deletes the previous build's files. A page opened before it still asks for
 * its own chunk names when it opens a module for the first time; that fails, so it moves
 * to the new build (app/update.ts). A chunk that failed for the network's sake stays with
 * the screen's "Spróbuj ponownie"; a second failure reloads, because a browser may
 * remember the failed import.
 */
export function reloadOnStaleChunk(): void {
  let failures = 0;
  addEventListener('vite:preloadError', () => {
    failures += 1;
    try {
      const last = Number(sessionStorage.getItem(RELOADED_AT_KEY) ?? 0);
      if (Date.now() - last < RELOAD_GUARD_MS) return;
      sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()));
    } catch {
      return;
    }
    if (failures > 1 && navigator.onLine) location.reload();
    else void leaveStaleBuild();
  });
}
