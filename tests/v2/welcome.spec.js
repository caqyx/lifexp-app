// "Co nowego" after the cutover (PLAN.md 9.1, C3; app/welcome.ts): the first time v2
// opens for an account on a device, a few cards before the app — shown once, skippable,
// "Zaczynamy" on the last one opens Today; another account on the same device sees it too.
const { createUser } = require('../support/emulator');
const { test, expect, appUrl, signIn } = require('../support/v2');

test.use({ viewport: { width: 390, height: 844 }, showWelcome: true });

const title = (page) => page.getByRole('heading', { level: 1 });
const shell = (page) => page.locator('.shell');

async function signInFresh(page, account, hash = '#/today') {
  await page.goto(appUrl(hash));
  await signIn(page, account);
}

test('shown once: four cards, "Zaczynamy" opens Today, and a reload goes straight to the app', async ({ page, account }) => {
  await signInFresh(page, account, '#/money');
  await expect(page.getByText('Co nowego w LifeXP')).toBeVisible();
  await expect(title(page)).toHaveText('Nowy wygląd, te same dane');
  await expect(shell(page)).toHaveCount(0);

  const titles = ['Kalendarz, Czytnik i gry', 'Ex-us i powiadomienia', 'Wszystko pod ręką'];
  for (const next of titles) {
    await page.getByRole('button', { name: 'Dalej' }).click();
    await expect(title(page)).toHaveText(next);
    // The new card's title takes the focus (screen readers read it).
    await expect(title(page)).toBeFocused();
  }
  await page.getByRole('button', { name: 'Wstecz' }).click();
  await expect(title(page)).toHaveText('Ex-us i powiadomienia');
  await page.getByRole('button', { name: 'Dalej' }).click();
  // The last card has no "Pomiń", only "Zaczynamy".
  await expect(page.getByRole('button', { name: 'Pomiń' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Zaczynamy' }).click();

  await expect(page.locator('.topbar__title')).toHaveText('Dziś');
  await expect(page).toHaveURL(/#\/today$/);
  await page.reload();
  await expect(page.locator('.topbar__title')).toHaveText('Dziś');
  await expect(page.getByText('Co nowego w LifeXP')).toHaveCount(0);
});

test('"Pomiń" ends it at once; another account on this device still sees it once', async ({ page, account }) => {
  await signInFresh(page, account);
  await page.getByRole('button', { name: 'Pomiń' }).click();
  await expect(page.locator('.topbar__title')).toHaveText('Dziś');
  expect(await page.evaluate((uid) => localStorage.getItem(`lifexp-v2-welcome:${uid}`), account.uid)).toBe('1');

  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('region', { name: 'Konto' }).getByRole('button', { name: 'Wyloguj' }).click();
  const other = await createUser({ tag: 'welcome-other' });
  await signIn(page, other);
  await expect(page.getByText('Co nowego w LifeXP')).toBeVisible();
});

test.describe('reduced motion and English', () => {
  test('the cards follow the language; with reduced motion they appear without animating', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const account = await createUser({ tag: 'welcome-en', profile: { lang: 'en' } });
    await signInFresh(page, account);
    await expect(page.getByText("What's new in LifeXP")).toBeVisible();
    await expect(title(page)).toHaveText('A new look, the same data');
    // The tokens are 0 ms with reduced motion, so the card's slide-in takes no time.
    expect(await page.locator('.welcome__card').evaluate((el) => getComputedStyle(el).animationDuration)).toBe('0s');
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect(page.locator('.topbar__title')).toHaveText('Today');
  });
});
