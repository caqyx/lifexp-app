// M4 at the cutover (PLAN.md 5.4, 9.1 C3): the first start of v2 moves the account to
// local days (`dayKeyMode: 'local'` with its marker `migrations.M4`, once); from then on
// new dailyLog entries go under the device's local day. Checked on a device far east of
// UTC, where the local day is often not the UTC one.
const { FieldValue } = require('firebase-admin/firestore');
const { createUser, db, openApp, serveCdnFromNpm } = require('../support/emulator');
const { test, expect, openSignedIn } = require('../support/v2');

const ZONE = 'Pacific/Kiritimati'; // UTC+14
test.use({ viewport: { width: 390, height: 844 }, timezoneId: ZONE });

const localDay = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
const profileOf = async (uid) => (await db.doc(`users/${uid}`).get()).data();

test('the first start sets local days once; an activity then goes under the local day', async ({ page }) => {
  const account = await createUser({ tag: 'm4' });
  // An account from before the cutover: v1's UTC days, no marker.
  await db.doc(`users/${account.uid}`).update({ dayKeyMode: FieldValue.delete(), migrations: FieldValue.delete() });
  await openSignedIn(page, account, '#/today');
  await expect.poll(async () => (await profileOf(account.uid)).dayKeyMode).toBe('local');
  const marker = (await profileOf(account.uid)).migrations.M4;
  expect(new Date(marker).toISOString()).toBe(marker);

  // Another start does not run it again.
  await page.reload();
  await expect(page.locator('.topbar__title')).toHaveText('Dziś');
  await page.waitForTimeout(500);
  expect((await profileOf(account.uid)).migrations.M4).toBe(marker);

  await page.getByRole('button', { name: 'Zapisz aktywność' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nowa aktywność' });
  await expect(sheet.getByRole('option', { name: /Nauka/ })).toBeAttached();
  await sheet.getByLabel('Aktywność', { exact: true }).selectOption({ index: 1 });
  await sheet.getByRole('button', { name: '60 min' }).click();
  const before = new Date();
  await sheet.getByRole('button', { name: 'Zapisz aktywność' }).click();
  await expect(sheet).toBeHidden();
  const after = new Date();

  const days = new Set([localDay(before), localDay(after)]);
  await expect
    .poll(async () => {
      const logs = (await db.collection(`users/${account.uid}/dailyLog`).get()).docs.filter((d) => d.data().pointsEarned > 0);
      return logs.map((d) => d.id).filter((id) => days.has(id)).length;
    })
    .toBe(1);
});

test.describe('v1 on a desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('v1 (the fallback under /v1/) still starts on a migrated account', async ({ page, context }) => {
    const account = await createUser({ tag: 'm4-v1', profile: { dayKeyMode: 'local', migrations: { M4: new Date().toISOString() } } });
    await openSignedIn(page, account, '#/today');
    await serveCdnFromNpm(context);
    await openApp(page);
    await expect(page.locator('#user-name')).toHaveText('Tester');
  });
});
