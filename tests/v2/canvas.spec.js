// Mind maps and whiteboards (docs/v2/PLAN.md 9.1, nb-1): a note is text, a mind map or a
// whiteboard, one at a time. The drawing is a canvas, so what is on it is checked in the
// hidden list of items and in the database.
const { readFileSync } = require('fs');
const { db } = require('../support/emulator');
const { test, expect, openSignedIn } = require('../support/v2');

test.use({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });

const col = (uid, name) => db.collection(`users/${uid}/${name}`);
/** What is saved on the canvas of the account's note, parsed. */
async function saved(uid, id) {
  const snap = await col(uid, 'noteCanvas').doc(id).get();
  return Object.values(snap.data()?.items ?? {}).map((s) => JSON.parse(s));
}
const idOf = (page) => /#\/notes\/([^/]+)\/open$/.exec(page.url())[1];
const plane = (page) => page.locator('.canvas-stage__plane');
const tool = (page, name) => page.getByRole('toolbar', { name: 'Narzędzia' }).getByRole('button', { name, exact: true }).click();

async function drag(page, from, to) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + 20, { steps: 4 });
  await page.mouse.move(...to, { steps: 4 });
  await page.mouse.up();
}

/** A new whiteboard or mind map straight from the "new note" form. */
async function open(page, account, kind, title = 'Plan') {
  await openSignedIn(page, account, '#/notes/new');
  await page.getByLabel('Tytuł').fill(title);
  await page.getByRole('radio', { name: kind }).click();
  await expect(page).toHaveURL(/#\/notes\/[^/]+\/open$/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  // Loaded: until then it takes no input.
  await expect(page.locator('.canvas-wait')).toHaveCount(0);
  return idOf(page);
}
async function openBoard(page, account, title) {
  const id = await open(page, account, 'Tablica', title);
  await page.getByRole('button', { name: 'Pusta tablica' }).click();
  await expect(page.getByRole('button', { name: 'Pusta tablica' })).toBeHidden();
  return id;
}

test('switching a note with text asks first, then the text is gone', async ({ page, account }) => {
  const ref = await col(account.uid, 'notes').add({ title: 'Pomysł', content: 'ważny tekst', icon: '', color: '', createdAt: new Date().toISOString(), archived: false });
  await openSignedIn(page, account, `#/notes/${ref.id}`);
  await page.getByRole('radio', { name: 'Mapa myśli' }).click();
  const ask = page.getByRole('alertdialog', { name: 'Zmienić na mapę myśli?' });
  await expect(ask).toContainText('Cały wpisany tekst zostanie usunięty');
  await ask.getByRole('button', { name: 'Anuluj' }).click();
  await expect(page.getByRole('radio', { name: 'Notatka', exact: true })).toBeChecked();
  expect((await ref.get()).data().content).toBe('ważny tekst');

  await page.getByRole('radio', { name: 'Mapa myśli' }).click();
  await ask.getByRole('button', { name: 'Usuń i zmień' }).click();
  await expect(page).toHaveURL(new RegExp(`#/notes/${ref.id}/open$`));
  await expect.poll(async () => (await ref.get()).data()).toMatchObject({ kind: 'mindmap', content: '', title: 'Pomysł' });
  await expect.poll(() => saved(account.uid, ref.id)).toMatchObject([{ text: 'Pomysł' }]);

  // The list says what it is, and opens it full screen.
  await page.getByRole('link', { name: /Notatki/ }).click();
  const row = page.getByRole('list', { name: 'Aktywne' }).getByRole('listitem');
  await expect(row).toContainText('Mapa myśli');
  await row.getByRole('link').click();
  await expect(page).toHaveURL(/\/open$/);

  // Back to a text note: only the root is on the map, so there is nothing to lose.
  await page.getByRole('button', { name: 'Szczegóły' }).click();
  await page.getByRole('radio', { name: 'Notatka', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#/notes/${ref.id}$`));
  await expect.poll(async () => (await ref.get()).data().kind).toBe('text');
  await expect.poll(async () => (await col(account.uid, 'noteCanvas').doc(ref.id).get()).exists).toBe(false);
});

test('unsaved text in a new note is asked about too', async ({ page, account }) => {
  await openSignedIn(page, account, '#/notes/new');
  await page.getByLabel('Treść').fill('piszę');
  await page.getByRole('radio', { name: 'Tablica' }).click();
  await page.getByRole('alertdialog', { name: 'Zmienić na tablicę?' }).getByRole('button', { name: 'Usuń i zmień' }).click();
  await expect(page).toHaveURL(/\/open$/);
  await expect(page.getByRole('heading', { name: 'Tablica' })).toBeVisible();
  await expect.poll(async () => (await col(account.uid, 'notes').get()).docs.map((d) => d.data())).toMatchObject([{ kind: 'board', content: '', title: 'Tablica' }]);
  await page.goBack();
  await expect(page).not.toHaveURL(/notes\/new/);
});

test('whiteboard: pen, sticky note, shape, arrow, undo, eraser; all of it is there after a reload', async ({ page, account }) => {
  const id = await openBoard(page, account);
  const types = async () => (await saved(account.uid, id)).map((i) => i.type).sort();

  await tool(page, 'Pióro');
  await drag(page, [300, 200], [420, 260]);
  await expect.poll(types).toEqual(['stroke']);

  await tool(page, 'Karteczka');
  await page.mouse.click(500, 500);
  await page.keyboard.type('Kupić farbę');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Karteczka: Kupić farbę' })).toBeAttached();

  await tool(page, 'Kształt');
  await drag(page, [800, 420], [980, 560]);
  await page.keyboard.type('Pokój');
  await page.keyboard.press('Escape');
  await tool(page, 'Strzałka');
  await drag(page, [500, 500], [890, 490]);
  await expect.poll(types).toEqual(['arrow', 'shape', 'sticky', 'stroke']);
  const arrow = (await saved(account.uid, id)).find((i) => i.type === 'arrow');
  expect(arrow.from.on).toBeTruthy();
  expect(arrow.to.on).toBeTruthy();

  // Undo and redo, by the buttons and by the keys.
  await page.getByRole('button', { name: 'Cofnij' }).click();
  await expect.poll(types).toEqual(['shape', 'sticky', 'stroke']);
  await page.keyboard.press('Control+y');
  await expect.poll(types).toEqual(['arrow', 'shape', 'sticky', 'stroke']);

  await tool(page, 'Gumka');
  await drag(page, [360, 180], [360, 300]);
  await expect.poll(types).toEqual(['arrow', 'shape', 'sticky']);

  // Two clicks open the text again; moving saves the new place.
  await tool(page, 'Wybierz');
  await page.mouse.dblclick(500, 500);
  await page.keyboard.press('End');
  await page.keyboard.type(' i pędzel');
  await page.mouse.click(300, 700);
  await expect(page.getByRole('button', { name: 'Karteczka: Kupić farbę i pędzel' })).toBeAttached();
  const before = (await saved(account.uid, id)).find((i) => i.type === 'sticky');
  await drag(page, [500, 500], [560, 440]);
  await expect.poll(async () => (await saved(account.uid, id)).find((i) => i.type === 'sticky').x).toBeCloseTo(before.x + 60, 0);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Karteczka: Kupić farbę i pędzel' })).toBeAttached();
  await expect(page.getByRole('button', { name: 'Kształt: Pokój' })).toBeAttached();
});

test('whiteboard: an image, the saved picture and a template', async ({ page, account }) => {
  const id = await open(page, account, 'Tablica', 'Remont');
  await page.getByRole('button', { name: 'Za i przeciw' }).click();
  await expect.poll(async () => (await saved(account.uid, id)).filter((i) => i.type === 'text').map((i) => i.text).sort()).toEqual(['Przeciw', 'Za']);

  const png = await page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 2400, height: 1200 });
    c.getContext('2d').fillRect(0, 0, 900, 900);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.locator('input[type=file]').setInputFiles({ name: 'plan.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect.poll(async () => (await col(account.uid, 'noteImages').get()).size).toBe(1);
  const image = (await col(account.uid, 'noteImages').get()).docs[0].data();
  expect(image.note).toBe(id);
  expect(image.data.length).toBeLessThan(850_000);
  await expect.poll(async () => (await saved(account.uid, id)).some((i) => i.type === 'image')).toBe(true);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Zapisz obraz' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.png$/);
  expect(readFileSync(await file.path()).subarray(1, 4).toString()).toBe('PNG');

  // Deleting the note takes the canvas and its images with it.
  await page.getByRole('button', { name: 'Szczegóły' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Usuń' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Usuń' }).click();
  await expect(page).toHaveURL(/#\/notes$/);
  await expect.poll(async () => (await Promise.all(['notes', 'noteCanvas', 'noteImages'].map((c) => col(account.uid, c).get()))).map((s) => s.size)).toEqual([0, 0, 0]);
});

test('mind map: Tab and Enter build it, dragging moves a branch, an idea becomes a task', async ({ page, account }) => {
  const id = await open(page, account, 'Mapa myśli', 'Wakacje');
  const tree = async () => {
    const items = (await col(account.uid, 'noteCanvas').doc(id).get()).data()?.items ?? {};
    const all = Object.entries(items).map(([key, s]) => [key, JSON.parse(s)]);
    const name = new Map(all.map(([key, i]) => [key, i.text]));
    return Object.fromEntries(all.filter(([, i]) => i.parent).map(([, i]) => [i.text, name.get(i.parent)]));
  };
  await expect(page.getByRole('button', { name: 'Wakacje' })).toBeAttached();
  await page.keyboard.press('Tab');
  await page.keyboard.type('Góry');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Buty');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Mapa');
  // An idea left empty never existed.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect.poll(tree).toEqual({ Góry: 'Wakacje', Buty: 'Góry', Mapa: 'Góry' });

  await page.getByRole('button', { name: 'Cofnij' }).click();
  await expect.poll(tree).toEqual({ Góry: 'Wakacje', Buty: 'Góry' });
  await page.keyboard.press('Control+y');

  // The task goes to Plan, and the idea remembers it.
  await expect.poll(tree).toEqual({ Góry: 'Wakacje', Buty: 'Góry', Mapa: 'Góry' });
  await page.keyboard.press('ArrowRight');
  await page.getByRole('toolbar').getByRole('button', { name: 'Do zadań' }).click();
  await expect(page.getByText('Zadanie dodane na dziś.')).toBeVisible();
  await expect.poll(async () => (await col(account.uid, 'todos').get()).docs.map((d) => d.data().text)).toEqual(['Góry']);

  // Where the ideas are: the pointer turns into a hand over each, and a press says which one it is.
  const find = async () => {
    // The map has come to rest.
    await page.waitForTimeout(400);
    const spots = await plane(page).evaluate((el) => {
      const step = 8;
      const box = el.getBoundingClientRect();
      const over = new Map();
      for (let y = 130; y < 700; y += step)
        for (let x = 170; x < 1200; x += step) {
          el.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y + box.top, pointerType: 'mouse' }));
          if (el.dataset.cursor === 'pointer') over.set(`${x},${y}`, [x, y + box.top]);
        }
      const groups = [];
      for (const key of [...over.keys()]) {
        const queue = over.has(key) ? [key] : [];
        const group = [];
        while (queue.length > 0) {
          const next = queue.pop();
          if (!over.has(next)) continue;
          group.push(over.get(next));
          over.delete(next);
          const [x, y] = next.split(',').map(Number);
          queue.push(`${x + step},${y}`, `${x - step},${y}`, `${x},${y + step}`, `${x},${y - step}`);
        }
        if (group.length > 0) groups.push([0, 1].map((i) => group.reduce((sum, p) => sum + p[i], 0) / group.length));
      }
      return groups;
    });
    const at = {};
    for (const spot of spots) {
      await page.mouse.click(...spot);
      at[await page.locator('.visually-hidden button[aria-pressed=true]').textContent()] = spot;
    }
    return at;
  };
  let at = await find();
  await page.mouse.click(...at.Wakacje);
  await tool(page, 'Podpunkt');
  await page.keyboard.type('Morze');
  await page.keyboard.press('Escape');
  await expect.poll(tree).toMatchObject({ Morze: 'Wakacje' });
  at = await find();
  await drag(page, at.Buty, at.Morze);
  await expect.poll(tree).toMatchObject({ Buty: 'Morze', Mapa: 'Góry' });

  // Put somewhere by hand it stays there, until the map is tidied up.
  const placed = async () => (await saved(account.uid, id)).filter((i) => i.at).map((i) => i.text);
  at = await find();
  await drag(page, at.Góry, [at.Góry[0], 180]);
  await expect.poll(placed).toEqual(['Góry']);
  await tool(page, 'Uporządkuj');
  await expect.poll(placed).toEqual([]);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Mapa', exact: true })).toBeAttached();
});

