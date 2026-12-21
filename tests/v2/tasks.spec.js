// Plan's list of tasks (docs/v2/PLAN.md 9, stage 3a and pl-1; GOLDEN G9) on the
// Firebase emulators. Parity (PLAN.md 8.3): v1 and v2 write the same task. A task done
// in time earns its size's points like an activity; v1's PC build stays untouched.
const { createUser, db, serveCdnFromNpm, signInToApp } = require('../support/emulator');
const { test, expect, appUrl, openSignedIn } = require('../support/v2');

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

/** v1 dateISOLocal(): tasks use the device's calendar (G13). */
function localDay(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const tasksOf = (uid) => db.collection(`users/${uid}/todos`);
const userDoc = (uid) => db.doc(`users/${uid}`);

const ORDER = ['case', 'motherboard', 'gpu', 'cpu', 'psu', 'ram'];
function build(pieces, current) {
  return {
    componentOrder: ORDER,
    progress: Object.fromEntries(ORDER.map((c, i) => [c, pieces[i] ?? 0])),
    currentComponentIndex: current,
  };
}

function seedTask(uid, patch) {
  return tasksOf(uid).add({
    text: 'Zadanie',
    dueDate: localDay(0),
    size: 'S',
    done: false,
    createdAt: new Date().toISOString(),
    penaltyApplied: false,
    ...patch,
  });
}

async function onlyTask(uid) {
  await expect.poll(async () => (await tasksOf(uid).get()).size).toBe(1);
  return (await tasksOf(uid).get()).docs[0];
}

/** A task as v1 writes it, its time aside. */
async function comparableTask(uid) {
  const { createdAt, ...task } = (await onlyTask(uid)).data();
  expect(Number.isNaN(Date.parse(createdAt))).toBe(false);
  return task;
}

/** What points moved: the profile, today's log, the entries. */
async function pointsState(uid) {
  const days = (await db.collection(`users/${uid}/dailyLog`).get()).docs.map((d) => d.data().pointsEarned);
  const entries = (await db.collection(`users/${uid}/activities`).get()).docs.map((d) => {
    const { typeName, points, desc, duration } = d.data();
    return { typeName, points, desc, duration };
  });
  return { points: (await userDoc(uid).get()).data().points, days, entries };
}

const TEXT = 'Wypracowanie z historii';
const expectedTask = (due) => ({ text: TEXT, dueDate: due, size: 'M', done: false, penaltyApplied: false });

test('a new task in v2 is v1\'s task document; the profile gets no PC build', async ({ page, account }) => {
  const due = localDay(2);
  await openSignedIn(page, account, '#/tasks');
  await expect(page.locator('.topbar__title')).toHaveText('Plan');
  await expect(page.getByText('Nie masz jeszcze zadań.')).toBeVisible();
  await page.getByRole('button', { name: 'Nowe zadanie' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nowe zadanie' });
  await sheet.getByLabel('Co jest do zrobienia?').fill(TEXT);
  await sheet.getByLabel('Termin').fill(due);
  await sheet.getByRole('radio', { name: 'M · 10 pkt' }).check();
  await expect(sheet.getByText(/^Zrobione do .*: \+10 pkt\.$/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Dodaj zadanie' }).click();

  await expect(page.getByText('Zadanie zapisane.')).toBeVisible();
  expect(await comparableTask(account.uid)).toEqual(expectedTask(due));
  expect((await userDoc(account.uid).get()).data().pcBuild).toBeUndefined();
  const open = page.getByRole('list', { name: 'Później' }).getByRole('listitem');
  await expect(open).toHaveCount(1);
  await expect(open.first()).toContainText(TEXT);
});

test.describe('v1 on a desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('parity: v1 writes the same task', async ({ page, context }) => {
    const account = await createUser({ tag: 'tasks-v1' });
    const due = localDay(2);
    await serveCdnFromNpm(context);
    await signInToApp(page, account);
    await page.click('.sidebar .nav-item[data-page="notes"]');
    await page.click('#notes-tabs .seg-btn[data-tab="todos"]');
    await page.click('button[onclick="openTodoForm()"]');
    await page.fill('#todo-text', TEXT);
    await page.fill('#todo-due', due);
    await page.click('#todo-size-tabs .seg-btn[data-size="M"]');
    await page.click('#todo-form button[onclick="saveTodo()"]');
    await page.click('#confirm-modal-ok');
    expect(await comparableTask(account.uid)).toEqual(expectedTask(due));
  });

  test('v1 lists a task that v2 wrote', async ({ page, context }) => {
    const account = await createUser({ tag: 'tasks-v2-to-v1' });
    await openSignedIn(page, account, '#/tasks/new');
    const sheet = page.getByRole('dialog', { name: 'Nowe zadanie' });
    await sheet.getByLabel('Co jest do zrobienia?').fill(TEXT);
    await sheet.getByLabel('Termin').fill(localDay(1));
    await sheet.getByRole('button', { name: 'Dodaj zadanie' }).click();
    await onlyTask(account.uid);
    await page.getByRole('button', { name: 'Wyloguj' }).click();
    await expect(page.getByRole('heading', { name: 'Zaloguj się' })).toBeVisible();

    await serveCdnFromNpm(context);
    await signInToApp(page, account);
    await page.click('.sidebar .nav-item[data-page="notes"]');
    await page.click('#notes-tabs .seg-btn[data-tab="todos"]');
    await expect(page.locator('#todos-list .todo-item')).toHaveCount(1);
    await expect(page.locator('#todos-list .todo-item')).toContainText(TEXT);
  });
});

test('done in time: the size\'s points, in the history, the day and the total; a PC build from v1 stays as it was', async ({ page }) => {
  const account = await createUser({ tag: 'tasks-done', profile: { pcBuild: build([2], 0) } });
  const task = await seedTask(account.uid, { text: '**Duże** zadanie\nszczegóły', size: 'L' });
  await openSignedIn(page, account, '#/tasks');
  await expect(page.getByRole('list', { name: 'Na dziś' }).getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: /^Oznacz jako zrobione/ }).click();
  await expect(page.getByText('Zrobione: +20 pkt.')).toBeVisible();
  expect((await task.get()).data().done).toBe(true);
  const state = await pointsState(account.uid);
  expect(state.points).toMatchObject({ total: 20, earnedAllTime: 20 });
  expect(state.days).toEqual([20]);
  expect(state.entries).toHaveLength(1);
  expect(state.entries[0]).toMatchObject({ typeName: 'Zadanie', points: 20, duration: 0 });
  expect(state.entries[0].desc).toContain('Duże zadanie');
  expect((await userDoc(account.uid).get()).data().pcBuild).toEqual(build([2], 0));
  await expect(page.getByRole('list', { name: 'Zrobione' }).getByRole('listitem')).toHaveCount(1);
  // The entry shows among the activities.
  await page.goto(appUrl('#/stats/history'));
  await expect(page.getByText('Zadanie', { exact: true }).first()).toBeVisible();
});

test('the daily limit holds for tasks: what is left of it, then nothing', async ({ page }) => {
  const account = await createUser({ tag: 'tasks-limit', profile: { dailyLimit: 25 } });
  await seedTask(account.uid, { text: 'Pierwsze', size: 'L' });
  await seedTask(account.uid, { text: 'Drugie', size: 'L' });
  await seedTask(account.uid, { text: 'Trzecie', size: 'S' });
  await openSignedIn(page, account, '#/tasks');
  await page.getByRole('button', { name: 'Oznacz jako zrobione: Pierwsze' }).click();
  await expect(page.getByText('Zrobione: +20 pkt.')).toBeVisible();
  await page.getByRole('button', { name: 'Oznacz jako zrobione: Drugie' }).click();
  await expect(page.getByText('Zrobione: +5 pkt.')).toBeVisible();
  await page.getByRole('button', { name: 'Oznacz jako zrobione: Trzecie' }).click();
  await expect(page.getByText('Zrobione. Dzienny limit 25 pkt jest już pełny, więc bez punktów.')).toBeVisible();
  const state = await pointsState(account.uid);
  expect(state.points.total).toBe(25);
  expect(state.entries).toHaveLength(2);
});

test('done late: no points, and an overdue task costs nothing', async ({ page }) => {
  const account = await createUser({ tag: 'tasks-late', profile: { pcBuild: build([3, 3, 1], 2) } });
  const overdue = await seedTask(account.uid, { text: 'Zaległe', dueDate: localDay(-3) });

  await openSignedIn(page, account, '#/tasks');
  await expect(page.getByRole('list', { name: 'Po terminie' }).getByRole('listitem')).toHaveCount(1);
  await page.waitForTimeout(500);
  expect((await overdue.get()).data().penaltyApplied).toBe(false);

  await page.getByRole('button', { name: 'Oznacz jako zrobione: Zaległe' }).click();
  await expect(page.getByText('Zrobione po terminie, więc bez punktów.')).toBeVisible();
  expect((await overdue.get()).data().done).toBe(true);
  expect((await userDoc(account.uid).get()).data().pcBuild).toEqual(build([3, 3, 1], 2));
  expect(await pointsState(account.uid)).toMatchObject({ days: [], entries: [] });
});

test('edit keeps the rules; delete with undo brings the same task back', async ({ page, account }) => {
  const task = await seedTask(account.uid, { text: 'Stary opis', dueDate: localDay(3), size: 'S' });
  const original = (await task.get()).data();

  await openSignedIn(page, account, '#/tasks');
  await page.locator('.tasks-row__body--action', { hasText: 'Stary opis' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edytuj zadanie' });
  await sheet.getByLabel('Termin').fill(localDay(-1));
  await sheet.getByRole('button', { name: 'Zapisz' }).click();
  await expect(sheet.getByText('Termin nie może być w przeszłości.')).toBeVisible();
  await sheet.getByLabel('Termin').fill(localDay(4));
  await sheet.getByLabel('Co jest do zrobienia?').fill('Nowy opis');
  await sheet.getByRole('button', { name: 'Zapisz' }).click();
  await expect(sheet).toBeHidden();
  await expect
    .poll(async () => (await task.get()).data())
    .toEqual({ ...original, text: 'Nowy opis', dueDate: localDay(4) });

  await page.locator('.tasks-row__body--action', { hasText: 'Nowy opis' }).click();
  await page.getByRole('dialog', { name: 'Edytuj zadanie' }).getByRole('button', { name: 'Usuń zadanie' }).click();
  await expect(page.getByText('Zadanie usunięte.')).toBeVisible();
  await expect.poll(async () => (await task.get()).exists).toBe(false);
  await page.getByRole('button', { name: 'Cofnij' }).click();
  await expect
    .poll(async () => (await task.get()).data())
    .toEqual({ ...original, text: 'Nowy opis', dueDate: localDay(4) });
});

test('30 tasks, done ones included, block a new one', async ({ page, account }) => {
  const batch = db.batch();
  for (let i = 0; i < 30; i++) {
    batch.set(tasksOf(account.uid).doc(), {
      text: `Zadanie ${i}`,
      dueDate: localDay(1),
      size: 'S',
      done: i < 20,
      createdAt: new Date(Date.UTC(2026, 8, 1, 0, i)).toISOString(),
      penaltyApplied: false,
    });
  }
  await batch.commit();
  await openSignedIn(page, account, '#/tasks');
  await expect(page.getByText('30 z 30 zadań')).toBeVisible();
  await page.getByRole('button', { name: 'Nowe zadanie' }).click();
  await expect(page.getByText('Limit osiągnięty: 30 zadań. Usuń zrobione, żeby dodać nowe.')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Nowe zadanie' })).toHaveCount(0);
});

test('"+" → Zadanie opens the form over the task list', async ({ page, account }) => {
  await openSignedIn(page, account, '#/today');
  await page.locator('.tabbar').getByRole('button', { name: 'Dodaj' }).click();
  await page.getByRole('dialog', { name: 'Dodaj' }).getByRole('button', { name: 'Zadanie' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nowe zadanie' });
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/#\/tasks$/);
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/#\/tasks$/);
  await page.goBack();
  await expect(page).toHaveURL(/#\/today$/);
});

test.describe('a screen left open over midnight', () => {
  test.use({ timezoneId: 'Europe/Warsaw' });

  test('a task due yesterday, ticked after midnight, is late: no points', async ({ page }) => {
    const account = await createUser({ tag: 'tasks-midnight' });
    const task = await seedTask(account.uid, { text: 'Na wczoraj', size: 'L', dueDate: '2026-11-21' });
    // 23:58 on 21.11 in Warsaw (UTC+1); the list renders once and is left as it is.
    await page.clock.install({ time: new Date('2026-11-21T22:58:00Z') });
    await openSignedIn(page, account, '#/tasks');
    const tick = page.getByRole('button', { name: 'Oznacz jako zrobione: Na wczoraj' });
    await expect(tick).toBeVisible();

    await page.clock.fastForward('05:00');
    await tick.click();
    await expect(page.getByText('Zrobione po terminie, więc bez punktów.')).toBeVisible();
    expect((await task.get()).data().done).toBe(true);
    expect((await pointsState(account.uid)).entries).toEqual([]);
  });
});
