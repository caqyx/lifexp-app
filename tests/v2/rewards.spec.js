// What achievements unlock (rw-1; domain/rewards) on the Firebase emulators: themes of
// one's own, the looks of Today's cards, the burst of a success and the arrangement of
// Today, all from Settings → Wygląd i nagrody; and the wallet's card.
const { createUser, db } = require('../support/emulator');
const { adminAccount } = require('../support/admin');
const { test, expect, appUrl, openSignedIn, screenSettled } = require('../support/v2');

test.use({ viewport: { width: 390, height: 844 } });

const profileOf = async (uid) => (await db.doc(`users/${uid}`).get()).data();
const cssVar = (page, name) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
const holder = (tag, achievements, profile = {}) => createUser({ tag, profile: { achievements, ...profile } });

test('nothing earned yet: every reward says what opens it, and none can be chosen', async ({ page, account }) => {
  await openSignedIn(page, account, '#/settings/style');
  await expect(page.getByText('Za „Tygodniowy wojownik”')).toBeVisible();
  await expect(page.getByText('Za „Limit dobity!”')).toBeVisible();
  await expect(page.getByRole('radio', { name: /Złoto/ })).toBeDisabled();
  await expect(page.getByRole('radio', { name: 'Klasyczny' })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Nowy motyw' })).toHaveCount(0);
});

test("a theme of one's own: made, on at once, before the first paint after a reload, off again", async ({ page }) => {
  const account = await holder('theme', ['streak_7']);
  await openSignedIn(page, account, '#/settings/style');
  await page.getByRole('button', { name: 'Nowy motyw' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nowy motyw' });
  await sheet.getByRole('button', { name: 'Zapisz i włącz' }).click();
  await expect(sheet.getByText('Podaj nazwę motywu.')).toBeVisible();
  await sheet.getByLabel('Nazwa').fill('Las');
  await sheet.getByLabel('Kolor akcentu').fill('#1f9d55');
  await sheet.getByLabel('Kolor tła').fill('#0c1a12');
  // The second colour and codes come with a month's streak.
  await expect(sheet.getByRole('switch', { name: 'Gradient' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Zapisz i włącz' }).click();
  await expect(page.getByText('Motyw „Las” jest włączony.')).toBeVisible();
  const bg = await cssVar(page, '--color-bg');
  expect(bg).not.toBe('#0e0f13');
  await expect.poll(async () => (await profileOf(account.uid)).rewards?.themes?.map((t) => [t.name, t.accent])).toEqual([['Las', '#1f9d55']]);
  // One slot, one theme.
  await expect(page.getByRole('button', { name: 'Nowy motyw' })).toHaveCount(0);

  // index.html puts it on before any script of the app: hold those back and look.
  await page.route('**/assets/*.js', () => {});
  await page.reload({ waitUntil: 'commit' });
  await expect.poll(() => cssVar(page, '--color-bg')).toBe(bg);
  await page.unroute('**/assets/*.js');
  await page.reload();
  await expect(page.locator('.topbar__title')).toHaveText('Ustawienia');
  expect(await cssVar(page, '--color-bg')).toBe(bg);

  await page.getByRole('button', { name: 'Wyłącz', exact: true }).click();
  await expect.poll(() => cssVar(page, '--color-bg')).toBe('#0e0f13');
  await page.getByRole('button', { name: 'Włącz', exact: true }).click();
  await expect.poll(() => cssVar(page, '--color-bg')).toBe(bg);
  // Picking a built-in theme turns it off.
  await page.goto(appUrl('#/settings/appearance'));
  await page.getByRole('radio', { name: 'Gold' }).check({ force: true });
  await expect.poll(() => cssVar(page, '--color-bg')).not.toBe(bg);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'gold');
});

test("a month's streak: gradients and a theme from a code; deleting has undo", async ({ page }) => {
  const account = await holder('theme-code', ['streak_7', 'streak_30']);
  await openSignedIn(page, account, '#/settings/style');
  await page.getByLabel('Kod motywu od kogoś').fill('coś');
  await page.getByRole('button', { name: 'Dodaj z kodu' }).click();
  await expect(page.getByText('To nie jest kod motywu LifeXP.')).toBeVisible();
  await page.getByLabel('Kod motywu od kogoś').fill('LXP1-dff7a181a1024ff2d95r-Zach%C3%B3d');
  await page.getByRole('button', { name: 'Dodaj z kodu' }).click();
  await expect(page.getByText('Motyw „Zachód” jest włączony.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Własne motywy' }).getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: 'Edytuj motyw Zachód' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edytuj motyw' });
  await expect(sheet.getByRole('switch', { name: 'Gradient' })).toBeChecked();
  await sheet.getByRole('button', { name: 'Usuń motyw' }).click();
  await expect.poll(async () => (await profileOf(account.uid)).rewards.themes).toEqual([]);
  await page.getByRole('button', { name: 'Cofnij' }).click();
  await expect.poll(async () => (await profileOf(account.uid)).rewards.themes.length).toBe(1);
});

test('looks of the cards and the wallet: chosen in Settings, worn on Today', async ({ page }) => {
  const account = await holder('looks', ['pts_1000', 'money_100']);
  await db.doc(`users/${account.uid}/money/balance`).set({ current: 120.5 });
  const today = new Date();
  const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const txs = db.collection(`users/${account.uid}/moneyTransactions`);
  await txs.add({ type: 'income', amount: 150, category: 'kieszonkowe', note: '', date: day, source: 'manual', createdAt: new Date(Date.now() - 60000) });
  await txs.add({ type: 'expense', amount: 29.5, category: 'gry', note: 'Kino', date: day, source: 'manual', pointsCost: 0, createdAt: new Date() });
  await openSignedIn(page, account, '#/settings/style');
  await page.getByRole('radio', { name: 'Zorza' }).check({ force: true });
  await page.getByRole('radio', { name: 'Skóra' }).check({ force: true });
  await expect.poll(async () => (await profileOf(account.uid)).rewards).toMatchObject({ hero: 'aurora', wallet: 'leather' });

  await page.goto(appUrl('#/today'));
  await expect(page.locator('.today-hero')).toHaveClass(/today-hero--aurora/);
  const wallet = page.locator('.today-wallet');
  await expect(wallet.locator('.wallet-art--leather')).toBeVisible();
  await expect(page.getByTestId('balance')).toHaveText('120,50 zł');
  await expect(wallet).toContainText('Wpływy');
  await expect(wallet).toContainText('150,00 zł');
  await expect(wallet).toContainText('29,50 zł');
  await expect(wallet).toContainText('Ostatnio: Kino');
  await expect(wallet).toHaveAttribute('href', '#/money');
});

test('a success plays the chosen burst and leaves nothing behind; reduced motion has none', async ({ page }) => {
  const account = await holder('burst', ['first_purchase']);
  await openSignedIn(page, account, '#/settings/style');
  await page.getByRole('radio', { name: 'Monety' }).check({ force: true });
  await expect(page.locator('.ui-burst--coins')).toHaveCount(1);
  await expect(page.locator('.ui-burst')).toHaveCount(0, { timeout: 4000 });
  await expect.poll(async () => (await profileOf(account.uid)).rewards?.celebration).toBe('coins');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('radio', { name: 'Gwiazdy' }).check({ force: true });
  await expect.poll(async () => (await profileOf(account.uid)).rewards?.celebration).toBe('stars');
  await expect(page.locator('.ui-burst')).toHaveCount(0);
});

test("Today's cards: moved and hidden, then back to the usual layout", async ({ page }) => {
  const account = await holder('layout', ['daily_limit']);
  await openSignedIn(page, account, '#/settings/style');
  const cards = page.getByRole('list', { name: 'Układ ekranu Dziś' });
  for (let i = 0; i < 3; i++) await cards.getByRole('button', { name: 'Wyżej: Cele' }).click();
  await cards.getByRole('switch', { name: 'Punkty i poziom' }).uncheck();
  await expect.poll(async () => (await profileOf(account.uid)).rewards?.today?.hidden).toEqual(['points']);
  await page.goto(appUrl('#/today'));
  await expect(page.getByRole('heading', { name: 'Cele', exact: true })).toBeVisible();
  await expect(page.locator('.today-hero')).toHaveCount(0);
  const titles = await page.locator('.ui-section__title').allTextContents();
  expect(titles.indexOf('Cele')).toBeLessThan(titles.indexOf('Ważne dzisiaj'));
  await page.goto(appUrl('#/settings/style'));
  await page.getByRole('button', { name: 'Przywróć domyślny' }).click();
  await page.goto(appUrl('#/today'));
  await expect(page.locator('.today-hero')).toBeVisible();
});

test('the settings of style fit a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const account = await holder('style-fit', ['streak_7', 'streak_30', 'daily_limit', 'pts_1000', 'pts_5000', 'money_100']);
  await openSignedIn(page, account, '#/settings/style');
  await screenSettled(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

const localDay = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

for (const lang of ['pl', 'en']) {
  test(`thousands fit their boxes on a small phone (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 1800 });
    const account = await createUser({ tag: `thousands-${lang}`, profile: { lang, moneyIncomeAllTime: 12000, achievements: ['money_100'], rewards: { wallet: 'leather' } } });
    await db.doc(`users/${account.uid}/money/balance`).set({ current: 1234567.89 });
    const txs = db.collection(`users/${account.uid}/moneyTransactions`);
    await txs.add({ type: 'income', amount: 12000, category: 'kieszonkowe', note: '', date: localDay(), source: 'manual', createdAt: new Date() });
    await txs.add({ type: 'expense', amount: 4321.55, category: 'transport', note: '', date: localDay(), source: 'manual', pointsCost: 0, createdAt: new Date(Date.now() - 60000) });
    await openSignedIn(page, account);
    await expect(page.locator('.notice-bell')).toHaveText(lang === 'pl' ? 'Powiadomienia' : 'Notifications');
    const wallet = page.locator('.today-wallet');
    const short = lang === 'pl' ? ['12 tys. zł', '4,32 tys. zł'] : ['PLN 12K', 'PLN 4.32K'];
    await expect(wallet.locator('.today-wallet__amount [aria-hidden]')).toHaveText(short);
    await expect(wallet.locator('.today-wallet__amount .visually-hidden').last()).toHaveText(lang === 'pl' ? '4321,55 zł' : 'PLN 4,321.55');
    /** Every amount stays inside its box, on one line. */
    const fits = (selector) =>
      page.locator(selector).evaluateAll((els) =>
        els.every((el) => {
          const range = document.createRange();
          range.selectNodeContents(el.querySelector('[aria-hidden]') ?? el);
          const text = range.getBoundingClientRect();
          const box = el.closest('.today-wallet__flow, .today-wallet, .money-tx, .ui-card').getBoundingClientRect();
          const lineHeight = parseFloat(getComputedStyle(el).fontSize) * 2;
          return text.width > 0 && text.right <= box.right - 4 && text.height < lineHeight;
        }),
      );
    await screenSettled(page);
    expect(await fits('.today-wallet__amount, .today-wallet__value, .today-wallet__last-amount')).toBe(true);

    await page.goto(appUrl('#/money'));
    await expect(page.locator('.money-hero .wallet-art--leather')).toBeVisible();
    // The list keeps the grosze: only a round amount is shortened.
    await expect(page.locator('.money-tx__amount').first()).toContainText(lang === 'pl' ? '+12 tys. zł' : '+PLN 12K');
    await expect(page.locator('.money-tx__amount').last()).toHaveText(lang === 'pl' ? '−4321,55 zł' : '−PLN 4,321.55');
    await screenSettled(page);
    expect(await fits('.money-hero__value, .money-tx__amount')).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('achievements are recorded without opening Today', async ({ page }) => {
  const account = await createUser({ tag: 'award-anywhere', profile: { moneyIncomeAllTime: 12000 } });
  await openSignedIn(page, account, '#/stats/achievements');
  await expect(page.getByTestId('badges-count')).toHaveText('6 z 13');
  await expect
    .poll(async () => (await profileOf(account.uid)).achievements)
    .toEqual(['money_100', 'money_500', 'money_1000', 'money_2500', 'money_5000', 'money_10000']);
  await expect(page.getByText(/Nowe osiągnięci/).first()).toBeVisible();
});

test('the admin has everything open for testing; only what was earned is recorded', async ({ page }) => {
  const account = await adminAccount();
  await openSignedIn(page, account, '#/stats/achievements');
  await expect(page.getByTestId('badges-count')).toHaveText('13 z 13');
  await expect(page.getByText('Konto administratora: wszystko odblokowane do testów.')).toBeVisible();
  await page.goto(appUrl('#/settings/style'));
  for (const name of ['Złoto', 'Galaktyka', 'Konfetti']) await expect(page.getByRole('radio', { name })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Nowy motyw' })).toBeVisible();
  expect((await profileOf(account.uid)).achievements ?? []).toEqual([]);
});
