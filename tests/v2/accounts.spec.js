// Several accounts on one device (ac-1) on the Firebase emulators: adding by signing in,
// switching with one tap and without a password, a PIN on an account, taking one off the
// list, logging out of one of them — and that nothing of one account shows under another.
const { auth, createUser, db } = require('../support/emulator');
const { test, expect, appUrl, openSignedIn } = require('../support/v2');

test.use({ viewport: { width: 390, height: 844 } });

const person = (name, total) =>
  createUser({ tag: `acc-${name.toLowerCase()}`, profile: { name, points: { total, earnedAllTime: total, spentAllTime: 0 }, achievements: ['first_activity'] } });
const points = (page) => page.getByTestId('points-total');
const list = (page) => page.getByRole('list', { name: 'Konta na tym urządzeniu' });

async function addAccount(page, account) {
  await page.goto(appUrl('#/settings/accounts'));
  await page.getByRole('button', { name: 'Dodaj konto' }).click();
  const sheet = page.getByRole('dialog', { name: 'Dodaj konto' });
  await sheet.getByLabel('E-mail').fill(account.email);
  await sheet.getByLabel('Hasło').fill(account.password);
  await sheet.getByRole('button', { name: 'Zaloguj się', exact: true }).click();
}

async function openMenu(page) {
  await page.locator('.tabbar').getByRole('button', { name: 'Menu' }).click();
  return page.getByRole('dialog', { name: 'Nawigacja' });
}

test('add a second account by signing in, then switch both ways from the menu without a password', async ({ page }) => {
  const ala = await person('Ala', 111);
  const olek = await person('Olek', 222);
  await openSignedIn(page, ala, '#/today');
  await expect(points(page)).toHaveText('111');

  // A wrong password changes nothing.
  await addAccount(page, { ...olek, password: 'zle-haslo' });
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list(page).getByRole('listitem')).toHaveCount(1);

  await addAccount(page, olek);
  await expect(points(page)).toHaveText('222', { timeout: 15000 });
  await expect(page.getByRole('heading', { name: 'Cześć, Olek' })).toBeVisible();
  await expect(page).toHaveURL(/#\/today$/);

  await (await openMenu(page)).getByRole('button', { name: `Przełącz na Ala, ${ala.email}` }).click();
  await expect(points(page)).toHaveText('111', { timeout: 15000 });
  await (await openMenu(page)).getByRole('button', { name: `Przełącz na Olek, ${olek.email}` }).click();
  await expect(points(page)).toHaveText('222', { timeout: 15000 });
  // The choice lasts: a reload stays with Olek.
  await page.reload();
  await expect(points(page)).toHaveText('222');
  // Neither account was written to by the other: the profiles are as they were.
  for (const [who, total] of [[ala, 111], [olek, 222]]) {
    expect((await db.doc(`users/${who.uid}`).get()).data()).toMatchObject({ points: { total }, achievements: ['first_activity'] });
  }
  // No password is kept on the device.
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(stored).not.toContain(ala.password);
});

