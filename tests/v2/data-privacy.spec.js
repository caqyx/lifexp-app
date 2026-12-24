// Crash reports and "Pobierz moje dane" (rel-1) on the Firebase emulators, against the
// real rules. A crash is real: the module's chunk is replaced with one that throws.
const fs = require('fs');
const { Timestamp } = require('firebase-admin/firestore');
const { adminAccount } = require('../support/admin');
const { createUser, db } = require('../support/emulator');
const { test, expect, appUrl, openSignedIn, skipWelcome } = require('../support/v2');

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

const tag = () => `${Date.now()}${Math.random().toString(36).slice(2, 6)}`;

/** The Goals screen throws `message` while it renders. */
const breakGoals = (page, message) =>
  page.route(/\/assets\/GoalsPage-[\w-]+\.js$/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: `function Broken() { throw new TypeError(${JSON.stringify(message)}); }\nexport { Broken as default };` }),
  );
const reportsWith = async (text) => (await db.collection('crashReports').get()).docs.map((d) => d.data()).filter((r) => r.message.includes(text));
const waiting = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lifexp-crashes') ?? '{"queue":[]}').queue.length);

test('a broken screen says so, the menu still works, and an anonymous report goes out once', async ({ page, account }) => {
  const id = `crash${tag().slice(-8)}`;
  await breakGoals(page, `${id} "sekretna notatka" ola@example.com`);
  await openSignedIn(page, account, '#/goals');
  const crash = page.getByTestId('crash');
  await expect(crash).toContainText('Coś poszło nie tak');
  await expect(crash).toContainText('Anonimowy raport');
  await expect.poll(() => reportsWith(id)).toHaveLength(1);
  const [report] = await reportsWith(id);
  expect(report).toMatchObject({ kind: 'screen', message: `TypeError: ${id} "…" <email>`, screen: '/goals', version: expect.stringMatching(/^v2-(dev|[0-9a-f]{7})$/) });
  expect(report.stack).toMatch(/^at .*Broken.* \(GoalsPage-[\w-]+\.js:1:\d+\)/);
  // Nothing says whose it is.
  expect(Object.keys(report).sort()).toEqual(['createdAt', 'device', 'kind', 'message', 'screen', 'stack', 'version']);
  expect(JSON.stringify(report)).not.toContain(account.uid);

  await crash.getByRole('button', { name: 'Wróć na Dziś' }).click();
  await expect(page.getByTestId('points-total')).toBeVisible();
  await page.goto(appUrl('#/goals'));
  await expect(crash).toBeVisible();
  await page.waitForTimeout(800);
  expect(await reportsWith(id)).toHaveLength(1);

  // Reload helps once the screen is mended.
  await page.unroute(/\/assets\/GoalsPage-[\w-]+\.js$/);
  await crash.getByRole('button', { name: 'Odśwież' }).click();
  await expect(crash).toHaveCount(0);
  await expect(page.locator('.topbar__title')).toHaveText('Cele');
});

test('an error in the background is reported; a lost network is not; offline it waits for the next start', async ({ page, account, context }) => {
  const id = `bg${tag().slice(-8)}`;
  await openSignedIn(page, account);
  await page.evaluate((m) => void Promise.reject(new Error(m)), id);
  await expect.poll(() => reportsWith(id)).toHaveLength(1);
  expect((await reportsWith(id))[0].kind).toBe('background');
  await page.evaluate(() => void Promise.reject(new TypeError('Failed to fetch')));

  await context.setOffline(true);
  await page.evaluate((m) => void Promise.reject(new Error(m)), `${id}off`);
  await expect.poll(() => waiting(page)).toBe(1);
  await context.setOffline(false);
  await page.reload();
  await expect.poll(() => reportsWith(`${id}off`), { timeout: 20000 }).toHaveLength(1);
  await expect.poll(() => waiting(page)).toBe(0);
});

