// Turning push on (Settings → Powiadomienia, PLAN.md 9.1 C3) where the browser can
// allow notifications: full Chromium, since the default headless shell always denies
// them (as tests/v2/sw-push.spec.js). A real token needs a push service (FCM), which
// tests never reach: on a real phone that is the owner's check.
const { db } = require('../support/emulator');
const { test, expect, openSignedIn } = require('../support/v2');

test.use({ viewport: { width: 390, height: 844 }, channel: 'chromium' });

const tokensOf = async (uid) => (await db.collection(`users/${uid}/fcmTokens`).get()).size;

test('allowed, but no token on this device: says so and writes nothing', async ({ page, context, account }) => {
  await context.grantPermissions(['notifications']);
  await openSignedIn(page, account, '#/settings/notifications');
  await expect(page.getByText('Powiadomienia są włączone na tym urządzeniu.')).toBeVisible();
  // The Service Worker is blocked in these tests, so there is nothing to subscribe with.
  await page.getByRole('button', { name: 'Odśwież powiadomienia na tym urządzeniu' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Nie udało się włączyć powiadomień na tym urządzeniu. Spróbuj ponownie za chwilę.');
  expect(await tokensOf(account.uid)).toBe(0);
});

test('not decided yet: the permission is asked only on the tap; a refusal writes no token', async ({ page, context, account }) => {
  await openSignedIn(page, account, '#/settings/notifications');
  await expect(page.getByText('Powiadomienia są wyłączone na tym urządzeniu.')).toBeVisible();
  // Nobody answers the browser's question in a test: it counts as a refusal.
  await page.getByRole('button', { name: 'Włącz powiadomienia' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Nie udzielono zgody na powiadomienia.');
  expect(await tokensOf(account.uid)).toBe(0);
});
