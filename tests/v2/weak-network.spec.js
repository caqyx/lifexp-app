// Opening LifeXP on a weak connection (docs/v2/PERF.md, "Słaby internet"): the installed
// app and this device's data come up without waiting for any server, the top bar says the
// data is being updated, and an account the server no longer accepts is still signed out.
const { createUser, db, auth } = require('../support/emulator');
const { test, expect, openSignedIn, waitForServiceWorker } = require('../support/v2');

test.use({ viewport: { width: 390, height: 844 } });

const AUTH = /127\.0\.0\.1:9099|localhost:9099/;
const FIRESTORE = /127\.0\.0\.1:8080|localhost:8080/;
const note = (page) => page.locator('.topbar__sync');

/** Requests that reach nobody until `release()`: a line too weak for an answer. */
async function hold(context, pattern) {
  let release;
  const released = new Promise((resolve) => (release = resolve));
  await context.route(pattern, async (route) => {
    await released;
    await route.continue().catch(() => undefined);
  });
  return release;
}

async function accountWithPoints(total) {
  return createUser({ tag: 'weak', profile: { points: { total, earnedAllTime: total, spentAllTime: 0 } } });
}

/** Signs in and lets Firestore keep what it has read on this device. */
async function usedBefore(page, account) {
  await openSignedIn(page, account, '#/today');
  await expect(page.getByTestId('points-total')).toHaveText(String(account.points));
  await page.waitForTimeout(500);
}

test('the saved data shows while Auth and Firestore have not answered; "Aktualizuję…" until they do', async ({ page, context }) => {
  const account = { ...(await accountWithPoints(321)), points: 321 };
  await usedBefore(page, account);

  const releaseAuth = await hold(context, AUTH);
  const releaseFirestore = await hold(context, FIRESTORE);
  await page.reload();
  // Changed elsewhere (another device) after this one last saw it.
  await db.doc(`users/${account.uid}`).update({ 'points.total': 400 });
  // Neither server has said anything yet.
  await expect(page.getByTestId('points-total')).toHaveText('321', { timeout: 5000 });
  await expect(note(page)).toHaveText('Aktualizuję…');

  releaseAuth();
  releaseFirestore();
  await expect(page.getByTestId('points-total')).toHaveText('400', { timeout: 20000 });
  await expect(note(page)).toHaveText('');
});

test('offline the banner speaks, not "Aktualizuję…"', async ({ page, context }) => {
  const account = { ...(await accountWithPoints(12)), points: 12 };
  await usedBefore(page, account);
  await context.setOffline(true);
  await page.evaluate(() => dispatchEvent(new Event('offline')));
  await expect(page.locator('.shell__offline')).toBeVisible();
  await page.waitForTimeout(900);
  await expect(note(page)).toHaveText('');
  await context.setOffline(false);
});

test('an account the server no longer has is signed out right after the start', async ({ page }) => {
  const account = { ...(await accountWithPoints(5)), points: 5 };
  await usedBefore(page, account);
  await auth.deleteUser(account.uid);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Zaloguj się' })).toBeVisible({ timeout: 15000 });
});

test.describe('with the Service Worker', () => {
  test.use({ serviceWorkers: 'allow' });

  test('a start takes the page and its code from the device, not from the network', async ({ page, context, account }) => {
    await openSignedIn(page, account, '#/today');
    await waitForServiceWorker(page);
    // The site answers nobody (a request of the worker included): only what is installed can open.
    const release = await hold(context, (url) => url.port === '4173');
    await page.reload();
    await expect(page.locator('.topbar__title')).toHaveText('Dziś', { timeout: 5000 });
    release();
  });

  test('data saver: the install leaves out the screens nobody opened; opening one keeps it', async ({ page, context, account }) => {
    const later = (names) => names.filter((n) => /\/assets\/(?:NotesModule|CalendarModule|SettingsModule)-[\w-]+\.js$/.test(n));
    const cached = () =>
      page.evaluate(async () => {
        const urls = [];
        for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) urls.push(new URL(r.url).pathname);
        return urls;
      });
    // The worker reads navigator.connection: the served script starts by saying "data saver".
    await context.route('**/sw.js', async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        body: `Object.defineProperty(self.navigator, 'connection', { value: { saveData: true } });\n${await response.text()}`,
      });
    });
    await openSignedIn(page, account, '#/today');
    await waitForServiceWorker(page);
    const first = await cached();
    expect(first.some((u) => /\/assets\/TodayPage-/.test(u))).toBe(true);
    expect(first.some((u) => /\/assets\/MoneyModule-/.test(u))).toBe(true);
    expect(later(first)).toEqual([]);

    await page.evaluate(() => (location.hash = '#/settings'));
    await expect(page.locator('.topbar__title')).toHaveText('Ustawienia');
    await expect.poll(async () => later(await cached()).length).toBe(1);
  });

  test('on a good connection every screen is there offline', async ({ page, context, account }) => {
    await openSignedIn(page, account, '#/today');
    await waitForServiceWorker(page);
    await expect
      .poll(() => page.evaluate(async () => (await (await caches.open('lifexp-v2-screens')).keys()).length), { timeout: 20000 })
      .toBeGreaterThan(20);
    await context.setOffline(true);
    await page.evaluate(() => (location.hash = '#/settings'));
    await expect(page.locator('.topbar__title')).toHaveText('Ustawienia');
    await expect(page.getByText('Spróbuj ponownie')).toHaveCount(0);
    await context.setOffline(false);
  });
});
