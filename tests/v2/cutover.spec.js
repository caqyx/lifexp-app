// The cutover (PLAN.md 9.1, C3) as an installed v1 app lives through it, on the Firebase
// emulators: v1 at the site root with its sw.js controlling the page, then the deploy
// that puts v2 there. The open v1 page offers "Dostępna nowa wersja LifeXP"; "Odśwież"
// lets v2's worker take over (it deletes v1's old caches) and the page lands in v2,
// still signed in, with "Co nowego" once. Then the old addresses: push links
// (app.html), the parent's page, the retired /v2/, and the way back from games.
const { oldSiteUntilCutover } = require('../support/deploy');
const { serveCdnFromNpm, skipWhatsNew, waitForApp } = require('../support/emulator');
const { test, expect, appUrl, openSignedIn } = require('../support/v2');

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'allow', showWelcome: true });

const worker = (page) =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration('/');
    return {
      scope: registration ? new URL(registration.scope).pathname : null,
      active: registration?.active?.scriptURL ? new URL(registration.active.scriptURL).pathname : null,
      waiting: !!registration?.waiting,
      controlled: navigator.serviceWorker.controller !== null,
      caches: await caches.keys(),
    };
  });

test('an installed v1 app asks to reload, then moves to v2 at the root, signed in', async ({ page, context, account }) => {
  const site = await oldSiteUntilCutover(context);
  await serveCdnFromNpm(context);
  await skipWhatsNew(page);

  // Before: v1 at the root, signed in, its worker in control (scope /).
  await page.goto('/index.html?emulator=1');
  await page.fill('#login-email', account.email);
  await page.fill('#login-password', account.password);
  await Promise.all([page.waitForURL('**/app.html'), page.click('#form-login button')]);
  await waitForApp(page);
  await expect.poll(async () => (await worker(page)).controlled, { timeout: 20000 }).toBe(true);
  expect((await worker(page)).scope).toBe('/');
  // v1's app-shell cache from before the cutover.
  await page.evaluate(() => caches.open('lifexp-shell-v58').then((c) => c.put('/old-v1-file.txt', new Response('v1'))));

  // The deploy. The open v1 page checks for a new worker when it comes back into view.
  await site.cutover();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const banner = page.getByRole('status', { name: 'Dostępna nowa wersja LifeXP' });
  await expect(banner).toBeVisible({ timeout: 20000 });
  expect((await worker(page)).waiting).toBe(true);

  await banner.getByRole('button', { name: 'Odśwież' }).click();
  // app.html is now a redirect to v2's Today; "Co nowego" first, once.
  await expect(page.getByText('Co nowego w LifeXP')).toBeVisible({ timeout: 20000 });
  expect(new URL(page.url()).pathname).toBe('/');
  await page.getByRole('button', { name: 'Pomiń' }).click();
  await expect(page.locator('.topbar__title')).toHaveText('Dziś');
  await expect(page).toHaveURL(/\/#\/today$/);

  // v2's worker took over the same registration and deleted v1's old caches.
  await expect.poll(async () => (await worker(page)).caches.some((n) => n.startsWith('lifexp-shell-'))).toBe(false);
  const after = await worker(page);
  expect(after).toMatchObject({ scope: '/', active: '/sw.js', waiting: false, controlled: true });
  expect(after.caches.some((n) => n.startsWith('lifexp-v2-precache'))).toBe(true);

  // Another start goes straight to v2, without the banner or "Co nowego".
  await page.goto('/');
  await expect(page.locator('.topbar__title')).toHaveText('Dziś');
  await expect(page.getByText('Co nowego w LifeXP')).toHaveCount(0);
  await expect(banner).toHaveCount(0);
});

test.describe('old addresses after the cutover', () => {
  test.use({ showWelcome: false });

  test('push links (app.html), verify.html and parent.html land on v2 screens', async ({ page, account }) => {
    await openSignedIn(page, account, '#/money');
    // The link the deployed push functions still send (v1's app).
    await page.goto('/app.html');
    await expect(page).toHaveURL(/\/#\/today$/);
    await expect(page.locator('.topbar__title')).toHaveText('Dziś');
    // What the functions send from now on.
    await page.goto('/#/today');
    await expect(page.locator('.topbar__title')).toHaveText('Dziś');
    await page.goto('/verify.html');
    await expect(page).toHaveURL(/\/#\/today$/);
    await page.goto('/parent.html');
    await expect(page).toHaveURL(/\/#\/parent$/);
  });

  test('the retired /v2/ forwards to the same screen at the root and removes its old worker', async ({ page, account }) => {
    await openSignedIn(page, account, '#/today');
    // An old v2 install: its worker registered with scope /v2/.
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/v2/sw.js', { scope: '/v2/' });
      await caches.open('lifexp-v2-precache-v2-' + location.origin + '/v2/');
    });
    await page.goto('/v2/#/money');
    await expect(page).toHaveURL(/^http:\/\/[^/]+\/#\/money$/);
    await expect(page.locator('.topbar__title')).toHaveText('Pieniądze');
    await expect
      .poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => new URL(r.scope).pathname)))
      .not.toContain('/v2/');
    expect((await page.evaluate(() => caches.keys())).some((n) => n.endsWith('/v2/'))).toBe(false);
  });

  test('the previous version stays under /v1/, and fps.html leads to its game, whose way back is v1', async ({ page }) => {
    await page.goto('/fps.html');
    await expect(page).toHaveURL(/\/v1\/fps\.html$/);
    const back = page.locator('#panel a[href="app.html"]');
    await expect(back).toHaveCount(1);
    expect(await back.evaluate((a) => new URL(a.href).pathname)).toBe('/v1/app.html');
    const v1 = await page.request.get('/v1/app.html');
    expect(v1.ok()).toBe(true);
    expect(await v1.text()).toContain('core.js');
  });

  test("v2's games run at the root and the way back returns to the games list", async ({ page, account }) => {
    await openSignedIn(page, account, '#/games');
    await expect(page.locator('.topbar__title')).toHaveText('Gry');
    await page.goto(appUrl('#/games/flappy-bird'));
    await expect
      .poll(() => page.frames().map((f) => new URL(f.url()).pathname))
      .toContain('/games/flappy/index.html');
    await page.goBack();
    await expect(page).toHaveURL(/#\/games$/);
    await expect(page.locator('.topbar__title')).toHaveText('Gry');
  });
});
