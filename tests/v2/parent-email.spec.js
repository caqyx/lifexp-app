// Settings → the parent's e-mail (docs/v2/PLAN.md 9, stage 4g; sec-1), the states that need
// no code. Sending and checking the code is the server's: parent-email-server.spec.js.
const { createUser, db } = require('../support/emulator');
const { test, expect, openSignedIn } = require('../support/v2');

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

const supervised = (tag, profile = {}) => createUser({ tag, profile: { name: 'Ola', accountMode: 'supervised', ...profile } });
const profileOf = async (uid) => (await db.doc(`users/${uid}`).get()).data();

test('solo accounts have no parent section', async ({ page }) => {
  const account = await createUser({ tag: 'parent-solo' });
  await openSignedIn(page, account, '#/settings/account');
  await expect(page.getByRole('heading', { name: 'Tryb konta' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'E-mail rodzica' })).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Raport tygodniowy' })).toHaveCount(0);
});

test('a pending address can be cancelled, with a code v1 left', async ({ page }) => {
  const account = await supervised('parent-cancel', {
    pendingParentEmail: 'tata@poczta.pl',
    parentEmailCode: '123456',
    parentEmailCodeExpiry: Date.now() - 1000,
  });
  await openSignedIn(page, account, '#/settings/account');
  await expect(page.getByLabel('Kod z e-maila')).toBeVisible();
  await page.getByRole('button', { name: 'Anuluj' }).click();
  await expect(page.getByLabel('Adres rodzica')).toBeVisible();
  await expect.poll(async () => Object.keys(await profileOf(account.uid)).filter((k) => k.startsWith('pending') || k.startsWith('parentEmailCode'))).toEqual([]);
});

for (const [name, profile] of [
  ['typed at sign-up', {}],
  ['marked as verified by the account itself', { parentEmailVerifiedAt: '2026-10-01T10:00:00.000Z' }],
])
  test(`an address ${name} counts only after the server's code`, async ({ page }) => {
    const account = await supervised('parent-unconfirmed', { parentEmail: 'mama@poczta.pl', ...profile });
    await openSignedIn(page, account, '#/settings/account');
    await expect(page.getByText(/nie jest jeszcze potwierdzony kodem/)).toBeVisible();
    await expect(page.getByLabel('Adres rodzica')).toHaveValue('mama@poczta.pl');
    await expect(page.getByText('Najpierw potwierdź e-mail rodzica, inaczej raport nie wyjdzie.')).toBeVisible();
  });

test('with a confirmed address the weekly report can be turned on', async ({ page }) => {
  const account = await supervised('parent-report', {
    parentEmail: 'Mama@poczta.pl',
    verifiedParentEmail: 'mama@poczta.pl',
    parentEmailVerifiedAt: '2026-12-25T10:00:00.000Z',
  });
  await openSignedIn(page, account, '#/settings/account');
  await expect(page.getByText('Potwierdzony adres: Mama@poczta.pl')).toBeVisible();
  await expect(page.getByText('Co tydzień na Mama@poczta.pl.')).toBeVisible();
  await page.getByRole('switch', { name: 'Raport tygodniowy' }).check();
  await expect.poll(async () => (await profileOf(account.uid)).autoReport).toBe(true);
});
