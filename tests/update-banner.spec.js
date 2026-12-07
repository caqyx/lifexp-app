// „Dostępna nowa wersja LifeXP — Odśwież” in v1 (update-banner.js, PLAN.md 9.1 C2):
// a new sw.js waits instead of taking over, the page offers the reload at the top, and
// the reload happens only on the tap — typing under the banner loses nothing.
const { test, expect } = require('./support/hermetic');
const { simulateDeploy } = require('./support/deploy');

// sw.js imports the Firebase compat SDK before anything else; a stub with just the
// shape it touches lets its real install/activate/message handlers run (offline.spec.js).
async function stubExternal(context) {
  await context.route('https://www.gstatic.com/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: 'self.firebase = { initializeApp: () => {}, messaging: () => ({ onBackgroundMessage: () => {} }) };',
  }));
  await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
}

test.use({ serviceWorkers: 'allow', viewport: { width: 390, height: 844 } });

const banner = (page) => page.getByRole('status', { name: 'Dostępna nowa wersja LifeXP' });

/** The installed PWA: sw.js active and in control of the page. */
async function openInstalled(page) {
  await page.goto('/v1/index.html');
  await expect
    .poll(() => page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return reg?.active?.state === 'activated' && navigator.serviceWorker.controller !== null;
    }), { timeout: 20000 })
    .toBe(true);
}

/** A deploy: sw.js changes; the page checks for it when it comes back into view. */
async function deployNewWorker(page) {
  await simulateDeploy(page.context());
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test('first install takes over at once, with nothing to offer', async ({ page, context }) => {
  await stubExternal(context);
  await openInstalled(page);
  await page.waitForTimeout(500);
  await expect(banner(page)).toHaveCount(0);
});

test('a new version waits, the banner offers it, and only "Odśwież" reloads into it', async ({ page, context }) => {
  await stubExternal(context);
  await openInstalled(page);
  await deployNewWorker(page);

  await expect(banner(page)).toBeVisible({ timeout: 20000 });
  await expect(banner(page)).toContainText('Dostępna nowa wersja LifeXP');
  expect(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting)).toBe(true);

  // The page stays usable and nothing reloads by itself while the person types.
  await page.evaluate(() => { window.__notReloaded = true; });
  await page.fill('#login-email', 'ktos@example.com');
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__notReloaded)).toBe(true);
  await expect(page.locator('#login-email')).toHaveValue('ktos@example.com');

  const reloaded = page.waitForEvent('load');
  await banner(page).getByRole('button', { name: 'Odśwież' }).click();
  await reloaded;
  expect(await page.evaluate(() => window.__notReloaded)).toBeUndefined();
  await expect
    .poll(() => page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return reg.waiting === null && reg.active?.state === 'activated';
    }))
    .toBe(true);
  await expect(banner(page)).toHaveCount(0);
});

test('"Później" puts the banner away; the waiting version stays for the next start', async ({ page, context }) => {
  await stubExternal(context);
  await page.addInitScript(() => localStorage.setItem('lifexp-lang', 'en'));
  await openInstalled(page);
  await deployNewWorker(page);
  const english = page.getByRole('status', { name: 'A new version of LifeXP is available' });
  await expect(english).toBeVisible({ timeout: 20000 });
  await english.getByRole('button', { name: 'Later' }).click();
  await expect(english).toHaveCount(0);
  expect(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting)).toBe(true);
  // The next start asks again.
  await page.reload();
  await expect(english).toBeVisible({ timeout: 20000 });
});
