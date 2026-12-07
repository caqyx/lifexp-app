// v2's Service Worker and manifest (docs/v2/PLAN.md 4.8, stage 1f): installed with
// its own scope, v2 starts offline from the precache with the data Firestore
// cached, and v1's Service Worker leaves v2's caches alone.
const { createUser, db, serveCdnFromNpm } = require('../support/emulator');
const { test, expect, appUrl, openSignedIn, waitForServiceWorker } = require('../support/v2');

test.use({ serviceWorkers: 'allow', viewport: { width: 390, height: 844 } });

test('the worker installs with the site-wide scope and precaches the app', async ({ page, account }) => {
  await openSignedIn(page, account, '#/today');
  await waitForServiceWorker(page);

  const info = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    const names = await caches.keys();
    const precache = names.find((n) => n.startsWith('lifexp-v2-precache'));
    const urls = precache ? (await (await caches.open(precache)).keys()).map((r) => new URL(r.url).pathname) : [];
    return { scope: new URL(registration.scope).pathname, names, urls };
  });
  expect(info.scope).toBe('/');
  expect(info.urls).toContain('/index.html');
  expect(info.urls.some((u) => /\/assets\/firebase-[\w-]+\.js$/.test(u))).toBe(true);
  expect(info.urls.some((u) => u.endsWith('.map'))).toBe(false);

  // The manifest is linked and names the icons that ship with v2.
  const manifest = await page.evaluate(async () => {
    const href = document.querySelector('link[rel="manifest"]').href;
    return (await fetch(href)).json();
  });
  // At v1's old address and with v1's name and start_url: installed v1 apps keep their identity.
  expect(new URL(await page.evaluate(() => document.querySelector('link[rel="manifest"]').href)).pathname).toBe('/manifest.json');
  expect(manifest).toMatchObject({ name: 'LifeXP', short_name: 'LifeXP', display: 'standalone', start_url: './', scope: './' });
  expect(manifest.icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
});

test('offline, v2 starts from the precache and shows Today from cached data', async ({ page, context }) => {
  const account = await createUser({ tag: 'offline', profile: { points: { total: 777, earnedAllTime: 777, spentAllTime: 0 } } });
  await openSignedIn(page, account, '#/today');
  await expect(page.getByTestId('points-total')).toHaveText('777');
  await waitForServiceWorker(page);
  // Let Firestore persist what it has read.
  await page.waitForTimeout(500);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.topbar__title')).toHaveText('Dziś');
  await expect(page.getByTestId('points-total')).toHaveText('777');
  await context.setOffline(false);
});

test("the fallback v1's worker (/v1/) and v2's at the root keep each other's caches", async ({ page, context, account }) => {
  await openSignedIn(page, account, '#/today');
  await waitForServiceWorker(page);

  // Since the cutover v1 lives under /v1/ with its own worker (scope /v1/, caches
  // `lifexp-v1-shell-*`). Registered here from a plain v1 file, because v1's pages
  // redirect a signed-in person — and the session is shared with v2.
  await serveCdnFromNpm(context);
  const v1 = await context.newPage();
  await v1.goto('/v1/manifest.json');
  const v1State = await v1.evaluate(async () => {
    const registration = await navigator.serviceWorker.register('/v1/sw.js');
    const worker = registration.installing || registration.waiting || registration.active;
    if (worker.state !== 'activated') {
      await new Promise((resolve) => {
        worker.addEventListener('statechange', () => worker.state === 'activated' && resolve());
        setTimeout(resolve, 15000);
      });
    }
    return worker.state;
  });
  expect(v1State).toBe('activated');

  const names = await page.evaluate(() => caches.keys());
  expect(names.some((n) => n.startsWith('lifexp-v2-precache'))).toBe(true);
  expect(names.some((n) => n.startsWith('lifexp-v1-shell-'))).toBe(true);
  // v2's worker deletes only the old root v1's `lifexp-shell-*`: a reload keeps the fallback's.
  await page.reload();
  await expect(page.locator('.topbar__title')).toHaveText('Dziś');
  expect((await page.evaluate(() => caches.keys())).some((n) => n.startsWith('lifexp-v1-shell-'))).toBe(true);

  await context.setOffline(true);
  await page.goto(appUrl('#/today'));
  await expect(page.locator('.topbar__title')).toHaveText('Dziś');
  await context.setOffline(false);
});

test("a game's code comes from the network while online, even with an older copy cached; offline, from the cache", async ({ page, context, account }) => {
  // The Rush games share games/_engine/: a cached engine file older than the game next to it
  // made Flip Rush's portals run on Ship Rush's engine (hotfix after f-1).
  await openSignedIn(page, account, '#/today');
  await waitForServiceWorker(page);
  const read = () =>
    page.evaluate(async () => {
      const url = new URL('games/_engine/world.js', document.baseURI).href;
      return (await fetch(url)).text();
    });
  const plant = () =>
    page.evaluate(async () => {
      const url = new URL('games/_engine/world.js', document.baseURI).href;
      await (await caches.open('lifexp-v2-games')).put(url, new Response('// an older deploy', { headers: { 'content-type': 'text/javascript' } }));
    });
  await plant();
  expect(await read()).toContain('BASE_SPEED');
  // The fresh copy replaced the old one in the cache.
  expect(await page.evaluate(async () => (await (await caches.open('lifexp-v2-games')).match(new URL('games/_engine/world.js', document.baseURI).href)).text())).toContain('BASE_SPEED');

  await plant();
  await context.setOffline(true);
  expect(await read()).toBe('// an older deploy');
  await context.setOffline(false);
});

test('Rush offline: the picker and a mode played once come from the cache', async ({ page, context, account }) => {
  // Stage rr-a: Rush is one game; its picker and its modes are pages under games/.
  await openSignedIn(page, account, '#/today');
  await waitForServiceWorker(page);
  await page.goto(appUrl('#/games/rush'));
  const game = page.frameLocator('iframe');
  await game.locator('.mode[data-mode="wave"]').click();
  await expect(game.getByRole('heading', { name: 'Wave Rush' })).toBeVisible();
  await game.getByRole('button', { name: '← Wszystkie tryby Rush' }).click();
  await expect(game.locator('.mode')).toHaveCount(4);

  await context.setOffline(true);
  await page.reload();
  await expect(game.locator('.mode')).toHaveCount(4);
  await game.locator('.mode[data-mode="wave"]').click();
  await expect(game.getByRole('heading', { name: 'Wave Rush' })).toBeVisible();
  await expect(game.locator('#stage')).toHaveAttribute('data-state', 'menu');
  await context.setOffline(false);
});