test('mind map: a long line of ideas is typed in sight, and the plane stays under the pointer', async ({ page, account }) => {
  await open(page, account, 'Mapa myśli', 'Wakacje');
  const inSight = () =>
    page.evaluate(() => {
      const stage = document.querySelector('.canvas-stage');
      const s = stage.getBoundingClientRect();
      const p = document.querySelector('.canvas-stage__plane').getBoundingClientRect();
      const text = document.querySelector('.canvas-text').getBoundingClientRect();
      return {
        scrolled: [stage.scrollLeft, stage.scrollTop, scrollX, scrollY],
        plane: [p.left - s.left, p.top - s.top],
        text: text.left >= s.left && text.right <= s.right && text.top >= s.top && text.bottom <= s.bottom,
      };
    });
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    await page.keyboard.type(`Kolejny dłuższy pomysł numer ${i}, a do tego jeszcze kilka słów`);
    await expect.poll(inSight).toEqual({ scrolled: [0, 0, 0, 0], plane: [0, 0], text: true });
  }
});

test('an idea is marked as a task only as long as the task is there', async ({ page, account }) => {
  const id = await open(page, account, 'Mapa myśli', 'Wakacje');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Góry');
  await page.keyboard.press('Escape');
  const toTask = page.getByRole('toolbar').getByRole('button', { name: 'Do zadań' });
  const inTasks = page.getByRole('toolbar').getByRole('button', { name: 'W zadaniach' });
  await toTask.click();
  await expect(inTasks).toBeDisabled();
  const todos = async () => (await col(account.uid, 'todos').get()).docs;
  await expect.poll(async () => (await todos()).length).toBe(1);
  await (await todos())[0].ref.delete();
  await expect(toTask).toBeEnabled();
  // It can become a task again, and is still one after a reload.
  await toTask.click();
  await expect(inTasks).toBeDisabled();
  await expect.poll(async () => (await todos()).length).toBe(1);
  await expect.poll(async () => (await saved(account.uid, id)).find((i) => i.text === 'Góry').task).toBe((await todos())[0].id);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Góry' })).toBeAttached();
  await page.keyboard.press('ArrowRight');
  await expect(inTasks).toBeDisabled();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a finger draws, two fingers move and zoom, nothing sticks out', async ({ page, account }) => {
    const id = await openBoard(page, account);
    await tool(page, 'Pióro');
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], i) => ({ x, y, id: i })) });
    await touch('touchStart', [100, 300]);
    for (let i = 1; i <= 6; i++) await touch('touchMove', [100 + i * 20, 300 + i * 10]);
    await touch('touchEnd');
    await expect.poll(async () => (await saved(account.uid, id)).length).toBe(1);

    const scale = page.getByTestId('canvas-scale');
    await expect(scale).toHaveText('100%');
    await touch('touchStart', [150, 400]);
    await touch('touchStart', [150, 400], [250, 400]);
    for (let i = 1; i <= 5; i++) await touch('touchMove', [150 - i * 10, 400], [250 + i * 10, 400]);
    await touch('touchEnd');
    await expect(scale).toHaveText('200%');
    expect(await saved(account.uid, id)).toHaveLength(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await expect(plane(page)).toBeVisible();
  });
});
