// "Dostępna nowa wersja LifeXP — Odśwież" in v2 (app/update.ts, PLAN.md 9.1 C2): a new
// Service Worker waits instead of taking over; a page still running the old build
// offers the reload at the top and reloads only on the tap, while a page that already
// runs the deployed build lets the new worker take over quietly. Without a waiting
// worker, the build check alone (deployed index.html) shows the same banner.
const { simulateDeploy } = require('../support/deploy');
const { test, expect, openSignedIn, waitForServiceWorker } = require('../support/v2');

test.use({ viewport: { width: 390, height: 844 } });

const BUILD_CHECK = '**/index.html?build-check=*';
const banner = (page) => page.getByRole('status', { name: 'Dostępna nowa wersja LifeXP' });

/** What the browser does when the person returns to the tab. */
const comeBack = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

/** The deployed index.html names another entry script: a newer build is out. */
const newerBuildDeployed = (page) =>
  page.route(BUILD_CHECK, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><script type="module" crossorigin src="./assets/index-NEWBUILD.js"></script>',
    }),
  );

const waiting = (page) => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting);

test.describe('without a Service Worker', () => {
  test.use({ serviceWorkers: 'block' });

  test('the same build deployed: nothing to offer', async ({ page, account }) => {
    await openSignedIn(page, account, '#/today');
    const checked = page.waitForResponse((r) => r.url().includes('build-check='));
    await comeBack(page);
    await checked;
    await page.waitForTimeout(300);
    await expect(banner(page)).toHaveCount(0);
  });

  test('a newer build deployed: the banner offers it and "Odśwież" reloads on the same screen', async ({ page, account }) => {
    await openSignedIn(page, account, '#/money');
    await newerBuildDeployed(page);
    await comeBack(page);
    await expect(banner(page)).toBeVisible();
    await page.unroute(BUILD_CHECK);
    const reloaded = page.waitForEvent('load');
    await banner(page).getByRole('button', { name: 'Odśwież' }).click();
    await reloaded;
    await expect(page).toHaveURL(/#\/money$/);
  });
});

test.describe('with the Service Worker', () => {
  test.use({ serviceWorkers: 'allow' });

  test('a deploy under a page that already runs it: the new worker takes over quietly', async ({ page, account }) => {
    await openSignedIn(page, account, '#/today');
    await waitForServiceWorker(page);
    await page.evaluate(() => {
      window.__takenOver = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => (window.__takenOver = true));
    });
    await simulateDeploy(page.context());
    await comeBack(page);
    await expect.poll(() => page.evaluate(() => window.__takenOver), { timeout: 20000 }).toBe(true);
    expect(await waiting(page)).toBe(false);
    await expect(banner(page)).toHaveCount(0);
  });

  test('an older page: the banner, no reload while typing, and "Odśwież" reloads into the new worker', async ({ page, account }) => {
    await openSignedIn(page, account, '#/today');
    await waitForServiceWorker(page);
    await newerBuildDeployed(page);
    await simulateDeploy(page.context());
    await comeBack(page);
    await expect(banner(page)).toBeVisible({ timeout: 20000 });
    // The build check can show the banner before the new worker has finished installing.
    await expect.poll(() => waiting(page), { timeout: 20000 }).toBe(true);

    // The app stays usable under it, and nothing reloads by itself.
    await page.evaluate(() => (window.__notReloaded = true));
    const field = page.getByRole('textbox', { name: /Ex-us/ }).first();
    await field.fill('kupić mleko');
    await page.waitForTimeout(1500);
    await expect(field).toHaveValue('kupić mleko');
    expect(await page.evaluate(() => window.__notReloaded)).toBe(true);

    const reloaded = page.waitForEvent('load');
    await banner(page).getByRole('button', { name: 'Odśwież' }).click();
    await reloaded;
    expect(await page.evaluate(() => window.__notReloaded)).toBeUndefined();
    await expect(page).toHaveURL(/#\/today$/);
    await expect.poll(() => waiting(page)).toBe(false);
  });

  test('"Później" puts it away; the next start asks again', async ({ page, account }) => {
    await openSignedIn(page, account, '#/today');
    await waitForServiceWorker(page);
    await newerBuildDeployed(page);
    await simulateDeploy(page.context());
    await comeBack(page);
    await expect(banner(page)).toBeVisible({ timeout: 20000 });
    await banner(page).getByRole('button', { name: 'Później' }).click();
    await expect(banner(page)).toHaveCount(0);

    await page.reload();
    await expect(banner(page)).toBeVisible({ timeout: 20000 });
  });
});