test('turned off in Settings: the crash screen stays, no report goes out', async ({ page, account }) => {
  const id = `off${tag().slice(-8)}`;
  await openSignedIn(page, account, '#/settings/data');
  await page.getByRole('switch', { name: 'Wysyłaj anonimowe raporty' }).uncheck();
  await expect.poll(async () => (await db.doc(`users/${account.uid}`).get()).data().crashReports).toBe(false);
  await breakGoals(page, id);
  await page.goto(appUrl('#/goals'));
  await expect(page.getByTestId('crash')).toBeVisible();
  await expect(page.getByTestId('crash')).not.toContainText('raport');
  await page.waitForTimeout(800);
  expect(await reportsWith(id)).toHaveLength(0);
  expect(await waiting(page)).toBe(0);
});

test('the admin sees one row per bug and deletes it; others have no such view', async ({ page, browser }) => {
  const id = `adm${tag().slice(-8)}`;
  const seed = (patch) =>
    db.collection('crashReports').add({ kind: 'screen', message: `TypeError: ${id}`, stack: 'at f (x.js:1:2)', screen: '/money', version: 'v2-abc', device: 'iPhone · Safari 17', createdAt: Timestamp.now(), ...patch });
  await seed({});
  await seed({ device: 'Android · Chrome 131' });
  const admin = await adminAccount();
  await openSignedIn(page, admin, '#/reports/crashes');
  const row = page.getByRole('list', { name: 'Awarie' }).getByRole('listitem').filter({ hasText: id });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Ekran przestał działać');
  await expect(row).toContainText('/money');
  await expect(row).toContainText('iPhone · Safari 17');
  await expect(row).toContainText('Android · Chrome 131');
  await expect(row.locator('dd').first()).toHaveText('2');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await row.getByRole('button', { name: /^Usuń/ }).click();
  await expect(row).toHaveCount(0);
  await expect.poll(() => reportsWith(id)).toHaveLength(0);

  const context = await browser.newContext();
  await skipWelcome(context);
  const other = await context.newPage();
  await openSignedIn(other, await createUser({ tag: 'crash-other' }), '#/reports/crashes');
  await expect(other.getByRole('button', { name: 'Zgłoś błąd' })).toBeVisible();
  await expect(other.getByRole('link', { name: 'Awarie' })).toHaveCount(0);
  await context.close();
});

test('my data as files: everything as JSON, tables as CSV', async ({ page }) => {
  const account = await createUser({ tag: 'export', profile: { name: 'Ola', parentEmailCode: '123456' } });
  const user = db.doc(`users/${account.uid}`);
  await user.collection('moneyTransactions').add({ type: 'expense', amount: 12.5, category: 'gry', note: 'Kino; popcorn', date: '2026-12-02', source: 'manual', pointsCost: 5, createdAt: Timestamp.now() });
  await user.collection('notes').add({ title: '=Tytuł', content: 'a\nb', icon: '', color: '', createdAt: '2026-12-01T10:00:00.000Z', archived: false });
  await user.collection('fcmTokens').doc('sekretny-token').set({ createdAt: Timestamp.now() });
  await openSignedIn(page, account, '#/settings/data');
  const save = async (name) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: `Pobierz: ${name}` }).click()]);
    await expect(page.getByText('Plik gotowy').last()).toBeVisible();
    return { name: download.suggestedFilename(), text: fs.readFileSync(await download.path(), 'utf8') };
  };
  const all = await save('Wszystko');
  expect(all.name).toMatch(/^lifexp-all-\d{4}-\d\d-\d\d\.json$/);
  const data = JSON.parse(all.text);
  expect(data.profile.name).toBe('Ola');
  expect(data.moneyTransactions).toHaveLength(1);
  expect(data.moneyTransactions[0].createdAt).toMatch(/^\d{4}-.*Z$/);
  expect(all.text).not.toContain('123456');
  expect(all.text).not.toContain('sekretny-token');
  expect((await save('Transakcje')).text).toBe('\uFEFFData;Kwota (zł);Kategoria;Notatka;Punkty zabrane\r\n2026-12-02;-12,5;gry;"Kino; popcorn";5\r\n');
  expect((await save('Notatki')).text).toContain(`;'=Tytuł;"a\nb"\r\n`);
  expect((await save('Aktywności')).name).toMatch(/activities.*\.csv$/);
});
