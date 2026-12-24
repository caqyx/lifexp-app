// Helpers for the v2 browser tests (tests/v2). v2 opens only for a signed-in,
// set-up account, so these specs run against the Firebase emulators (started by
// `npm run test:v2`) and sign in through the real login screen, like a person.
const { test: hermetic, expect } = require('./hermetic');
const { createUser } = require('./emulator');

/**
 * v2 at the site root (since the cutover, PLAN.md 9.1 C3) on the emulators. The flag is remembered per tab (sessionStorage), and a
 * fresh page never has it, so every goto carries it.
 */
function appUrl(hash = '') {
  return `/?emulator=1${hash}`;
}

/** A browser context that has already seen "Co nowego" for every account (app/welcome.ts). */
async function skipWelcome(context) {
  await context.addInitScript(() => {
    const getItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      return typeof key === 'string' && key.startsWith('lifexp-v2-welcome:') ? '1' : getItem.call(this, key);
    };
  });
}

const test = hermetic.extend({
  // v2's Service Worker stays out of the way; tests/v2/offline.spec.js turns it on.
  serviceWorkers: 'block',
  /**
   * "Co nowego" (app/welcome.ts) opens once per account on a device before the app. Specs
   * of everything else start as on a device that has seen it; tests/v2/welcome.spec.js
   * sets this to true.
   */
  showWelcome: [false, { option: true }],
  context: async ({ context, showWelcome }, use) => {
    if (!showWelcome) await skipWelcome(context);
    await use(context);
  },
  /** A ready account (verified, set up in v1) for this test only. */
  account: async ({}, use) => {
    await use(await createUser({ tag: 'v2' }));
  },
});

async function signIn(page, { email, password }) {
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hasło').fill(password);
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
}

/**
 * Open v2 at `hash` as `account`. The first page of a test logs in; later pages
 * share the session through IndexedDB, as tabs of a real browser do. Login keeps
 * the URL, so it adds no history entry.
 */
async function openSignedIn(page, account, hash = '#/today') {
  await page.goto(appUrl(hash));
  const login = page.getByRole('button', { name: 'Zaloguj się' });
  const shell = page.locator('.shell');
  await expect(login.or(shell)).toBeVisible({ timeout: 15000 });
  if (await login.isVisible()) await signIn(page, account);
  await expect(shell).toBeVisible({ timeout: 15000 });
}

/**
 * Waits until the current screen has finished rising into place (ui/motion.ts
 * playEnter animates .shell__main on every navigation). Measure positions inside
 * the screen only after this, or a frame of the animation gets measured.
 */
async function screenSettled(page) {
  // The screen's rise-in and what arrives with it (staggered cards and rows); a
  // looping placeholder (Skeleton) never finishes, so it is not waited for.
  // A full-screen route has a main of its own, without the shell.
  await page
    .getByRole('main')
    .evaluate((main) =>
      Promise.all(
        main
          .getAnimations({ subtree: true })
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => {})),
      ),
    );
}

/**
 * Wait until v2's worker is active and controls this page (it claims clients on first
 * install). Polled: page.waitForFunction does not await an async predicate (the
 * Promise itself is truthy), so it would return while the precache is still filling.
 */
async function waitForServiceWorker(page) {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const registration = await navigator.serviceWorker.getRegistration();
          return registration?.active?.state === 'activated' && navigator.serviceWorker.controller !== null;
        }),
      { timeout: 20000 },
    )
    .toBe(true);
}

module.exports = { test, expect, appUrl, signIn, openSignedIn, screenSettled, skipWelcome, waitForServiceWorker };
