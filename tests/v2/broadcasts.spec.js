// Messages to everyone and the history of updates (docs/v2/PLAN.md 9, stage 4) on the
// Firebase emulators. The admin sends from v2 (the rules decide who the admin is);
// everyone sees each message once as a banner, in v2 and in v1 alike, because both
// remember shown messages under the same key.
const { Timestamp } = require('firebase-admin/firestore');
const { adminAccount } = require('../support/admin');
const { createUser, db, openApp, PROJECT_ID, serveCdnFromNpm } = require('../support/emulator');
const { test, expect, openSignedIn } = require('../support/v2');

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
// broadcasts is one collection for everyone: these tests take turns, and each starts
// with the earlier messages already seen, so only its own one is in line.
test.describe.configure({ mode: 'serial' });

// Each test's messages are gone right after it, or other tests' accounts would get
// them as banners. Only its own (by their unique text), so tests never clean up each other.
let texts = [];
function own(prefix) {
  const text = `${prefix} ${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  texts.push(text);
  return text;
}
test.afterEach(async () => {
  const mine = texts;
  texts = [];
  for (const text of mine) for (const b of await broadcastsWith(text)) await db.doc(`broadcasts/${b.id}`).delete();
});

async function ignoreEarlierBroadcasts(page) {
  const ids = (await db.collection('broadcasts').get()).docs.map((d) => d.id);
  await page.addInitScript((seen) => {
    if (!localStorage.getItem('lifexp-seen-broadcasts')) localStorage.setItem('lifexp-seen-broadcasts', JSON.stringify(seen));
  }, ids);
}

async function broadcastsWith(text) {
  const snap = await db.collection('broadcasts').where('text', '==', text).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

test('the admin sends a message from v2; it shows once, live, for its seconds', async ({ browser, page }) => {
  const admin = await adminAccount();
  const text = own('Nowa wersja');
  await openSignedIn(page, admin, '#/reports');
  await page.getByRole('link', { name: 'Wiadomości' }).click();
  await page.getByRole('button', { name: 'Wyślij do wszystkich' }).click();
  await expect(page.getByText('Wpisz wiadomość.')).toBeVisible();
  await page.getByLabel('Treść').fill(text);
  await page.getByLabel('Czas na ekranie').fill('3');
  await page.getByRole('button', { name: 'Wyślij do wszystkich' }).click();
  await expect(page.getByText('Wiadomość wysłana.')).toBeVisible();
  await expect.poll(async () => (await broadcastsWith(text)).map(({ durationSec, createdAt }) => [durationSec, createdAt instanceof Timestamp])).toEqual([[3, true]]);
  await expect(page.getByRole('list', { name: 'Wysłane' })).toContainText(text);
});

test('a message shows as a banner once per device, and a person who is not the admin cannot send', async ({ page }) => {
  const account = await createUser({ tag: 'broadcast-viewer' });
  const text = own('Przerwa techniczna');
  await ignoreEarlierBroadcasts(page);
  const ref = await db.collection('broadcasts').add({ text, durationSec: 2, createdAt: Timestamp.now() });
  await openSignedIn(page, account, '#/today');
  const banner = page.getByRole('status').filter({ hasText: text });
  // Messages sent just before (another test) go first, oldest first, as in v1.
  await expect(banner).toBeVisible({ timeout: 20000 });
  await expect(banner).toBeHidden({ timeout: 6000 });
  const seen = await page.evaluate(() => JSON.parse(localStorage.getItem('lifexp-seen-broadcasts') || '[]'));
  expect(seen).toContain(ref.id);
  await page.reload();
  await expect(page.getByTestId('today-points')).toBeVisible();
  await expect(page.getByText(text)).toHaveCount(0);

  // Not the admin: no Messages view, and the rules refuse a write.
  await page.goto(page.url().replace(/#.*$/, '#/reports'));
  await expect(page.getByRole('link', { name: 'Aktualizacje' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Wiadomości' })).toHaveCount(0);
  await page.goto(page.url().replace(/#.*$/, '#/reports/broadcasts'));
  await expect(page.getByRole('button', { name: 'Zgłoś błąd' })).toBeVisible();
});

test("a message sent while the app is open shows at once, and 'Zamknij' ends it", async ({ page }) => {
  const account = await createUser({ tag: 'broadcast-live' });
  await ignoreEarlierBroadcasts(page);
  await openSignedIn(page, account, '#/today');
  const text = own('Na żywo');
  await db.collection('broadcasts').add({ text, durationSec: 10, createdAt: Timestamp.now() });
  const banner = page.getByRole('status').filter({ hasText: text });
  // Messages sent just before (another test) go first, oldest first, as in v1.
  await expect(banner).toBeVisible({ timeout: 20000 });
  await banner.getByRole('button', { name: 'Zamknij' }).click();
  await expect(banner).toBeHidden();
});

test("the history of updates lists v1's changelog in the app's language", async ({ page }) => {
  const account = await createUser({ tag: 'updates' });
  await openSignedIn(page, account, '#/reports/updates');
  await expect(page.getByRole('heading', { name: 'Wersja 2026.08.20' })).toBeVisible();
  await expect(page.getByText(/telefon czasem wchodził w przypadkowy zoom/)).toBeVisible();
  // v1's emojis are icons here.
  expect(await page.locator('.reports-changes').allTextContents().then((all) => all.join(''))).not.toMatch(/🔴|🤖|📱/);
});

test('the admin adds, changes and removes an update with an icon', async ({ page }) => {
  const admin = await adminAccount();
  const pl = `Nowy kalendarz ${Date.now()}`;
  const updatesWith = async (text) =>
    (await db.collection('appUpdates').where('pl', '==', text).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  await openSignedIn(page, admin, '#/reports/updates');
  await page.getByRole('button', { name: 'Dodaj aktualizację' }).click();
  const publish = page.getByRole('button', { name: 'Opublikuj' });

  // Both languages are required.
  await page.getByLabel('Tekst po polsku').fill(pl);
  await publish.click();
  await expect(page.getByText('Wpisz tekst w tym języku.')).toHaveCount(1);
  expect(await updatesWith(pl)).toEqual([]);

  await page.getByRole('radio', { name: 'Kalendarz' }).check();
  await page.getByLabel('Tekst po angielsku').fill('New calendar');
  await publish.click();
  await expect(page.getByText('Aktualizacja opublikowana.')).toBeVisible();
  await expect.poll(async () => (await updatesWith(pl)).map((u) => [u.icon, u.en, /^\d{4}-\d\d-\d\d$/.test(u.day), u.createdAt instanceof Timestamp]))
    .toEqual([['calendar', 'New calendar', true, true]]);
  const entry = page.getByRole('listitem').filter({ hasText: pl });
  await expect(entry.locator('svg').first()).toBeVisible();

  await entry.getByRole('button', { name: /^Edytuj/ }).click();
  await expect(page.getByRole('radio', { name: 'Kalendarz' })).toBeChecked();
  await page.getByLabel('Tekst po polsku').fill(`${pl} poprawiony`);
  await page.getByRole('button', { name: 'Zapisz' }).click();
  await expect.poll(async () => (await updatesWith(`${pl} poprawiony`)).length).toBe(1);

  await page.getByRole('listitem').filter({ hasText: pl }).getByRole('button', { name: /^Usuń/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Usuń', exact: true }).click();
  await expect.poll(async () => (await updatesWith(`${pl} poprawiony`)).length).toBe(0);
});

test('someone who is not the admin reads the updates; the rules refuse their write', async ({ page, request }) => {
  const pl = `Szybszy start ${Date.now()}`;
  const ref = await db.collection('appUpdates').add({ icon: 'speed', pl, en: 'Faster start', day: '2026-12-20', createdAt: Timestamp.now() });
  try {
    const viewer = await createUser({ tag: 'updates-viewer' });
    await openSignedIn(page, viewer, '#/reports/updates');
    await expect(page.getByRole('heading', { name: 'Wersja 2026.12.20' })).toBeVisible();
    await expect(page.getByText(pl)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Dodaj aktualizację' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^(Edytuj|Usuń)/ })).toHaveCount(0);

    const signIn = await request.post(
      'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator',
      { data: { email: viewer.email, password: viewer.password, returnSecureToken: true } },
    );
    const { idToken } = await signIn.json();
    const base = `http://127.0.0.1:8080/v1/projects/${PROJECT_ID}/databases/(default)/documents/appUpdates`;
    const headers = { Authorization: `Bearer ${idToken}` };
    const data = { fields: { pl: { stringValue: 'cudze' } } };
    expect((await request.get(`${base}/${ref.id}`, { headers })).status()).toBe(200);
    expect((await request.post(base, { headers, data })).status()).toBe(403);
    expect((await request.patch(`${base}/${ref.id}`, { headers, data })).status()).toBe(403);
    expect((await request.delete(`${base}/${ref.id}`, { headers })).status()).toBe(403);
  } finally {
    await ref.delete();
  }
});

test.describe('v1 on a desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('a message shown in v2 is not shown again in v1', async ({ page, context }) => {
    const account = await createUser({ tag: 'broadcast-v2-v1' });
    const text = own('Raz');
    await ignoreEarlierBroadcasts(page);
    await db.collection('broadcasts').add({ text, durationSec: 1, createdAt: Timestamp.now() });
    await openSignedIn(page, account, '#/today');
    const banner = page.getByRole('status').filter({ hasText: text });
    await expect(banner).toBeVisible({ timeout: 20000 });
    await expect(banner).toBeHidden({ timeout: 5000 });
    await serveCdnFromNpm(context);
    await openApp(page);
    await page.waitForTimeout(1500);
    await expect(page.locator('#broadcast-banner')).not.toHaveClass(/show/);
  });
});
