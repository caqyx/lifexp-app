// Settings → Powiadomienia (PLAN.md 9.1 C3; v1 settings.js): the hours written as v1
// writes notifHours, and turning push on only on a tap. A real token needs a push
// service (FCM), which tests never reach: on a real phone that is the owner's check.
const { db } = require('../support/emulator');
const { test, expect, appUrl, openSignedIn } = require('../support/v2');

test.use({ viewport: { width: 390, height: 844 } });

const profileOf = async (uid) => (await db.doc(`users/${uid}`).get()).data();
const tokensOf = async (uid) => (await db.collection(`users/${uid}/fcmTokens`).get()).size;

test("reminder hours: up to three, no repeats, saved as v1's notifHours", async ({ page, account }) => {
  await openSignedIn(page, account, '#/settings/notifications');
  await expect(page.getByRole('heading', { name: 'Godziny przypomnień' })).toBeVisible();
  await expect(page.getByText('Brak wybranych godzin — przypomnienia nie będą wysyłane.')).toBeVisible();

  const hour = page.getByLabel('Godzina');
  const add = page.getByRole('main').getByRole('button', { name: 'Dodaj', exact: true });
  await add.click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Wybierz godzinę');
  for (const h of ['18', '9', '12']) {
    await hour.selectOption(h);
    await add.click();
  }
  await expect.poll(async () => (await profileOf(account.uid)).notifHours).toEqual([18, 9, 12]);
  // Shown earliest first.
  await expect(page.getByRole('list', { name: 'Godziny przypomnień' }).getByRole('listitem')).toHaveText([/9:00/, /12:00/, /18:00/]);

  await hour.selectOption('20');
  await add.click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Możesz wybrać najwyżej 3 godziny.');
  await page.getByRole('button', { name: 'Usuń 9:00' }).click();
  await expect.poll(async () => (await profileOf(account.uid)).notifHours).toEqual([18, 12]);
  await hour.selectOption('18');
  await add.click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Ta godzina już jest na liście.');

  // The Settings list says which hours are set.
  await page.goto(appUrl('#/settings'));
  await expect(page.getByRole('link', { name: /Powiadomienia/ })).toContainText('12:00, 18:00');
});

test('notifications blocked in the browser: it says where to allow them, and writes no token', async ({ page, account }) => {
  // Headless Chromium (the tests' default) has notifications denied, as after "Block".
  await openSignedIn(page, account, '#/settings/notifications');
  await expect(page.getByText('Powiadomienia są zablokowane w ustawieniach przeglądarki. Zezwól na nie tam, potem wróć tutaj.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Włącz powiadomienia' })).toHaveCount(0);
  expect(await tokensOf(account.uid)).toBe(0);
});