test('a PIN: asked on switching and on opening the app; wrong tries slow down; the password takes it off', async ({ page, context }) => {
  const ala = await person('Ala', 111);
  const olek = await person('Olek', 222);
  await openSignedIn(page, ala, '#/settings/accounts');
  await page.getByLabel('Wybierz PIN').fill('4071');
  await page.getByLabel('Powtórz PIN').fill('4072');
  await page.getByRole('button', { name: 'Włącz PIN' }).click();
  await expect(page.getByText('PIN-y się różnią.')).toBeVisible();
  await page.getByLabel('Powtórz PIN').fill('4071');
  await page.getByRole('button', { name: 'Włącz PIN' }).click();
  await expect(page.getByText('PIN jest włączony.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('lifexp-v2-accounts'))).not.toContain('4071');
  // The tab that set it is not asked.
  await page.goto(appUrl('#/today'));
  await expect(points(page)).toHaveText('111');

  await addAccount(page, olek);
  await expect(points(page)).toHaveText('222', { timeout: 15000 });
  await (await openMenu(page)).getByRole('button', { name: /Przełącz na Ala/ }).click();
  await expect(page.getByRole('heading', { name: 'Cześć, Ala' })).toBeVisible({ timeout: 15000 });
  await expect(points(page)).toHaveCount(0);
  await expect(page.locator('.shell')).toHaveCount(0);
  await page.getByLabel('PIN').fill('0000');
  await expect(page.getByText('To nie ten PIN.')).toBeVisible();
  await page.getByLabel('PIN').fill('4071');
  await expect(points(page)).toHaveText('111');

  // Opened anew (another tab has its own memory): asked again.
  const again = await context.newPage();
  await again.goto(appUrl('#/today'));
  await expect(again.getByRole('heading', { name: 'Cześć, Ala' })).toBeVisible({ timeout: 15000 });
  await expect(again.locator('.shell')).toHaveCount(0);
  for (let i = 0; i < 5; i++) {
    await expect(again.getByLabel('PIN')).toBeEnabled();
    await again.getByLabel('PIN').fill('1111');
    await expect(again.getByText(/To nie ten PIN|Za dużo prób/)).toBeVisible();
  }
  await expect(again.getByText(/Za dużo prób\. Spróbuj ponownie za \d+ s\./)).toBeVisible();
  await expect(again.getByLabel('PIN')).toBeDisabled();
  await again.getByRole('button', { name: 'Nie pamiętam PIN-u' }).click();
  await again.getByLabel('Hasło').fill(ala.password);
  await again.getByRole('button', { name: 'Zaloguj się', exact: true }).click();
  await expect(points(again)).toHaveText('111');
  await again.reload();
  await expect(points(again)).toHaveText('111');
});

test('logging out leaves the others: the login page offers them; removing one asks first', async ({ page }) => {
  const ala = await person('Ala', 111);
  const olek = await person('Olek', 222);
  await openSignedIn(page, ala, '#/today');
  await addAccount(page, olek);
  await expect(points(page)).toHaveText('222', { timeout: 15000 });
  await (await openMenu(page)).getByRole('button', { name: 'Wyloguj' }).click();
  await expect(page.getByRole('heading', { name: 'Zaloguj się' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Przełącz na Olek/ })).toHaveCount(0);
  await page.getByRole('button', { name: /Przełącz na Ala/ }).click();
  await expect(points(page)).toHaveText('111', { timeout: 15000 });

  await addAccount(page, olek);
  await expect(points(page)).toHaveText('222', { timeout: 15000 });
  await page.goto(appUrl('#/settings/accounts'));
  await page.getByRole('button', { name: 'Usuń z listy: Ala' }).click();
  const ask = page.getByRole('alertdialog', { name: 'Usunąć Ala z tego urządzenia?' });
  await ask.getByRole('button', { name: 'Usuń', exact: true }).click();
  await expect(list(page).getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText('222')).toHaveCount(0);
  // The account itself is untouched.
  expect((await auth.getUser(ala.uid)).email).toBe(ala.email);
});

test('an account whose session the server ended asks for the password instead of opening', async ({ page }) => {
  const ala = await person('Ala', 111);
  const olek = await person('Olek', 222);
  await openSignedIn(page, ala, '#/today');
  await addAccount(page, olek);
  await expect(points(page)).toHaveText('222', { timeout: 15000 });
  await auth.deleteUser(ala.uid);
  await (await openMenu(page)).getByRole('button', { name: /Przełącz na Ala/ }).click();
  await expect(page.getByRole('heading', { name: 'Zaloguj się' })).toBeVisible({ timeout: 15000 });
  // Its kept session went with it: choosing it asks for the password.
  await page.getByRole('button', { name: /Przełącz na Ala/ }).click();
  await expect(page.getByText('To konto trzeba zalogować ponownie. Podaj hasło.')).toBeVisible();
  await page.getByRole('button', { name: /Przełącz na Olek/ }).click();
  await expect(points(page)).toHaveText('222', { timeout: 15000 });
});
