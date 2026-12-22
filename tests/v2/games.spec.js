// Games (docs/v2/PLAN.md 9.1, stage g-1) on the Firebase emulators: the list at
// #/games, a game full screen at #/games/:id and its play time written the way v1
// logs gaming (gamingSessions + dailyLog.gamingMinutes, no points). The game is the
// emulator-only test game, whose page the test serves; the clock is Playwright's,
// so minutes pass in an instant. Parity (PLAN.md 8.3): v1 writes the same shape and
// shows the session v2 wrote.
const { test, expect, openSignedIn } = require('../support/v2');
const { createUser, db, serveCdnFromNpm, signInToApp } = require('../support/emulator');

const PHONE = { width: 360, height: 780 };
const GAME = 'Gra testowa';
const PENDING_KEY = 'lifexp-v2-gaming-pending';

/** The test game's page: proves it can keep a record in localStorage (same origin). */
const GAME_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Test</title></head><body>
<p id="state">loading</p>
<script>
  localStorage.setItem('test-game-record', String(Number(localStorage.getItem('test-game-record') || 0) + 1));
  document.getElementById('state').textContent = 'record ' + localStorage.getItem('test-game-record');
</script></body></html>`;

async function serveTestGame(page) {
  await page.route(/\/games\/test\/index\.html(?:\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: GAME_PAGE }),
  );
}

async function gamingState(uid) {
  const user = db.collection('users').doc(uid);
  const [sessions, days, profile] = await Promise.all([
    user.collection('gamingSessions').get(),
    user.collection('dailyLog').get(),
    user.get(),
  ]);
  return {
    sessions: sessions.docs.map((d) => d.data()),
    days: Object.fromEntries(days.docs.map((d) => [d.id, d.data()])),
    points: profile.data().points,
  };
}

/** The page's own UTC day (its clock is Playwright's). */
const pageDay = (page) => page.evaluate(() => new Date().toISOString().slice(0, 10));

async function setVisibility(page, state) {
  await page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { value: s, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

/**
 * The host is on screen *and* its effects ran: the play clock starts in an effect, which
 * Preact runs after paint, so a region that is merely visible may not be counting yet, and
 * a fastForward then would be lost (the session comes out under 30 s and writes nothing).
 * The host focuses the frame in an effect declared after the clock's, in the same flush.
 */
async function hostMounted(host) {
  await expect(host).toBeVisible();
  await expect(host.locator('iframe')).toBeFocused();
}

/**
 * The way out of a game (wt-exit): nothing shows over the game until two taps on the strip along
 * the top edge — the first lights the rays, the second shows "Zakończ".
 */
async function revealExit(page) {
  const strip = page.locator('.game-host__strip');
  const { width } = await strip.boundingBox();
  await strip.click({ position: { x: width / 2, y: 10 } });
  await strip.click({ position: { x: width / 2, y: 10 } });
  const controls = page.locator('.game-host__controls');
  await expect(controls).not.toHaveClass(/game-host__controls--hidden/);
  // Measure the pill where it settles, not in the middle of its slide in.
  await controls.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
}

/** Leaves the game the way a player does: two taps at the top, then "Zakończ". */
async function exitGame(page) {
  await revealExit(page);
  await page.getByRole('button', { name: 'Zakończ' }).click();
}

async function openGame(page, account) {
  await serveTestGame(page);
  await page.clock.install();
  await openSignedIn(page, account, '#/games/test');
  const host = page.getByRole('region', { name: GAME });
  await hostMounted(host);
  await expect(host.frameLocator('iframe').locator('#state')).toHaveText('record 1');
  return host;
}

// The way out (wt-exit): hidden while playing; two taps on the strip along the top edge.
for (const [profile, use] of [
  ['Pixel 7 upright', { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true }],
  ['Pixel 7 sideways', { viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true }],
  ['desktop', { viewport: { width: 1280, height: 800 } }],
]) {
  test.describe(`the way out, ${profile}`, () => {
    test.use(use);

    test('hidden at start; one tap lights the rays only; a second shows Zakończ, which hides again and leads back', async ({ page, account }) => {
      const host = await openGame(page, account);
      await host.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      const controls = host.locator('.game-host__controls');
      const exit = host.getByRole('button', { name: 'Zakończ' });
      const rays = host.locator('.game-host__rays');
      await expect(controls).toHaveClass(/game-host__controls--hidden/);
      await expect(controls).toHaveCSS('opacity', '0');
      // still there for keyboards and screen readers, by its full name
      await expect(host.getByRole('button', { name: 'Zakończ grę' })).toHaveCount(1);

      // One (stray) tap: rays from where it landed, no way out yet.
      const strip = host.locator('.game-host__strip');
      const stripBox = await strip.boundingBox();
      expect(stripBox.height).toBeLessThanOrEqual(32);
      expect(stripBox.width).toBeCloseTo(use.viewport.width, 0);
      await strip.click({ position: { x: 200, y: 12 } });
      await expect(rays).toHaveClass(/game-host__rays--on/);
      await expect(controls).toHaveClass(/game-host__controls--hidden/);
      // The rays fade and the next tap starts over.
      await page.clock.fastForward(1600);
      await expect(rays).not.toHaveClass(/game-host__rays--on/);
      await strip.click({ position: { x: 200, y: 12 } });
      await expect(controls).toHaveClass(/game-host__controls--hidden/);

      // A second tap while they shine: Zakończ, for a few seconds.
      await strip.click({ position: { x: 210, y: 12 } });
      await expect(controls).not.toHaveClass(/game-host__controls--hidden/);
      await expect(controls).toHaveCSS('opacity', '1');
      await page.clock.fastForward(4100);
      await expect(controls).toHaveClass(/game-host__controls--hidden/);

      // Esc shows it too, also when the keys go to the game.
      await host.locator('iframe').focus();
      await page.keyboard.press('Escape');
      await expect(controls).not.toHaveClass(/game-host__controls--hidden/);
      await exit.click();
      await expect(page).toHaveURL(/#\/games$/);
    });
  });
}

test.describe('the way out with reduced motion', () => {
  test.use({ viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true });

  test('the rays show and go without movement; Zakończ still comes', async ({ page, account }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const host = await openGame(page, account);
    const rays = host.locator('.game-host__rays');
    await host.locator('.game-host__strip').click({ position: { x: 300, y: 10 } });
    await expect(rays).toHaveClass(/game-host__rays--on/);
    // no movement: shown at once, no transition left to run
    expect(await rays.evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(/^0s(, 0s)*$/);
    await expect(rays).toHaveCSS('opacity', '1');
    await host.locator('.game-host__strip').click({ position: { x: 300, y: 10 } });
    await expect(host.locator('.game-host__controls')).toHaveCSS('opacity', '1');
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: PHONE });

  test('the list: seven games (Rush one of them, with its modes inside; Strażnicy Doliny from td-1, Świetlik from gl-1), each with a line, its time today and "Graj"', async ({ page, account }) => {
    await openSignedIn(page, account, '#/today');
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByLabel('Nawigacja').getByRole('link', { name: 'Gry' }).click();
    await expect(page).toHaveURL(/#\/games$/);

    const cards = page.getByRole('list', { name: 'Gry' }).getByRole('listitem');
    await expect(cards).toHaveCount(7);
    await expect(cards.getByRole('heading')).toHaveText(['Flappy Bird', 'Wartime', 'Gridlock', 'Szybkie liczenie', 'Rush', 'Strażnicy Doliny', 'Świetlik']);
    for (const card of await cards.all()) await expect(card.getByText('Dziś jeszcze nie grano')).toBeVisible();
    // All are in (g-2, g-3, g-4, w-1, s-1, f-1, td-1, gl-1): nothing is "Wkrótce" any more.
    for (const name of ['Flappy Bird', 'Wartime', 'Gridlock', 'Szybkie liczenie', 'Rush', 'Strażnicy Doliny', 'Świetlik']) {
      await expect(page.getByRole('link', { name: `Graj: ${name}` })).toBeVisible();
    }
    await expect(page.getByText('Wkrótce')).toHaveCount(0);
    // The test game exists only by address, never in the list.
    await expect(page.getByText(GAME)).toHaveCount(0);
    // Nothing sticks out at 360 px.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);

    // An address that is no game says so and leads back.
    await page.goto(page.url().replace('#/games', '#/games/no-such-game'));
    await expect(page.getByText('Nie ma takiej gry.')).toBeVisible();
    await page.getByRole('link', { name: 'Wszystkie gry' }).click();
    await expect(page).toHaveURL(/#\/games$/);
  });

  test('the game has the whole screen; Zakończ is hidden until two taps at the top, then small in the corner and leads back; Pełny ekran goes full screen where the browser can', async ({ page, account }) => {
    const host = await openGame(page, account);
    await host.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    // No bar or rail: the frame is the whole host.
    expect(await host.locator('iframe').boundingBox()).toMatchObject({ x: 0, y: 0, width: PHONE.width, height: PHONE.height });
    await revealExit(page);
    const exit = host.getByRole('button', { name: 'Zakończ' });
    const box = await exit.boundingBox();
    expect(PHONE.width - (box.x + box.width)).toBeLessThan(12); // top-right by default (GameDef.exitCorner)
    expect(box.y).toBeLessThan(12);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeLessThan(140);
    const full = host.getByRole('button', { name: 'Pełny ekran' });
    if (await page.evaluate(() => document.fullscreenEnabled)) {
      await full.click();
      await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
      await expect(full).toHaveCount(0); // in full screen there is nothing more to offer
    } else {
      await expect(full).toHaveCount(0); // unsupported (iPhone): not offered
    }
    await revealExit(page);
    await exit.click();
    await expect(page).toHaveURL(/#\/games$/);
    await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  });

  test('play time counts only while visible and is written as v1 logs gaming, with no points', async ({ page, account }) => {
    const before = await gamingState(account.uid);
    const host = await openGame(page, account);
    // Full screen, with Zakończ in reach (measured once it has come in).
    await host.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const box = await host.boundingBox();
    expect(box).toMatchObject({ x: 0, y: 0, width: PHONE.width, height: PHONE.height });

    await page.clock.fastForward('02:10');
    await setVisibility(page, 'hidden');
    // Hidden: kept on the device in case the tab is killed, not counted while away.
    const held = JSON.parse(await page.evaluate((k) => localStorage.getItem(k), PENDING_KEY));
    expect(held).toHaveLength(1);
    const [pending] = held;
    expect(pending).toMatchObject({ uid: account.uid, game: GAME });
    expect(pending.ms).toBeGreaterThanOrEqual(130_000);
    await page.clock.fastForward('05:00');
    await setVisibility(page, 'visible');
    expect(await page.evaluate((k) => localStorage.getItem(k), PENDING_KEY)).toBeNull();
    await page.clock.fastForward('00:40');

    await exitGame(page);
    await expect(page).toHaveURL(/#\/games$/);
    await expect(page.getByText('Zapisano 3 min grania.')).toBeVisible();

    const day = await pageDay(page);
    await expect.poll(async () => (await gamingState(account.uid)).sessions.length).toBe(1);
    const after = await gamingState(account.uid);
    const [session] = after.sessions;
    // 2:50 of play (the 5 hidden minutes do not count) → 3 whole minutes, v1's fields and types.
    expect(Object.keys(session).sort()).toEqual(['date', 'duration', 'game', 'timestamp']);
    expect(session).toMatchObject({ game: GAME, duration: 3, date: day });
    expect(typeof session.timestamp.toDate).toBe('function');
    expect(after.days[day]).toEqual({ pointsEarned: 0, gamingMinutes: 3 });
    expect(after.points).toEqual(before.points);
  });

  test('a session under 30 seconds writes nothing', async ({ page, account }) => {
    const host = await openGame(page, account);
    await page.clock.fastForward('00:20');
    await exitGame(page);
    await expect(page).toHaveURL(/#\/games$/);
    await expect(page.getByText('Dziś jeszcze nie grano').first()).toBeVisible();
    expect(await gamingState(account.uid)).toMatchObject({ sessions: [], days: {} });
  });

  test('leaving by Back writes the session onto a day that has points, keeping them', async ({ page }) => {
    const account = await createUser({ tag: 'games-day' });
    const day = new Date().toISOString().slice(0, 10);
    await db.doc(`users/${account.uid}/dailyLog/${day}`).set({ pointsEarned: 40, gamingMinutes: 10 });
    await page.goto('about:blank');
    await openSignedIn(page, account, '#/games');
    await page.getByRole('heading', { name: 'Wartime' }).waitFor();
    await serveTestGame(page);
    await page.clock.install();
    await page.evaluate(() => (location.hash = '#/games/test'));
    await hostMounted(page.getByRole('region', { name: GAME }));
    await page.clock.fastForward('01:00');
    await page.goBack();
    await expect(page).toHaveURL(/#\/games$/);
    const pageToday = await pageDay(page);
    await expect.poll(async () => (await gamingState(account.uid)).days[pageToday]).toEqual(
      pageToday === day ? { pointsEarned: 40, gamingMinutes: 11 } : { pointsEarned: 0, gamingMinutes: 1 },
    );
  });

  test('closing the tab: written at pagehide or on the next visit, once', async ({ page, context, account }) => {
    await openGame(page, account);
    await page.clock.fastForward('04:00');
    const day = await pageDay(page);
    await page.close({ runBeforeUnload: true });

    const next = await context.newPage();
    await openSignedIn(next, account, '#/games');
    await expect(next.getByRole('heading', { name: 'Wartime' })).toBeVisible();
    await expect.poll(async () => (await gamingState(account.uid)).sessions).toEqual([
      expect.objectContaining({ game: GAME, duration: 4, date: day }),
    ]);
    await expect.poll(() => next.evaluate((k) => localStorage.getItem(k), PENDING_KEY)).toBeNull();
    expect((await gamingState(account.uid)).days[day]).toEqual({ pointsEarned: 0, gamingMinutes: 4 });

    // Another visit writes nothing more.
    await next.reload();
    await expect(next.getByRole('heading', { name: 'Wartime' })).toBeVisible();
    expect((await gamingState(account.uid)).sessions).toHaveLength(1);
    expect((await gamingState(account.uid)).days[day]).toEqual({ pointsEarned: 0, gamingMinutes: 4 });
  });

  test('a session a killed tab left behind is written once, on the next visit', async ({ page, account }) => {
    await openSignedIn(page, account, '#/today');
    const endedAt = Date.now() - 60_000;
    const day = new Date(endedAt).toISOString().slice(0, 10);
    const killed = { id: 'killedtabsession01', uid: account.uid, game: GAME, ms: 7 * 60_000, endedAt, pageId: 'killed-tab' };
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [PENDING_KEY, JSON.stringify([killed])]);
    await page.reload();
    await page.evaluate(() => (location.hash = '#/games'));
    await expect(page.getByRole('heading', { name: 'Wartime' })).toBeVisible();
    await expect.poll(async () => (await gamingState(account.uid)).sessions).toEqual([
      expect.objectContaining({ game: GAME, duration: 7, date: day }),
    ]);
    await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), PENDING_KEY)).toBeNull();
    const doc = await db.doc(`users/${account.uid}/gamingSessions/${killed.id}`).get();
    expect(doc.exists).toBe(true);

    // The same record again (e.g. a second tab still had it): the server has it, nothing more is written.
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [PENDING_KEY, JSON.stringify([killed])]);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Wartime' })).toBeVisible();
    await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), PENDING_KEY)).toBeNull();
    expect((await gamingState(account.uid)).sessions).toHaveLength(1);
    expect((await gamingState(account.uid)).days[day]).toEqual({ pointsEarned: 0, gamingMinutes: 7 });
  });
});

test.describe('v1 on a desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('parity: v1 writes the same shape, and its history shows the session v2 wrote', async ({ page, browser }) => {
    const account = await createUser({ tag: 'games-v1' });
    // v2 plays the test game for 2 minutes.
    await openGame(page, account);
    await page.clock.fastForward('02:00');
    await exitGame(page);
    await expect.poll(async () => (await gamingState(account.uid)).sessions.length).toBe(1);
    const v2Session = (await gamingState(account.uid)).sessions[0];

    // v1, on its own clock, shows it and logs one by hand.
    const v1Context = await browser.newContext();
    try {
      const v1 = await v1Context.newPage();
      await serveCdnFromNpm(v1Context);
      await signInToApp(v1, account);
      await v1.evaluate(() => window.showPage('log-gaming'));
      await expect(v1.locator('#gaming-history-list')).toContainText(GAME);
      await expect(v1.locator('#gaming-history-list')).toContainText('2m');
      await v1.selectOption('#game-select', 'Minecraft');
      await v1.fill('#game-minutes', '5');
      await v1.click('#page-log-gaming button.btn-primary');
      await expect.poll(async () => (await gamingState(account.uid)).sessions.length).toBe(2);
      // v1 adds the session, then the day's minutes: wait for both before closing v1.
      const v1Day = (await gamingState(account.uid)).sessions.find((s) => s.game === 'Minecraft').date;
      if (v1Day === v2Session.date) {
        await expect.poll(async () => (await gamingState(account.uid)).days[v1Day]?.gamingMinutes).toBe(7);
      }
    } finally {
      await v1Context.close();
    }
    const v1Session = (await gamingState(account.uid)).sessions.find((s) => s.game === 'Minecraft');

    const shape = (s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v?.constructor?.name ?? typeof v]));
    expect(shape(v2Session)).toEqual(shape(v1Session));
    expect(shape(v2Session)).toEqual({ game: 'String', duration: 'Number', date: 'String', timestamp: 'Timestamp' });
    if (v1Session.date === v2Session.date) {
      expect((await gamingState(account.uid)).days[v2Session.date]).toEqual({ pointsEarned: 0, gamingMinutes: 7 });
    }
  });
});

// ── The vendored games (stage g-2): they play inside the host, offline-safe and sealed ──

/**
 * Collects what a game must never do: a request off this origin (the context aborts it
 * anyway), a CSP violation (reported from inside every frame), an error in the console
 * or an uncaught exception. Chrome's warning about the sandbox flags is a warning, not
 * an error.
 */
async function watchProblems(page) {
  const problems = [];
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) =>
      console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`),
    );
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && !['localhost', '127.0.0.1'].includes(url.hostname)) {
      problems.push(`external request: ${request.url()}`);
    }
  });
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    // Moving the clock a minute ahead can end Firestore's listen session on the emulator:
    // it answers 400 to the old session and the SDK opens a new one by itself.
    const lostSession = /status of 400/.test(message.text()) && message.location().url.includes('/google.firestore.v1.Firestore/Listen/channel');
    if (!lostSession) problems.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`exception: ${error.message}`));
  return problems;
}

async function playFromList(page, account, name) {
  await openSignedIn(page, account, '#/games');
  // Wave, Ship and Flip Rush are modes of the game Rush (stage rr-a): its tile, then the mode.
  const mode = RUSH_MODES[name];
  const tile = mode ? 'Rush' : name;
  await page.getByRole('link', { name: `Graj: ${tile}` }).click();
  const host = page.getByRole('region', { name: tile });
  await hostMounted(host);
  const game = host.frameLocator('iframe');
  if (mode) {
    await game.getByRole('button', { name: new RegExp(`^Graj: ${name}\\.`) }).click();
    await expect.poll(() => page.frames().some((f) => f.url().split('?')[0].endsWith(`/${mode}/index.html`))).toBe(true);
  }
  return { host, game };
}

/**
 * Reloads the app with a Rush mode on: the game opens on its picker again, so pick the
 * same mode (its page).
 */
async function reloadRush(page, game) {
  const mode = page.frames().map((f) => /\/(wave|ship|flip|robot)-rush\/index\.html$/.exec(f.url().split('?')[0])).find(Boolean);
  await page.reload();
  if (!mode) return;
  await game.locator(`.mode[data-mode="${mode[1]}"]`).click();
  await expect(game.locator('#stage')).toHaveAttribute('data-state', 'menu');
}

/** Rush's modes and their pages (stage rr-a). */
const RUSH_MODES = { 'Wave Rush': 'wave-rush', 'Ship Rush': 'ship-rush', 'Flip Rush': 'flip-rush', 'Robot Rush': 'robot-rush' };


async function endAndExpectSession(page, account, name) {
  await page.clock.fastForward('01:00');
  await exitGame(page);
  await expect(page).toHaveURL(/#\/games$/);
  await expect.poll(async () => (await gamingState(account.uid)).sessions.map((s) => s.game)).toEqual([name]);
}

/**
 * After a Wartime turn the game can ask things (a world event, a diplomatic proposal). With
 * LifeXP's island (docs/v2/VENDOR-PATCHES.md) they are decision cards at the top of the screen:
 * answer each with its first choice, as a player would, until none comes for a moment.
 */
async function answerWartimeDialogs(page, game) {
  const option = game.locator('#lx-island .lx-isl-opt');
  for (let quiet = 0; quiet < 3; ) {
    if (await option.count()) {
      quiet = 0;
      await option.first().click();
    } else {
      quiet += 1;
      await page.waitForTimeout(250);
    }
  }
}

test.describe('Wartime', () => {
  test('sideways: a new game, the map, one turn, a save that survives a reload, and Zakończ records the time', async ({ page, account }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    await page.clock.install();
    const { host, game } = await playFromList(page, account, 'Wartime');
    // Held sideways, the game has the whole screen: no bar or rail (wt-phone2), Zakończ floats in the corner.
    await host.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const frame = await host.locator('iframe').boundingBox();
    expect(frame.height).toBe(360);
    expect(frame.width).toBe(800);
    await expect(host.getByRole('note')).toBeHidden(); // no "turn your phone" while sideways

    await game.locator('#start-search').fill('Polska');
    await game.locator('#start-results .country-item[data-cc="POL"]').click();
    await game.locator('#btn-start').click();
    await expect(game.locator('#topbar')).toBeVisible({ timeout: 30000 });
    await expect(game.locator('#tb-name')).toHaveText('Polska');
    // A first game opens the tutorial over the map; skip it, as a player would.
    await game.locator('#tut-skip').click();
    await expect(game.locator('#tutorial')).toHaveCount(0);
    const firstWeek = await game.locator('#tb-date').textContent();
    await game.locator('#btn-endturn').click();
    await expect(game.locator('#tb-date')).not.toHaveText(firstWeek, { timeout: 30000 });
    await answerWartimeDialogs(page, game);
    const savedWeek = await game.locator('#tb-date').textContent();

    // Menu → save into slot 1 (localStorage, shared with nothing of LifeXP's).
    await game.locator('#btn-more').click();
    await game.locator('#btn-menu').click();
    await game.locator('#menu [data-act="save"]').click();
    await game.locator('[data-save="1"]').click();
    expect(await page.evaluate(() => localStorage.getItem('wartime2026_slot_1'))).toBeTruthy();
    // The save can also be exported as a file (the frame allows downloads for Wartime only).
    const [download] = await Promise.all([page.waitForEvent('download'), game.locator('#sv-export').click()]);
    expect(download.suggestedFilename()).toMatch(/^wartime2026_.*\.json$/);

    await page.reload();
    await expect(game.locator('#btn-load')).toBeVisible({ timeout: 30000 });
    await game.locator('#btn-load').click();
    await game.locator('[data-load="1"]').click();
    await expect(game.locator('#tb-date')).toHaveText(savedWeek, { timeout: 30000 });
    await expect(game.locator('#tb-name')).toHaveText('Polska');

    await endAndExpectSession(page, account, 'Wartime');
    expect(problems).toEqual([]);
  });

  // LifeXP's patches (docs/v2/VENDOR-PATCHES.md): random-event settings, and a decision
  // waiting in a save comes up as soon as the save is loaded.
  test.describe('on a touch phone held sideways', () => {
    test.use({ viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true });

    test('random-event settings save and survive a reload; a decision waiting in a save comes up on load', async ({ page, account }) => {
      test.setTimeout(120000);
      const problems = await watchProblems(page);
      const { game } = await playFromList(page, account, 'Wartime');
      const startPoland = async () => {
        await game.locator('#start-search').fill('Polska');
        await game.locator('#start-results .country-item[data-cc="POL"]').tap();
        await game.locator('#btn-start').tap();
        await expect(game.locator('#topbar')).toBeVisible({ timeout: 30000 });
      };
      const openSettings = async () => {
        if (!(await game.locator('#btn-menu').isVisible())) await game.locator('#btn-more').tap();
        await game.locator('#btn-menu').tap();
        await game.locator('#menu [data-act="settings"]').tap();
        await expect(game.locator('#lx-events')).toBeVisible();
      };
      await startPoland();
      await game.locator('#tut-skip').tap();
      await openSettings();
      const events = game.locator('#lx-events');
      await expect(events.getByText('Wydarzenia losowe')).toBeVisible();
      await events.locator('[data-ev="revolt"][data-val="harsh"]').tap();
      await events.locator('[data-row="revolt"] label').tap(); // the switch: off
      await expect(events.locator('[data-row="revolt"]')).toHaveClass(/off/);
      await events.locator('[data-ev="crisis"][data-val="often"]').tap();
      await expect(events.locator('[data-ev="crisis"][data-val="often"]')).toHaveAttribute('aria-checked', 'true');
      const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('wartime_lifexp_events')));
      expect(stored).toMatchObject({ v: 1, events: { revolt: { on: false, strength: 'harsh' }, crisis: { on: true, freq: 'often' } } });
      await page.keyboard.press('Escape');

      // A decision the player has not answered yet, saved in slot 1.
      const frame = page.frames().find((f) => f.url().includes('/games/wartime/'));
      await frame.evaluate(() => {
        /* global WT */
        WT.world.fire(WT.world.EVENTS.find((e) => e.id === 'boom'), WT.G.player);
        WT.save.save(1);
      });

      await page.reload();
      await expect(game.locator('#btn-load')).toBeVisible({ timeout: 30000 });
      await game.locator('#btn-load').tap();
      await game.locator('[data-load="1"]').tap();
      const decision = game.locator('#lx-island .lx-isl-card').filter({ hasText: 'Boom gospodarczy' });
      await expect(decision).toBeVisible({ timeout: 10000 });
      await decision.locator('.lx-isl-opt').first().tap();
      await expect(decision).toHaveCount(0);

      await openSettings();
      await expect(events.locator('[data-row="revolt"] input')).not.toBeChecked();
      await expect(events.locator('[data-ev="revolt"][data-val="harsh"]')).toHaveAttribute('aria-checked', 'true');
      await expect(events.locator('[data-ev="crisis"][data-val="often"]')).toHaveAttribute('aria-checked', 'true');
      await expect(events.locator('[data-ev="boom"][data-val="normal"]')).toHaveAttribute('aria-checked', 'true');
      // Nothing in the section reaches past the screen's edge.
      const box = await events.boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual(915);
      expect(problems).toEqual([]);
    });
  });


  // wt-phone2 (docs/v2/VENDOR-PATCHES.md, Wartime 8–10): the island below the top bar, quieter
  // notifications, more room on a phone held sideways.
  for (const [layout, viewport] of [['upright', { width: 412, height: 915 }], ['sideways', { width: 915, height: 412 }], ['wide sideways', { width: 1000, height: 450 }]]) {
    test.describe(`phone held ${layout} (${viewport.width}×${viewport.height})`, () => {
      test.use({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

      test('the treasury and date stay readable while a notification shows; ten routine ones make at most two banners and a dot on the log', async ({ page, account }) => {
        test.setTimeout(120000);
        const problems = await watchProblems(page);
        const { host, game } = await playFromList(page, account, 'Wartime');
        if (layout === 'upright') await host.getByRole('note').getByRole('button', { name: 'OK' }).tap();
        await game.locator('#start-search').fill('Rosja');
        await game.locator('#start-results .country-item[data-cc="RUS"]').tap();
        await game.locator('#btn-start').tap();
        await expect(game.locator('#topbar')).toBeVisible({ timeout: 30000 });
        await game.locator('#tut-skip').tap();
        // No rail: the game has the whole width and height; its top bar starts below LifeXP's tap strip (wt-exit).
        const frameBox = await host.locator('iframe').boundingBox();
        expect(frameBox).toMatchObject({ x: 0, y: 0, width: viewport.width, height: viewport.height });
        const stripBox = await host.locator('.game-host__strip').boundingBox();
        for (const id of ['#tb-country', '#btn-endturn']) {
          const b = await game.locator(id).boundingBox();
          expect(b.y, id).toBeGreaterThanOrEqual(stripBox.y + stripBox.height - 1);
        }
        const frame = page.frames().find((f) => f.url().includes('/games/wartime/'));
        await page.waitForTimeout(1600); // past the last tap: what follows is news, not an answer to a tap

        // An important notification: a banner below the top bar, the treasury and date visible.
        await frame.evaluate(() => WT.ui.toast('Japonia wypowiada wojnę: Rosja!', 'war', 4000)); /* global WT */
        const island = game.locator('#lx-island');
        await expect(island).toHaveAttribute('data-mode', 'note');
        const banner = await island.locator('.lx-isl-shell').boundingBox();
        for (const id of ['#tb-treasury', '#tb-date']) {
          const stat = await game.locator(id).boundingBox();
          expect(stat.width, id).toBeGreaterThan(0);
          expect(stat.y + stat.height <= banner.y || stat.y >= banner.y + banner.height, `${id} under the island`).toBe(true);
        }
        await expect(island).toHaveAttribute('data-mode', 'hidden', { timeout: 8000 });

        // Ten routine ones (buildings finished): no banner in the default "Ważne", a dot with 10 on the log.
        await frame.evaluate(() => {
          window.lxBanners = 0;
          new MutationObserver(() => { if (document.getElementById('lx-island').dataset.mode === 'note') window.lxBanners++; })
            .observe(document.getElementById('lx-island'), { attributes: true, attributeFilter: ['data-mode'] });
          for (let i = 0; i < 10; i++) WT.ui.toast(`Ukończono: Fabryka (poz. 1) w Moskiewski ${i}.`, 'ok', 4000);
        });
        await page.waitForTimeout(500);
        expect(await frame.evaluate(() => window.lxBanners)).toBeLessThanOrEqual(2);
        await expect(game.locator('#log-head')).toHaveAttribute('data-unread', '10');
        // A real end of turn: its news in one summary card (or at most two banners).
        await frame.evaluate(() => { window.lxBanners = 0; });
        const week = await game.locator('#tb-date').textContent();
        await game.locator('#btn-endturn').tap();
        await expect(game.locator('#tb-date')).not.toHaveText(week, { timeout: 30000 });
        await page.waitForTimeout(800);
        expect(await frame.evaluate(() => window.lxBanners)).toBeLessThanOrEqual(2);
        // Opening the log clears the dot.
        await answerWartimeDialogs(page, game);
        await game.locator('#log-head').tap();
        await expect(game.locator('#log-head')).not.toHaveClass(/lx-unread/);

        // The setting: "Tylko decyzje" keeps even important news off the island.
        if (!(await game.locator('#btn-menu').isVisible())) await game.locator('#btn-more').tap();
        await game.locator('#btn-menu').tap();
        await game.locator('#menu [data-act="settings"]').tap();
        await game.getByRole('radio', { name: 'Tylko decyzje' }).tap();
        await expect(game.getByRole('radio', { name: 'Tylko decyzje' })).toHaveAttribute('aria-checked', 'true');
        expect(JSON.parse(await page.evaluate(() => localStorage.getItem('wartime_lifexp_notify')))).toEqual({ v: 1, level: 'decisions' });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(1600);
        await frame.evaluate(() => { window.lxBanners = 0; WT.ui.toast('Litwa wypowiada wojnę: Rosja!', 'war', 4000); });
        await page.waitForTimeout(400);
        expect(await frame.evaluate(() => window.lxBanners)).toBe(0);
        expect(problems).toEqual([]);
      });
    });
  }

  // LifeXP's patches for phones (docs/v2/VENDOR-PATCHES.md, Wartime 6–7): notifications and
  // decisions in the island at the top, armies move only by dragging.
  for (const [layout, viewport] of [['upright', { width: 412, height: 915 }], ['sideways', { width: 915, height: 412 }]]) {
    test.describe(`Pixel 7 held ${layout}`, () => {
      test.use({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2.625 });

      test('island: a note shows and folds away over a usable map; two decisions together, both answered; a tap shows a province without moving, a drag moves', async ({ page, account }) => {
        test.setTimeout(120000);
        const problems = await watchProblems(page);
        const { host, game } = await playFromList(page, account, 'Wartime');
        if (layout === 'upright') await host.getByRole('note').getByRole('button', { name: 'OK' }).tap();
        await game.locator('#start-search').fill('Polska');
        await game.locator('#start-results .country-item[data-cc="POL"]').tap();
        await game.locator('#btn-start').tap();
        await expect(game.locator('#topbar')).toBeVisible({ timeout: 30000 });
        await game.locator('#tut-skip').tap();
        const frame = page.frames().find((f) => f.url().includes('/games/wartime/'));
        const frameBox = await host.locator('iframe').boundingBox();
        const island = game.locator('#lx-island');

        // A note: a small banner at the top, the map below stays free and takes taps; then it folds away.
        await frame.evaluate(() => WT.ui.toast('Zdobyto prowincję Lwów', 'ok', 2500)); /* global WT */
        await expect(island).toHaveAttribute('data-mode', 'note');
        const banner = await island.locator('.lx-isl-shell').boundingBox();
        expect(banner.height).toBeLessThan(80);
        // just below the game's top bar (wt-phone2), not over it
        const bar = await game.locator('#topbar').boundingBox();
        expect(banner.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
        expect(banner.y - (bar.y + bar.height)).toBeLessThan(24);
        await expect(island).toHaveAttribute('data-mode', 'hidden', { timeout: 8000 });

        // Two decisions at once: both in the island, each answered there.
        await frame.evaluate(() => {
          WT.world.fire(WT.world.EVENTS.find((e) => e.id === 'boom'), WT.G.player);
          WT.diplomacy.addProposal('DEU', WT.G.player, 'alliance');
          WT.ui.checkEvents();
        });
        await expect(island).toHaveAttribute('data-mode', 'decisions');
        const cards = island.locator('.lx-isl-card');
        await expect(cards).toHaveCount(2);
        await expect(island.locator('.lx-isl-count')).toHaveText('2');
        // Not a full-screen window: the map shows beside or below it.
        const card = await island.locator('.lx-isl-shell').boundingBox();
        expect(card.width * card.height).toBeLessThan(frameBox.width * frameBox.height * 0.8);
        await cards.filter({ hasText: 'Boom gospodarczy' }).locator('.lx-isl-opt').first().tap();
        await expect(cards).toHaveCount(1);
        await cards.filter({ hasText: 'Propozycja sojuszu' }).getByRole('button', { name: 'Przyjmij' }).tap();
        await expect(island.locator('.lx-isl-card')).toHaveCount(0);
        expect(await frame.evaluate(() => WT.diplomacy.allied('POL', 'DEU'))).toBe(true);

        // Armies: the capital's army, its marker on screen and a neighbouring Polish province.
        const spot = () => frame.evaluate(() => {
          const R = WT.render, cap = WT.G.countries.POL.capital;
          R.centerOnProvince(cap, 2.2);
          R.forceDraw();
          const army = WT.state.armiesIn(cap).find((a) => a.owner === 'POL');
          const canvas = document.getElementById('map'), box = canvas.getBoundingClientRect();
          const free = (x, y) => document.elementFromPoint(x, y) === canvas; // not under a panel or the island
          let at = null;
          for (let y = 60; y < box.height - 60 && !at; y += 4) for (let x = 20; x < box.width - 20 && !at; x += 4) { const u = R.pickUnitAt(x, y, 4); if (u && u.id === army.id && free(x, y)) at = [x, y]; }
          const near = WT.state.landNeighbors(cap).filter((n) => WT.G.provinces[n].owner === 'POL')
            .map((n) => { const p = R.mapData().provinces[n]; return { n, name: p.name, at: R.mapToScreen(p.cx, p.cy) }; })
            .filter((o) => free(o.at[0], o.at[1]) && free(o.at[0] - 20, o.at[1]) && free(o.at[0] + 20, o.at[1]) && !R.pickUnitAt(o.at[0], o.at[1], 26))[0];
          return { army: army.id, at, target: near };
        });
        // the map may still be settling: look again until the army and a free neighbour are on screen
        const spotted = async () => {
          let found = null;
          await expect.poll(async () => { found = await spot(); return Boolean(found.at && found.target); }, { timeout: 10000 }).toBe(true);
          return found;
        };
        let s = await spotted();
        await page.touchscreen.tap(frameBox.x + s.at[0], frameBox.y + s.at[1]);
        await expect.poll(() => frame.evaluate(() => (WT.render.view.sel || {}).id)).toBe(s.army);
        s = await spotted(); // the army's panel may now cover part of the map
        // A tap on another province: its panel, no march order.
        await page.touchscreen.tap(frameBox.x + s.target.at[0], frameBox.y + s.target.at[1]);
        await expect(game.locator('#province-panel h2')).toHaveText(s.target.name);
        await expect(game.locator('#order-bar')).toBeHidden();
        expect(await frame.evaluate((id) => WT.G.armies[id].path.length, s.army)).toBe(0);

        // A drag from the army to the province: the order bar, and the march.
        await game.locator('#province-panel .close').tap();
        s = await spotted();
        const cdp = await page.context().newCDPSession(page);
        const from = [frameBox.x + s.at[0], frameBox.y + s.at[1]], to = [frameBox.x + s.target.at[0], frameBox.y + s.target.at[1]];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from[0], y: from[1] }] });
        for (let i = 1; i <= 12; i++) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from[0] + ((to[0] - from[0]) * i) / 12, y: from[1] + ((to[1] - from[1]) * i) / 12 }] });
          await page.waitForTimeout(16);
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await expect(game.locator('#order-bar')).toBeVisible();
        await game.locator('#ob-go').tap();
        await expect.poll(() => frame.evaluate((id) => WT.G.armies[id].path.join(','), s.army)).toBe(String(s.target.n));
        expect(problems).toEqual([]);
      });
    });
  }

  test.describe('on a touch phone held upright', () => {
    test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

    test('asks to turn the phone, and a tap on the map picks a country', async ({ page, account }) => {
      const problems = await watchProblems(page);
      const { host, game } = await playFromList(page, account, 'Wartime');
      const hint = host.getByRole('note');
      await expect(hint).toContainText('Obróć telefon');
      await expect(game.locator('#start-card')).toHaveClass(/empty/, { timeout: 30000 });

      // A tap on the map (the game's touch control) picks the country under it.
      const map = await host.locator('iframe').boundingBox();
      const card = game.locator('#start-card');
      // The map is still settling after the start screen opens; tap until it takes it.
      await expect
        .poll(async () => {
          await page.touchscreen.tap(map.x + map.width * 0.5, map.y + map.height * 0.22);
          return card.getAttribute('class');
        }, { timeout: 15000 })
        .not.toContain('empty');

      await hint.getByRole('button', { name: 'OK' }).click();
      await expect(hint).toBeHidden();
      expect(problems).toEqual([]);
    });
  });
});

test.describe('Gridlock', () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

  test('starts, a dash moves the cube, a round completes, coins stay after a reload, Zakończ records the time', async ({ page, account }) => {
    test.setTimeout(60000);
    const problems = await watchProblems(page);
    await page.clock.install();
    const { game } = await playFromList(page, account, 'Gridlock');
    // The first start opens the tutorial; skip it into a normal game.
    await game.locator('#tut-skip').click();
    await game.locator('#btn-start').click();
    await expect(game.locator('#hud-info')).toContainText('Round 1');

    // A dash: tap a cell two to the right of the cube (start 8,8 on the 16×16 board).
    const cells = game.locator('#board .cell');
    await expect(cells).toHaveCount(256);
    const dashes = game.locator('#hud-dash');
    const before = await dashes.textContent();
    await cells.nth(8 * 16 + 10).tap();
    await expect(dashes).not.toHaveText(before);
    // LifeXP's polish (docs/v2/VENDOR-PATCHES.md): a press alone dashes, without waiting for the release.
    const pressed = await dashes.textContent();
    await game.locator('#board .cell.dashable:not(.block-charge)').first().dispatchEvent('pointerdown', { button: 0 });
    await expect(dashes).not.toHaveText(pressed);

    // A round completes and pays. Every round fires a laser along the cube's row or
    // column, so standing still loses: a small autopilot inside the game's frame dodges
    // the way a player does (press a highlighted cell, release), and a run that still
    // ends early is played again, up to a few times.
    const frame = page.frames().find((f) => f.url().includes('/games/gridlock/'));
    await frame.evaluate(() => {
      setInterval(() => {
        /* global alive, lasers, cube */
        if (!alive) return;
        const hit = lasers.some((l) => l.state === 'charge' && (l.type === 'row' ? l.idx === cube.y : l.idx === cube.x));
        if (!hit) return;
        const safe = document.querySelector('#board .cell.dashable:not(.block-charge)');
        if (!safe) return;
        safe.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        window.dispatchEvent(new PointerEvent('pointerup'));
      }, 100);
    });
    const info = game.locator('#hud-info');
    const dead = game.locator('#death-overlay.show');
    for (let run = 0; run < 6; run++) {
      await expect(info.filter({ hasText: /Round [2-9]/ }).or(dead)).toBeVisible({ timeout: 20000 });
      if (/Round [2-9]/.test(await info.textContent())) break;
      await game.locator('#btn-retry').click();
      await expect(dead).toBeHidden();
    }
    await expect(info).toContainText(/Round [2-9]/);
    await expect.poll(() => page.evaluate(() => Number(localStorage.getItem('cm_coins') || 0)), { timeout: 20000 }).toBeGreaterThan(0);
    const coins = await page.evaluate(() => Number(localStorage.getItem('cm_coins')));

    await page.reload();
    await expect(game.locator('#menu-coins')).toContainText(String(coins), { timeout: 20000 });

    await endAndExpectSession(page, account, 'Gridlock');
    expect(problems).toEqual([]);
  });
});

// ── Flappy Bird (stage g-3): LifeXP's own game, in the same frame and CSP ──

/**
 * Reopens the game's frame with a seed (?seed=, test only): the same pipes every run,
 * and the bird's and the next gap's positions on the stage for the autopilot.
 */
async function seedFlappy(page, host, seed = 7) {
  return reopenFrameWith(page, host, `seed=${seed}`);
}

/** Reopens the game's frame with test-only query switches added (e.g. "seed=5&round=10"). */
async function reopenFrameWith(page, host, query) {
  await host.locator('iframe').evaluate((frame, q) => {
    const now = frame.contentWindow?.location.href ?? frame.src;
    frame.src = `${now}&${q}`;
  }, query);
  await expect.poll(() => page.frames().some((f) => f.url().endsWith(query))).toBe(true);
  return page.frames().find((f) => f.url().endsWith(query));
}

/**
 * Flies like a player: flaps whenever the bird is falling below the next gap's centre.
 * Returns a function that lets go of the controls.
 */
async function startAutopilot(frame) {
  const id = await frame.evaluate(() => {
    const stage = document.getElementById('stage');
    return setInterval(() => {
      const y = Number(stage.dataset.debugBirdY);
      const vy = Number(stage.dataset.debugVy);
      const gap = Number(stage.dataset.debugGapY || 300);
      if (stage.dataset.state === 'playing' && y > gap + 14 && vy > 0) {
        stage.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
      }
    }, 8);
  });
  return () => frame.evaluate((i) => clearInterval(i), id);
}

test.describe('Flappy Bird', () => {
  test.describe('on a touch phone held upright', () => {
    test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

    test('a tap starts, a passed pipe scores, a fall ends it, the best survives a reload, Zakończ records the time', async ({ page, account }) => {
      test.setTimeout(60000);
      const problems = await watchProblems(page);
      await page.clock.install();
      const { host, game } = await playFromList(page, account, 'Flappy Bird');
      // Upright is the game's own shape: no "turn your phone", and the world fills the frame's width.
      await expect(host.getByRole('note')).toHaveCount(0);
      const frame = await seedFlappy(page, host);
      const stage = game.locator('#stage');
      await expect(stage).toHaveAttribute('data-state', 'ready');
      await expect(game.getByText('Stuknij, żeby zacząć')).toBeVisible(); // ?lang=pl from the host
      const frameBox = await host.locator('iframe').boundingBox();
      const stageBox = await stage.boundingBox();
      expect(Math.abs(stageBox.width - frameBox.width)).toBeLessThan(2);

      await stage.tap();
      await expect(stage).toHaveAttribute('data-state', 'playing');
      const release = await startAutopilot(frame);
      await expect(game.locator('#score')).toHaveText(/^[1-9]\d*$/, { timeout: 20000 });
      const scored = Number(await game.locator('#score').textContent());
      expect(scored).toBeGreaterThan(0);

      // Hands off: the bird falls, and the game is over with the score and the record.
      await release();
      await expect(stage).toHaveAttribute('data-state', 'over', { timeout: 10000 });
      const over = game.getByRole('region', { name: 'Koniec gry' });
      await expect(over).toBeVisible();
      const score = Number(await game.locator('#over-score').textContent());
      expect(score).toBeGreaterThanOrEqual(scored);
      await expect(game.locator('#over-best')).toHaveText(String(score));
      await expect(over.getByText('Nowy rekord!')).toBeVisible();
      expect(await page.evaluate(() => localStorage.getItem('lifexp-flappy-best'))).toBe(String(score));

      // "Jeszcze raz" goes back to the ready screen.
      await over.getByRole('button', { name: 'Jeszcze raz' }).tap();
      await expect(stage).toHaveAttribute('data-state', 'ready');

      await page.reload();
      await expect(game.locator('#ready-best')).toHaveText(String(score));

      await endAndExpectSession(page, account, 'Flappy Bird');
      expect(problems).toEqual([]);
    });
  });

  test('sideways 800×360: letterboxed to the full height, Space flaps, and a pipe is passed', async ({ page, account }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Flappy Bird');
    const frame = await seedFlappy(page, host, 11);
    const stage = game.locator('#stage');
    await expect(stage).toHaveAttribute('data-state', 'ready');
    const frameBox = await host.locator('iframe').boundingBox();
    const stageBox = await stage.boundingBox();
    expect(Math.abs(stageBox.height - frameBox.height)).toBeLessThan(2);
    expect(stageBox.width).toBeLessThan(frameBox.width);
    expect(stageBox.x).toBeGreaterThanOrEqual(frameBox.x);
    expect(stageBox.x + stageBox.width).toBeLessThanOrEqual(frameBox.x + frameBox.width + 1);

    await host.locator('iframe').focus();
    await page.keyboard.press('Space');
    await expect(stage).toHaveAttribute('data-state', 'playing');
    const release = await startAutopilot(frame);
    await expect(game.locator('#score')).toHaveText(/^[1-9]\d*$/, { timeout: 20000 });
    await release();
    expect(problems).toEqual([]);
  });
});

// ── Szybkie liczenie (stage g-4): LifeXP's own game, in the same frame and CSP ──

/** The answer the game exposes with ?seed= (test only). */
const answerOf = (game) => game.locator('#app').getAttribute('data-debug-answer').then(Number);

/** Types a number on the game's keypad, by touch. */
async function tapNumber(game, value) {
  if (value < 0) await game.getByRole('button', { name: 'Minus' }).tap();
  for (const ch of String(Math.abs(value))) await game.getByRole('button', { name: ch, exact: true }).tap();
}

/** Answers the question on screen correctly and waits for the next one. */
async function answerRight(game, enter) {
  const question = game.locator('#question-text');
  const before = await question.textContent();
  await enter(await answerOf(game));
  await expect(question).not.toHaveText(before);
}

test.describe('Szybkie liczenie', () => {
  test.describe('on a touch phone held upright', () => {
    test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

    test('a level, answers on the keypad, a mistake corrected, the end with stats, the best after a reload, Zakończ records the time', async ({ page, account }) => {
      test.setTimeout(60000);
      const problems = await watchProblems(page);
      await page.clock.install();
      const { host, game } = await playFromList(page, account, 'Szybkie liczenie');
      await expect(host.getByRole('note')).toHaveCount(0);
      await reopenFrameWith(page, host, 'seed=5&round=12');
      await expect(game.getByRole('heading', { name: 'Szybkie liczenie' })).toBeVisible(); // ?lang=pl from the host
      await game.getByRole('button', { name: /Średni/ }).tap();
      await expect(game.locator('#app')).toHaveAttribute('data-screen', 'play');

      // Keys are real buttons, at least 48 px, all on screen.
      const frameBox = await host.locator('iframe').boundingBox();
      for (const name of ['7', '0', 'Usuń', 'OK']) {
        const box = await game.getByRole('button', { name, exact: true }).boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(48);
        expect(box.y + box.height).toBeLessThanOrEqual(frameBox.y + frameBox.height + 1);
      }

      // Three right answers: taken as soon as typed (no OK), the combo reaches ×2.
      for (let i = 0; i < 3; i++) await answerRight(game, (n) => tapNumber(game, n));
      await expect(game.locator('#score')).toHaveText('60'); // 15 + 15 + 15×2
      await expect(game.locator('#combo-mult')).toHaveText('×2');

      // A wrong answer waits for OK, shows the right one and breaks the combo.
      const answer = await answerOf(game);
      const question = await game.locator('#question-text').textContent();
      await tapNumber(game, answer + 1);
      await game.getByRole('button', { name: 'OK' }).tap();
      await expect(game.getByRole('status')).toContainText(`Poprawnie: ${question} = ${answer}`);
      await expect(game.locator('#answer-wrong')).toHaveText(String(answer + 1));
      await expect(game.locator('#combo-mult')).toHaveText('×1');

      // The round runs out: the end screen with the stats and a new best.
      const end = game.getByRole('region', { name: 'Koniec czasu!' });
      await expect(end).toBeVisible({ timeout: 20000 });
      await expect(game.locator('#end-score')).toHaveText('60');
      await expect(game.locator('#end-accuracy')).toContainText('75%');
      await expect(game.locator('#end-accuracy')).toContainText('3/4');
      await expect(game.locator('#end-streak')).toHaveText('3');
      await expect(end.getByText('Nowy rekord!')).toBeVisible();
      expect(await page.evaluate(() => localStorage.getItem('lifexp-quickmath-best-medium'))).toBe('60');

      await page.reload();
      await expect(game.locator('#start [data-best="medium"]')).toHaveText('60');

      await endAndExpectSession(page, account, 'Szybkie liczenie');
      expect(problems).toEqual([]);
    });
  });

  test('on a desktop keyboard: 1 picks Łatwy, digits answer, Backspace fixes, Enter submits a wrong one', async ({ page, account }) => {
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Szybkie liczenie');
    await reopenFrameWith(page, host, 'seed=8');
    await expect(game.locator('#app')).toHaveAttribute('data-screen', 'start');
    await host.locator('iframe').focus();
    await page.keyboard.press('1');
    await expect(game.locator('#app')).toHaveAttribute('data-level', 'easy');
    await expect(game.locator('#app')).toHaveAttribute('data-screen', 'play');

    await answerRight(game, (n) => page.keyboard.type(String(n)));
    // A slip fixed with Backspace still counts as right.
    await answerRight(game, async (n) => {
      await page.keyboard.type(String((n + 1) % 10));
      await page.keyboard.press('Backspace');
      await page.keyboard.type(String(n));
    });
    await expect(game.locator('#score')).toHaveText('20');

    const answer = await answerOf(game);
    await page.keyboard.type(String(answer + 1));
    await expect(game.locator('#answer')).toHaveText(String(answer + 1)); // a wrong answer is not taken by itself
    await page.keyboard.press('Enter');
    await expect(game.getByRole('status')).toContainText(`= ${answer}`);
    await expect(game.locator('#combo-mult')).toHaveText('×1');
    expect(problems).toEqual([]);
  });

  test('sideways 800×360 by touch: Trudny with the minus key, practice without a clock and without a record', async ({ page, account }) => {
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Szybkie liczenie');
    await reopenFrameWith(page, host, 'seed=21');
    await game.getByRole('radio', { name: 'Trening' }).click();
    await expect(game.getByRole('radio', { name: 'Trening' })).toHaveAttribute('aria-checked', 'true');
    await game.getByRole('button', { name: /Trudny/ }).click();

    // Question beside the keypad; every key fits the height and is at least 48 px.
    const frameBox = await host.locator('iframe').boundingBox();
    for (const name of ['7', '0', 'Usuń', 'Minus', 'OK']) {
      const box = await game.getByRole('button', { name, exact: true }).boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(48);
      expect(box.y).toBeGreaterThanOrEqual(frameBox.y - 1);
      expect(box.y + box.height).toBeLessThanOrEqual(frameBox.y + frameBox.height + 1);
    }
    const card = await game.locator('#card').boundingBox();
    const keypad = await game.locator('#keypad').boundingBox();
    expect(card.x + card.width).toBeLessThanOrEqual(keypad.x);
    await expect(game.locator('#time')).toBeHidden(); // practice: no clock

    // Answer until one is negative (typed with the minus key) or a few are done.
    for (let i = 0; i < 6; i++) {
      await answerRight(game, async (n) => {
        for (const ch of (n < 0 ? ['Minus'] : []).concat([...String(Math.abs(n))])) {
          await game.getByRole('button', { name: ch, exact: true }).click();
        }
      });
    }
    await expect(game.locator('#score')).not.toHaveText('0');

    await game.getByRole('button', { name: 'Zakończ trening' }).click();
    await expect(game.getByRole('heading', { name: 'Koniec treningu' })).toBeVisible();
    await expect(game.locator('#end-accuracy')).toContainText('100%');
    expect(await page.evaluate(() => localStorage.getItem('lifexp-quickmath-best-hard'))).toBeNull();
    expect(problems).toEqual([]);
  });
});

// ── Robot Rush (stage rr-b): Rush's fourth mode ──

test.describe('Robot Rush', () => {
  test('sideways 800×360: from the picker, its neon city; the finale locked; a jump clears the first bed (the pilot), a crash in normal play starts sector 1 again', async ({ page, account }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Robot Rush');
    const stage = game.locator('#stage');
    await expect(stage).toHaveAttribute('data-state', 'menu');
    await expect(game.getByRole('heading', { name: 'Robot Rush' })).toBeVisible();
    // The finale opens only after the whole Demon sector.
    await expect(game.locator('#finale-play')).toBeDisabled();
    await expect(game.locator('#finale-note')).toHaveText('Finał odblokujesz, kończąc cały sektor Demon.');
    // The validator's path flies sections 1 and 2 and lets go at section 3.
    const seeded = await openWaveWith(page, host, 'seed=7&autopilot=2');
    await flyFrom(game, 'Graj');
    await expect.poll(async () => (await waveState(game)).section, { timeout: 40000 }).toBeGreaterThanOrEqual(3);
    expect(await waveState(game)).toMatchObject({ sector: 1, attempt: 1, mode: 'robot' });
    await expect(stage).toHaveAttribute('data-state', 'dead', { timeout: 30000 });
    await page.waitForTimeout(600);
    await stage.click();
    await expect.poll(async () => (await waveState(game)).attempt).toBe(2);
    expect((await waveState(game)).sector).toBe(1);
    void seeded;
    expect(problems).toEqual([]);
  });

  test('its editor: the robot by default; an empty level verified by running it to the end', async ({ page, account }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 1000, height: 600 });
    const problems = await watchProblems(page);
    const { game } = await playFromList(page, account, 'Robot Rush');
    await game.getByRole('button', { name: 'Edytor poziomów' }).click();
    const editor = await frameAt(page, '/robot-rush/editor.html');
    await expect(editor.locator('#ed-mode')).toHaveValue('robot');
    await editor.getByRole('button', { name: 'Zweryfikuj' }).click();
    const play = await frameAt(page, '/robot-rush/index.html');
    const stage = play.locator('#stage');
    await expect(stage).toHaveAttribute('data-state', 'ready');
    await stage.click();
    await expect(stage).toHaveAttribute('data-state', 'finished', { timeout: 30000 });
    await play.getByRole('button', { name: '← Edytor' }).click();
    const back = await frameAt(page, '/robot-rush/editor.html');
    await expect(back.locator('#ed-verified')).toHaveText('Zweryfikowany');
    expect(problems).toEqual([]);
  });
});

// ── Wave Rush (stage w-1): LifeXP's own game, in the same frame and CSP ──

/** The game's state (data-debug-*), as numbers where they are. */
const waveState = (game) =>
  game.locator('#stage').evaluate((el) => ({
    state: el.dataset.state,
    x: Number(el.dataset.debugX),
    sector: Number(el.dataset.debugSector),
    section: Number(el.dataset.debugSection),
    attempt: Number(el.dataset.debugAttempt),
    checkpoint: Number(el.dataset.debugCheckpoint),
    pilot: el.dataset.debugPilot === '1',
    tier: el.dataset.debugTier,
    gravity: Number(el.dataset.debugGravity),
    mini: el.dataset.debugMini === '1',
    ship: el.dataset.debugShip === '1',
    mode: el.dataset.debugMode,
    pieceMode: el.dataset.debugPieceMode,
    level: el.dataset.debugLevel,
  }));

/**
 * Remembers, inside the frame, every gravity, size and vehicle the wave has had (the
 * test polls the record; a moment between two polls is not missed).
 */
async function recordStates(frame) {
  await frame.evaluate(() => {
    const stage = document.getElementById('stage');
    const seen = { flipped: false, mini: false, ship: false, ball: false, spider: false, ring: false, pad: false };
    document.documentElement.dataset.seen = '';
    setInterval(() => {
      if (stage.dataset.debugGravity === '-1') seen.flipped = true;
      if (stage.dataset.debugMini === '1') seen.mini = true;
      if (stage.dataset.debugShip === '1') seen.ship = true;
      if (stage.dataset.debugMode === 'ball') seen.ball = true;
      if (stage.dataset.debugMode === 'spider') seen.spider = true;
      if (stage.dataset.debugRing) seen.ring = true;
      if (stage.dataset.debugPad) seen.pad = true;
      document.documentElement.dataset.seen = Object.keys(seen).filter((k) => seen[k]).join(',');
    }, 5);
  });
}

/**
 * Notes, inside the frame, the stage's state at the first drawn frame whose x is past `x`
 * (window.__past: { x, state, mode, pieceMode }); every frame is seen, however slow the
 * test's polling.
 */
async function notePast(frame, x) {
  await frame.evaluate((limit) => {
    const stage = document.getElementById('stage');
    window.__past = null;
    const observer = new MutationObserver(() => {
      const d = stage.dataset;
      if (Number(d.debugX) <= limit) return;
      window.__past = { x: Number(d.debugX), state: d.state, mode: d.debugMode, pieceMode: d.debugPieceMode };
      observer.disconnect();
    });
    observer.observe(stage, { attributes: true, attributeFilter: ['data-debug-x'] });
  }, x);
}

/**
 * Reopens the game's frame with exactly these test switches (not added to earlier ones:
 * a query names each switch once).
 */
async function openWaveWith(page, host, query) {
  await host.locator('iframe').evaluate((frame, q) => {
    const now = frame.contentWindow?.location.href ?? frame.src;
    frame.src = `${now.split('?')[0]}?lang=pl&${q}`;
  }, query);
  await expect.poll(() => page.frames().some((f) => f.url().endsWith(`?lang=pl&${query}`))).toBe(true);
  return page.frames().find((f) => f.url().endsWith(`?lang=pl&${query}`));
}

/** Starts a level from the menu and taps to fly. */
async function flyFrom(game, button) {
  await game.getByRole('button', { name: button, exact: true }).click();
  const stage = game.locator('#stage');
  await expect(stage).toHaveAttribute('data-state', 'ready');
  await stage.click();
  await expect(stage).toHaveAttribute('data-state', 'playing');
}

// ── Rush: one game, its modes picked on its first screen (stage rr-a) ──

test.describe('Rush, the mode picker', () => {
  test('each mode starts from the picker and comes back to it; progress kept by the separate games shows; Zakończ records the time as Rush', async ({ page, account }) => {
    test.setTimeout(90000);
    const problems = await watchProblems(page);
    await page.clock.install();
    // A player of the separate games: their records under the keys those games used.
    await page.addInitScript(() => {
      if (localStorage.getItem('lifexp-waverush-best')) return;
      localStorage.setItem('lifexp-waverush-best', JSON.stringify({ sector: 4, section: 2, percent: 57 }));
      localStorage.setItem('lifexp-shiprush-progress', JSON.stringify({ demonComplete: true, finaleComplete: false }));
      localStorage.setItem('lifexp-fliprush-progress', JSON.stringify({ demonComplete: true, finaleComplete: true }));
    });
    await openSignedIn(page, account, '#/games');
    await page.getByRole('link', { name: 'Graj: Rush' }).click();
    const host = page.getByRole('region', { name: 'Rush' });
    await hostMounted(host);
    const game = host.frameLocator('iframe');
    await expect(game.getByRole('heading', { name: 'Rush' })).toBeVisible();
    const modes = game.locator('.mode');
    await expect(modes).toHaveCount(4);
    await expect(game.locator('[data-progress="wave"]')).toHaveText('Najlepiej: 57% · Finał zamknięty');
    await expect(game.locator('[data-progress="ship"]')).toHaveText('Jeszcze bez rekordu · Finał otwarty');
    await expect(game.locator('[data-progress="flip"]')).toHaveText('Jeszcze bez rekordu · Finał ukończony');
    await expect(game.locator('[data-progress="robot"]')).toHaveText('Jeszcze bez rekordu · Finał zamknięty');

    for (const [name, mode] of Object.entries(RUSH_MODES)) {
      await game.getByRole('button', { name: new RegExp(`^Graj: ${name}\\.`) }).click();
      await expect(game.getByRole('heading', { name })).toBeVisible();
      await expect(game.locator('#stage')).toHaveAttribute('data-state', 'menu');
      expect(page.frames().some((f) => f.url().split('?')[0].endsWith(`/${mode}/index.html`))).toBe(true);
      // The mode's own progress, as before.
      if (name === 'Wave Rush') await expect(game.locator('#menu-best')).toContainText('57%');
      // "Fewer effects" (stage q-rush), chosen in the first mode, holds for every mode.
      const fewer = game.getByRole('group', { name: 'Efekty' }).getByRole('button', { name: 'Mniej' });
      if (name === 'Wave Rush') {
        await expect(fewer).toHaveAttribute('aria-pressed', 'false');
        await fewer.click();
      }
      await expect(fewer).toHaveAttribute('aria-pressed', 'true');
      await game.getByRole('button', { name: '← Wszystkie tryby Rush' }).click();
      await expect(game.getByRole('heading', { name: 'Rush' })).toBeVisible();
    }
    // The records stayed where they were.
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lifexp-waverush-best') ?? 'null'))).toEqual({ sector: 4, section: 2, percent: 57 });
    await endAndExpectSession(page, account, 'Rush');
    expect(problems).toEqual([]);
  });

  test('an old link to Wave, Ship or Flip Rush opens Rush in that mode', async ({ page, account }) => {
    const problems = await watchProblems(page);
    for (const [name, mode] of Object.entries(RUSH_MODES).slice(0, 3)) {
      await openSignedIn(page, account, `#/games/${mode}`);
      const host = page.getByRole('region', { name: 'Rush' });
      await hostMounted(host);
      const game = host.frameLocator('iframe');
      await expect(game.getByRole('heading', { name })).toBeVisible();
      await expect(game.locator('#stage')).toHaveAttribute('data-state', 'menu');
      // Back to all the modes from there.
      await game.getByRole('button', { name: '← Wszystkie tryby Rush' }).click();
      await expect(game.locator('.mode')).toHaveCount(4);
    }
    expect(problems).toEqual([]);
  });
});

test.describe('Wave Rush', () => {
  test.describe('on a touch phone held upright', () => {
    test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

    test('skins (the last one locked) survive a reload; a run flies sections, a crash starts again at sector 1, Zakończ records the time', async ({ page, account }) => {
      test.setTimeout(90000);
      const problems = await watchProblems(page);
      await page.clock.install();
      const { host, game } = await playFromList(page, account, 'Wave Rush');
      // Better sideways: the host says so, and the game still plays upright.
      await expect(host.getByRole('note')).toBeVisible();
      const stage = game.locator('#stage');
      await expect(stage).toHaveAttribute('data-state', 'menu');
      await expect(game.getByRole('heading', { name: 'Wave Rush' })).toBeVisible();
      await expect(game.getByText('Wygodniej w poziomie')).toBeVisible(); // ?lang=pl from the host

      // Skins: pick one; the last is locked and cannot be picked.
      await game.getByRole('button', { name: 'Skórki' }).tap();
      const skins = game.locator('#skin-list');
      await expect(skins.getByRole('button')).toHaveCount(10);
      await expect(skins.getByRole('button', { name: /Klasyk/ })).toHaveAttribute('aria-pressed', 'true');
      const locked = skins.getByRole('button', { name: /Korona Demona/ });
      await expect(locked).toBeDisabled();
      await expect(locked).toContainText('Zablokowana');
      await locked.tap({ force: true });
      await expect(locked).toHaveAttribute('aria-pressed', 'false');
      await skins.getByRole('button', { name: /Turkus/ }).tap();
      await expect(skins.getByRole('button', { name: /Turkus/ })).toHaveAttribute('aria-pressed', 'true');
      expect(await page.evaluate(() => localStorage.getItem('lifexp-waverush-skin'))).toBe('"teal"');
      await reloadRush(page, game);
      await game.getByRole('button', { name: 'Skórki' }).tap();
      await expect(skins.getByRole('button', { name: /Turkus/ })).toHaveAttribute('aria-pressed', 'true');
      await game.getByRole('button', { name: 'Gotowe' }).tap();

      // A run from the start: the solver's path for the seed (?autopilot=2, test only) flies
      // sections 1 and 2 and lets go at the start of section 3.
      await reopenFrameWith(page, host, 'seed=7&autopilot=2');
      await game.getByRole('button', { name: 'Graj', exact: true }).tap();
      await expect(stage).toHaveAttribute('data-state', 'ready');
      await stage.tap();
      await expect(stage).toHaveAttribute('data-state', 'playing');
      await expect.poll(async () => (await waveState(game)).section, { timeout: 40000 }).toBeGreaterThanOrEqual(3);
      expect(await waveState(game)).toMatchObject({ sector: 1, attempt: 1 });

      // Hands off: the wave crashes, the result says where, and a tap starts again at sector 1.
      await expect(stage).toHaveAttribute('data-state', 'dead', { timeout: 10000 });
      const dead = game.getByRole('region', { name: 'Rozbity!' });
      await expect(dead).toContainText('Sektor 1, sekcja 3');
      await expect(dead.getByText('Nowy rekord!')).toBeVisible();
      const best = JSON.parse(await page.evaluate(() => localStorage.getItem('lifexp-waverush-best')));
      expect(best).toMatchObject({ sector: 1 });
      expect(best.section).toBeGreaterThanOrEqual(3);
      await page.waitForTimeout(600);
      await stage.tap();
      await expect.poll(async () => (await waveState(game)).attempt).toBe(2);
      expect(await waveState(game)).toMatchObject({ sector: 1, section: 1 });

      await endAndExpectSession(page, account, 'Rush');
      expect(problems).toEqual([]);
    });
  });

  test('sideways 800×360: the full height, a jump to sector 2, a crash goes back to sector 2’s start (its checkpoint) and in Insane to sector 1; Praktyka goes back to the sector’s checkpoint', async ({ page, account }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Wave Rush');
    await expect(host.getByRole('note')).toBeHidden();
    await host.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const frameBox = await host.locator('iframe').boundingBox();
    expect(frameBox.height).toBe(360);
    const stage = game.locator('#stage');
    const stageBox = await stage.boundingBox();
    expect(Math.abs(stageBox.height - frameBox.height)).toBeLessThan(2);

    // Normal mode, jumped (test only) into sector 2: sector 2 keeps a checkpoint at its
    // start, so a crash starts sector 2 again (the same run), not sector 1.
    await reopenFrameWith(page, host, 'seed=11&sector=2&section=3');
    await game.getByRole('button', { name: 'Graj', exact: true }).click();
    await host.locator('iframe').focus();
    await page.keyboard.down('Space');
    await page.keyboard.up('Space');
    await expect(stage).toHaveAttribute('data-state', 'playing');
    expect((await waveState(game)).sector).toBe(2);
    const sectorStart = Number(await stage.getAttribute('data-debug-sector-start'));
    const order = await stage.getAttribute('data-debug-order');
    await expect(stage).toHaveAttribute('data-state', 'dead', { timeout: 10000 });
    await expect(game.getByText('Stuknij, żeby zacząć ten sektor od nowa')).toBeVisible();
    await page.waitForTimeout(600);
    await page.keyboard.press('Space');
    await expect.poll(async () => (await waveState(game)).attempt).toBe(2);
    const back = await waveState(game);
    expect(back.x).toBeLessThan(sectorStart + 0.5);
    expect(back.x).toBeGreaterThan(sectorStart - 3);
    expect(await stage.getAttribute('data-debug-order')).toBe(order);
    await expect.poll(async () => (await waveState(game)).sector).toBe(2);
    // Sector 5 (Insane) keeps none: a crash there starts the whole run again.
    await openWaveWith(page, host, 'seed=11&sector=5&section=2');
    await game.getByRole('button', { name: 'Graj', exact: true }).click();
    await host.locator('iframe').focus();
    await page.keyboard.press('Space');
    await expect(stage).toHaveAttribute('data-state', 'dead', { timeout: 10000 });
    await expect(game.getByText('Stuknij, żeby zacząć od nowa')).toBeVisible();
    await page.waitForTimeout(600);
    await page.keyboard.press('Space');
    await expect.poll(async () => (await waveState(game)).attempt).toBe(2);
    expect(await waveState(game)).toMatchObject({ sector: 1, section: 1 });
    // The jumped run kept no record (only the new run from the start may, once it gets anywhere).
    const kept = await page.evaluate(() => localStorage.getItem('lifexp-waverush-best'));
    expect(kept === null || JSON.parse(kept).sector === 1).toBe(true);

    // Praktyka from sector 2, section 3: the pilot flies that section, lets go in section 4,
    // the wave crashes and comes back by itself at sector 2's start.
    await openWaveWith(page, host, 'seed=12&sector=2&section=3&autopilot=1');
    await game.getByRole('button', { name: 'Praktyka', exact: true }).click();
    await stage.click();
    await expect(stage).toHaveAttribute('data-state', 'playing');
    await expect(game.locator('.hud__practice')).toBeVisible();
    const start = await waveState(game);
    await expect.poll(async () => (await waveState(game)).section, { timeout: 30000 }).toBeGreaterThanOrEqual(4);
    await expect(stage).toHaveAttribute('data-state', 'dead', { timeout: 10000 });
    const crashedAt = Date.now();
    expect((await waveState(game)).section).toBe(4);
    // Practice shows no result card and needs no tap: the wave is back by itself in about
    // half a second (stage q-rush; the margin is for a slow CI machine).
    await expect(game.getByText('Stuknij, żeby wrócić do punktu kontrolnego')).toBeHidden();
    await expect.poll(async () => (await waveState(game)).attempt, { timeout: 3000 }).toBe(2);
    expect(Date.now() - crashedAt).toBeLessThan(2000);
    const after = await waveState(game);
    expect(after.checkpoint).toBe(start.checkpoint);
    expect(after.x).toBeLessThan(start.checkpoint + 2);
    expect(after.x).toBeLessThan(start.x);
    await expect.poll(async () => (await waveState(game)).sector).toBe(2);
    expect((await waveState(game)).section).toBeLessThanOrEqual(2);
    // Practice keeps no record.
    expect(await page.evaluate(() => localStorage.getItem('lifexp-waverush-best'))).toBe(kept);
    expect(problems).toEqual([]);
  });
});

// ── Wave Rush w-2: sectors 4–6, the Demon, the achievement and the finale ──

test.describe('Wave Rush w-2', () => {
  test('sideways 800×360: the Demon tiers by test jump, a gravity flip and a mini stretch, and the finale’s ship flown by the pilot', async ({ page, account }) => {
    test.setTimeout(150000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Wave Rush');
    const stage = game.locator('#stage');

    // Each Demon tier starts at its own speed and look, named in the HUD.
    for (const [section, tier, name] of [[1, 'easyDemon', 'Easy Demon'], [11, 'hardDemon', 'Hard Demon'], [16, 'insaneDemon', 'Insane Demon'], [26, 'extremeDemon', 'Extreme Demon']]) {
      await openWaveWith(page, host, `seed=8&sector=6&section=${section}&autopilot=1`);
      await flyFrom(game, 'Graj');
      await expect.poll(async () => (await waveState(game)).section).toBe(section);
      expect(await waveState(game)).toMatchObject({ sector: 6, tier });
      await expect(game.locator('#hud-sector')).toContainText(`Sektor 6: ${name}`);
    }

    // Sector 4 flown by the solver's path: a gravity flip and the mini stretch on the way.
    const frame = await openWaveWith(page, host, 'seed=12&sector=4&section=1&autopilot=10');
    await recordStates(frame);
    await flyFrom(game, 'Graj');
    await expect.poll(() => game.locator('html').getAttribute('data-seen'), { timeout: 60000 }).toMatch(/^(?=.*flipped)(?=.*mini)/);
    expect((await waveState(game)).sector).toBe(4);

    // The finale (unlocked here directly): its first ship stretch, flown by the pilot.
    await page.evaluate(() => localStorage.setItem('lifexp-waverush-progress', JSON.stringify({ demonComplete: true })));
    const finale = await openWaveWith(page, host, 'seed=1&finale=2&autopilot=2');
    await recordStates(finale);
    await expect(game.getByRole('button', { name: 'Zagraj finał' })).toBeEnabled();
    await flyFrom(game, 'Zagraj finał');
    expect(await waveState(game)).toMatchObject({ level: 'finale' });
    await expect.poll(async () => (await waveState(game)).section, { timeout: 30000 }).toBeGreaterThanOrEqual(3);
    expect(await game.locator('html').getAttribute('data-seen')).toContain('ship');
    await expect(game.locator('#hud-sector')).toContainText('Ostatnia Fala');
    // Hands off: the crash starts the finale again from its first stretch.
    await expect(stage).toHaveAttribute('data-state', 'dead', { timeout: 15000 });
    await page.waitForTimeout(600);
    await stage.click();
    await expect.poll(async () => (await waveState(game)).attempt).toBe(2);
    expect(await waveState(game)).toMatchObject({ level: 'finale', section: 1 });
    expect(problems).toEqual([]);
  });

  test.describe('on a touch phone held upright', () => {
    test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

    test('finishing the Demon: the achievement, the last skin and the finale unlock', async ({ page, account }) => {
      test.setTimeout(90000);
      const problems = await watchProblems(page);
      const { host, game } = await playFromList(page, account, 'Wave Rush');
      // Locked before: the last skin and the finale.
      await expect(game.getByRole('button', { name: 'Zagraj finał' })).toBeDisabled();
      await expect(game.getByText('Finał odblokujesz, kończąc cały sektor Demon.')).toBeVisible();

      // The last Demon section, flown by the solver's path (test jump: counts only with ?seed).
      await openWaveWith(page, host, 'seed=8&sector=6&section=30&autopilot=3');
      await game.getByRole('button', { name: 'Graj', exact: true }).tap();
      await game.locator('#stage').tap();
      const achievement = game.getByRole('region', { name: 'Pogromca Demona' });
      await expect(achievement).toBeVisible({ timeout: 30000 });
      await expect(achievement).toContainText('Osiągnięcie odblokowane');
      await expect(achievement).toContainText('Nowa skórka: Korona Demona');
      await expect(achievement).toContainText('Odblokowany poziom finałowy: Ostatnia Fala');
      expect(JSON.parse(await page.evaluate(() => localStorage.getItem('lifexp-waverush-progress')))).toMatchObject({ demonComplete: true });
      await achievement.getByRole('button', { name: 'Dalej' }).tap();
      const finished = game.getByRole('region', { name: 'Trasa ukończona!' });
      await expect(finished).toBeVisible();
      await finished.getByRole('button', { name: 'Menu' }).tap();

      // Unlocked now: the finale, and the last skin can be worn.
      await expect(game.getByRole('button', { name: 'Zagraj finał' })).toBeEnabled();
      await game.getByRole('button', { name: 'Skórki' }).tap();
      const crown = game.locator('#skin-list').getByRole('button', { name: /Korona Demona/ });
      await expect(crown).toBeEnabled();
      await crown.tap();
      await expect(crown).toHaveAttribute('aria-pressed', 'true');
      await reloadRush(page, game);
      await game.getByRole('button', { name: 'Skórki' }).tap();
      await expect(game.locator('#skin-list').getByRole('button', { name: /Korona Demona/ })).toHaveAttribute('aria-pressed', 'true');
      expect(problems).toEqual([]);
    });
  });
});

// ── Ship Rush (stage s-1): Wave Rush's sibling for the ship, on the same engine ──

test.describe('Ship Rush', () => {
  test.describe('on a touch phone held upright', () => {
    test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

    test('skins (the last one locked) survive a reload; the pilot flies sections, a crash starts again at sector 1, Zakończ records the time', async ({ page, account }) => {
      test.setTimeout(90000);
      const problems = await watchProblems(page);
      await page.clock.install();
      const { host, game } = await playFromList(page, account, 'Ship Rush');
      await expect(host.getByRole('note')).toBeVisible();
      const stage = game.locator('#stage');
      await expect(stage).toHaveAttribute('data-state', 'menu');
      await expect(game.getByRole('heading', { name: 'Ship Rush' })).toBeVisible();
      await expect(game.getByText('Przytrzymaj — statek się wznosi.')).toBeVisible();
      // The finale is there, locked until the Demon is finished.
      await expect(game.getByRole('button', { name: 'Zagraj finał' })).toBeDisabled();
      await expect(game.getByText('Finał odblokujesz, kończąc cały sektor Demon.')).toBeVisible();

      await game.getByRole('button', { name: 'Skórki' }).tap();
      const skins = game.locator('#skin-list');
      await expect(skins.getByRole('button')).toHaveCount(10);
      await expect(skins.getByRole('button', { name: /Jaskółka/ })).toHaveAttribute('aria-pressed', 'true');
      const locked = skins.getByRole('button', { name: /Korona Pustki/ });
      await expect(locked).toBeDisabled();
      await expect(locked).toContainText('Zablokowana');
      await skins.getByRole('button', { name: /Manta/ }).tap();
      await expect(skins.getByRole('button', { name: /Manta/ })).toHaveAttribute('aria-pressed', 'true');
      expect(await page.evaluate(() => localStorage.getItem('lifexp-shiprush-skin'))).toBe('"manta"');
      await reloadRush(page, game);
      await game.getByRole('button', { name: 'Skórki' }).tap();
      await expect(skins.getByRole('button', { name: /Manta/ })).toHaveAttribute('aria-pressed', 'true');
      await game.getByRole('button', { name: 'Gotowe' }).tap();

      // The validator's path for the seed (?autopilot=2, test only) flies sections 1 and 2
      // as the ship and lets go at the start of section 3.
      await reopenFrameWith(page, host, 'seed=7&autopilot=2');
      await game.getByRole('button', { name: 'Graj', exact: true }).tap();
      await expect(stage).toHaveAttribute('data-state', 'ready');
      await stage.tap();
      await expect(stage).toHaveAttribute('data-state', 'playing');
      expect((await waveState(game)).ship).toBe(true);
      await expect.poll(async () => (await waveState(game)).section, { timeout: 40000 }).toBeGreaterThanOrEqual(3);
      expect(await waveState(game)).toMatchObject({ sector: 1, attempt: 1, tier: 'easy' });

      // Hands off: the ship sinks onto whatever is below and crashes; a tap starts again.
      await expect(stage).toHaveAttribute('data-state', 'dead', { timeout: 15000 });
      const dead = game.getByRole('region', { name: 'Rozbity!' });
      await expect(dead).toContainText('Sektor 1, sekcja');
      await expect(dead.getByText('Nowy rekord!')).toBeVisible();
      const best = JSON.parse(await page.evaluate(() => localStorage.getItem('lifexp-shiprush-best')));
      expect(best).toMatchObject({ sector: 1 });
      expect(best.section).toBeGreaterThanOrEqual(3);
      await page.waitForTimeout(600);
      await stage.tap();
      await expect.poll(async () => (await waveState(game)).attempt).toBe(2);
      expect(await waveState(game)).toMatchObject({ sector: 1, section: 1 });

      await endAndExpectSession(page, account, 'Rush');
      expect(problems).toEqual([]);
    });
  });

  test('sideways 800×360: the full height; sector 3 by the pilot through its gravity flip; Praktyka goes back to the sector’s checkpoint', async ({ page, account }) => {
    test.setTimeout(150000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Ship Rush');
    await expect(host.getByRole('note')).toBeHidden();
    await host.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const frameBox = await host.locator('iframe').boundingBox();
    expect(frameBox.height).toBe(360);
    const stage = game.locator('#stage');

    // Sector 3 flown by the validator's path: the gravity flip and the way back.
    const frame = await openWaveWith(page, host, 'seed=5&sector=3&section=1&autopilot=15');
    await recordStates(frame);
    await flyFrom(game, 'Graj');
    await expect.poll(async () => (await waveState(game)).sector).toBe(3);
    expect(await waveState(game)).toMatchObject({ tier: 'hard', ship: true });
    await expect(game.locator('#hud-sector')).toContainText('Sektor 3: Trudny');
    await expect.poll(() => game.locator('html').getAttribute('data-seen'), { timeout: 90000 }).toContain('flipped');
    await expect.poll(async () => (await waveState(game)).gravity, { timeout: 60000 }).toBe(1);
    expect((await waveState(game)).state).toBe('playing');

    // Praktyka from sector 2, section 3: the pilot flies it and lets go; after the crash a
    // moment later the ship is back at sector 2's start, and practice keeps no record.
    const kept = await page.evaluate(() => localStorage.getItem('lifexp-shiprush-best'));
    await openWaveWith(page, host, 'seed=12&sector=2&section=3&autopilot=1');
    await flyFrom(game, 'Praktyka');
    await expect(game.locator('.hud__practice')).toBeVisible();
    const start = await waveState(game);
    await expect.poll(async () => (await waveState(game)).section, { timeout: 30000 }).toBeGreaterThanOrEqual(4);
    await expect(stage).toHaveAttribute('data-state', 'dead', { timeout: 20000 });
    // Practice shows no result card and needs no tap: the vehicle is back by itself.
    await expect(game.getByText('Stuknij, żeby wrócić do punktu kontrolnego')).toBeHidden();
    await expect.poll(async () => (await waveState(game)).attempt, { timeout: 3000 }).toBe(2);
    const after = await waveState(game);
    expect(after.checkpoint).toBe(start.checkpoint);
    expect(after.x).toBeLessThan(start.x);
    expect(await page.evaluate(() => localStorage.getItem('lifexp-shiprush-best'))).toBe(kept);
    expect(problems).toEqual([]);
  });
});

// ── Ship Rush s-2: sectors 4–6, the Demon, the achievement and the finale ──

test.describe('Ship Rush s-2', () => {
  test('sideways 800×360: sectors 4 and 5 by the pilot — gravity flips and a mini stretch at their speeds and looks', async ({ page, account }) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Ship Rush');
    for (const [sector, tier, name] of [[4, 'harder', 'Trudniejszy'], [5, 'insane', 'Insane']]) {
      const frame = await openWaveWith(page, host, `seed=12&sector=${sector}&section=1&autopilot=10`);
      await recordStates(frame);
      await flyFrom(game, 'Graj');
      await expect.poll(async () => (await waveState(game)).sector).toBe(sector);
      expect(await waveState(game)).toMatchObject({ tier, ship: true });
      await expect(game.locator('#hud-sector')).toContainText(`Sektor ${sector}: ${name}`);
      await expect.poll(() => game.locator('html').getAttribute('data-seen'), { timeout: 90000 }).toMatch(/^(?=.*flipped)(?=.*mini)/);
      expect((await waveState(game)).state).toBe('playing');
    }
    expect(problems).toEqual([]);
  });

  test('sideways 800×360: the Demon tiers by test jump, each at its own speed and look, named in the HUD', async ({ page, account }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Ship Rush');
    for (const [section, tier, name] of [[1, 'easyDemon', 'Easy Demon'], [11, 'hardDemon', 'Hard Demon'], [16, 'insaneDemon', 'Insane Demon'], [26, 'extremeDemon', 'Extreme Demon']]) {
      await openWaveWith(page, host, `seed=8&sector=6&section=${section}&autopilot=1`);
      await flyFrom(game, 'Graj');
      await expect.poll(async () => (await waveState(game)).section).toBe(section);
      expect(await waveState(game)).toMatchObject({ sector: 6, tier, ship: true });
      await expect(game.locator('#hud-sector')).toContainText(`Sektor 6: ${name}`);
    }
    expect(problems).toEqual([]);
  });

  test.describe('on a touch phone held upright', () => {
    test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

    test('finishing the Demon: the achievement, the last hull and the finale unlock', async ({ page, account }) => {
      test.setTimeout(90000);
      const problems = await watchProblems(page);
      const { host, game } = await playFromList(page, account, 'Ship Rush');
      await game.getByRole('button', { name: 'Skórki' }).tap();
      await expect(game.locator('#skin-list').getByRole('button', { name: /Korona Pustki/ })).toBeDisabled();
      await game.getByRole('button', { name: 'Gotowe' }).tap();

      // The last Demon section, flown by the validator's path (test jump: counts only with ?seed).
      await openWaveWith(page, host, 'seed=8&sector=6&section=30&autopilot=3');
      await game.getByRole('button', { name: 'Graj', exact: true }).tap();
      await game.locator('#stage').tap();
      const achievement = game.getByRole('region', { name: 'Pogromca Demona' });
      await expect(achievement).toBeVisible({ timeout: 40000 });
      await expect(achievement).toContainText('Osiągnięcie odblokowane');
      await expect(achievement).toContainText('Nowa skórka: Korona Pustki');
      await expect(achievement).toContainText('Odblokowany poziom finałowy: Horyzont Zdarzeń');
      expect(JSON.parse(await page.evaluate(() => localStorage.getItem('lifexp-shiprush-progress')))).toMatchObject({ demonComplete: true });
      await achievement.getByRole('button', { name: 'Dalej' }).tap();
      const finished = game.getByRole('region', { name: 'Trasa ukończona!' });
      await expect(finished).toBeVisible();
      await finished.getByRole('button', { name: 'Menu' }).tap();
      await expect(game.getByRole('button', { name: 'Zagraj finał' })).toBeEnabled();

      await game.getByRole('button', { name: 'Skórki' }).tap();
      const crown = game.locator('#skin-list').getByRole('button', { name: /Korona Pustki/ });
      await expect(crown).toBeEnabled();
      await crown.tap();
      await expect(crown).toHaveAttribute('aria-pressed', 'true');
      await reloadRush(page, game);
      await game.getByRole('button', { name: 'Skórki' }).tap();
      await expect(game.locator('#skin-list').getByRole('button', { name: /Korona Pustki/ })).toHaveAttribute('aria-pressed', 'true');
      expect(problems).toEqual([]);
    });
  });

  test('sideways 800×360: the finale — a ship stretch and a wave stretch flown by the pilot, its own name, a crash back to its start', async ({ page, account }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Ship Rush');
    const stage = game.locator('#stage');
    await page.evaluate(() => localStorage.setItem('lifexp-shiprush-progress', JSON.stringify({ demonComplete: true })));
    await openWaveWith(page, host, 'seed=1&finale=2&autopilot=2');
    await expect(game.getByRole('button', { name: 'Zagraj finał' })).toBeEnabled();
    await flyFrom(game, 'Zagraj finał');
    expect(await waveState(game)).toMatchObject({ level: 'finale', ship: true });
    await expect(game.locator('#hud-sector')).toContainText('Horyzont Zdarzeń');
    // Stretch 3 is the wave: the pilot flies it as the wave.
    await expect.poll(async () => (await waveState(game)).ship, { timeout: 30000 }).toBe(false);
    await expect(game.getByText('Fala: trzymaj — w górę, puść — w dół')).toBeVisible();
    await expect.poll(async () => (await waveState(game)).section, { timeout: 30000 }).toBeGreaterThanOrEqual(4);
    // Hands off: the crash starts the finale again from its first stretch.
    await expect(stage).toHaveAttribute('data-state', 'dead', { timeout: 20000 });
    await page.waitForTimeout(600);
    await stage.click();
    await expect.poll(async () => (await waveState(game)).attempt).toBe(2);
    expect(await waveState(game)).toMatchObject({ level: 'finale', section: 1, ship: true });
    expect(problems).toEqual([]);
  });
});

// ── Flip Rush (stage f-1): the ball and the spider in turns, on the same engine ──

test.describe('Flip Rush', () => {
  test.describe('on a touch phone held upright', () => {
    test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

    test('skins (the last one locked) survive a reload; the pilot plays the ball and the spider through a portal, a crash starts again at sector 1, Zakończ records the time', async ({ page, account }) => {
      test.setTimeout(90000);
      const problems = await watchProblems(page);
      await page.clock.install();
      const { host, game } = await playFromList(page, account, 'Flip Rush');
      await expect(host.getByRole('note')).toBeVisible();
      const stage = game.locator('#stage');
      await expect(stage).toHaveAttribute('data-state', 'menu');
      await expect(game.getByRole('heading', { name: 'Flip Rush' })).toBeVisible();
      await expect(game.getByText('Stuknij — grawitacja się odwraca.')).toBeVisible();
      // The finale is there, locked until the Demon is finished (stage f-2).
      await expect(game.getByRole('button', { name: 'Zagraj finał' })).toBeDisabled();

      await game.getByRole('button', { name: 'Skórki' }).tap();
      const skins = game.locator('#skin-list');
      await expect(skins.getByRole('button')).toHaveCount(10);
      await expect(skins.getByRole('button', { name: /Zębatka/ })).toHaveAttribute('aria-pressed', 'true');
      const locked = skins.getByRole('button', { name: /Korona Maszyn/ });
      await expect(locked).toBeDisabled();
      await expect(locked).toContainText('Zablokowana');
      await skins.getByRole('button', { name: /Iskra/ }).tap();
      await expect(skins.getByRole('button', { name: /Iskra/ })).toHaveAttribute('aria-pressed', 'true');
      expect(await page.evaluate(() => localStorage.getItem('lifexp-fliprush-skin'))).toBe('"spark"');
      await reloadRush(page, game);
      await game.getByRole('button', { name: 'Skórki' }).tap();
      await expect(skins.getByRole('button', { name: /Iskra/ })).toHaveAttribute('aria-pressed', 'true');
      await game.getByRole('button', { name: 'Gotowe' }).tap();

      // The validator's path for the seed (?autopilot=3, test only) plays sections 1–3,
      // through at least one vehicle portal, and lets go at the start of section 4.
      const frame = await openWaveWith(page, host, 'seed=3&autopilot=3');
      await recordStates(frame);
      await game.getByRole('button', { name: 'Graj', exact: true }).tap();
      await expect(stage).toHaveAttribute('data-state', 'ready');
      await stage.tap();
      await expect(stage).toHaveAttribute('data-state', 'playing');
      await expect.poll(async () => (await waveState(game)).section, { timeout: 40000 }).toBeGreaterThanOrEqual(4);
      expect(await waveState(game)).toMatchObject({ sector: 1, attempt: 1, tier: 'easy' });
      const seen = await game.locator('html').getAttribute('data-seen');
      expect(seen).toContain('ball');
      expect(seen).toContain('spider');

      // Hands off: the vehicle runs into the next hazard; a tap starts again.
      await expect(stage).toHaveAttribute('data-state', 'dead', { timeout: 15000 });
      const dead = game.getByRole('region', { name: 'Rozbity!' });
      await expect(dead).toContainText('Sektor 1, sekcja');
      await expect(dead.getByText('Nowy rekord!')).toBeVisible();
      const best = JSON.parse(await page.evaluate(() => localStorage.getItem('lifexp-fliprush-best')));
      expect(best).toMatchObject({ sector: 1 });
      expect(best.section).toBeGreaterThanOrEqual(4);
      await page.waitForTimeout(600);
      await stage.tap();
      await expect.poll(async () => (await waveState(game)).attempt).toBe(2);
      expect(await waveState(game)).toMatchObject({ sector: 1, section: 1 });

      await endAndExpectSession(page, account, 'Rush');
      expect(problems).toEqual([]);
    });
  });

  test('sideways 800×360: the full height; sector 3 by the pilot through its gravity flip and vehicle changes; Praktyka goes back to the sector’s checkpoint', async ({ page, account }) => {
    test.setTimeout(150000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Flip Rush');
    await expect(host.getByRole('note')).toBeHidden();
    await host.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const frameBox = await host.locator('iframe').boundingBox();
    expect(frameBox.height).toBe(360);
    const stage = game.locator('#stage');

    // Sector 3 played by the validator's path: a vehicle change at nearly every joint, the
    // gravity portal and the way back.
    const frame = await openWaveWith(page, host, 'seed=5&sector=3&section=1&autopilot=15');
    await recordStates(frame);
    await flyFrom(game, 'Graj');
    await expect.poll(async () => (await waveState(game)).sector).toBe(3);
    expect(await waveState(game)).toMatchObject({ tier: 'hard' });
    await expect(game.locator('#hud-sector')).toContainText('Sektor 3: Trudny');
    // Every tap flips the vehicle's gravity here, so the portals are followed by place: the
    // pilot passes the gravity portal back (the last one in sector 3) still playing.
    const portals = await stage.evaluate((el) => el.dataset.debugPortals.split(','));
    const back = portals.map((p) => p.split(':')).filter(([kind, , on]) => kind === 'gravity' && on === 'off').map(([, x]) => Number(x));
    expect(back.length).toBeGreaterThan(0);
    // Sector 3's way back is the run's first one (later sectors have their own).
    await expect.poll(async () => (await waveState(game)).x, { timeout: 90000 }).toBeGreaterThan(Math.min(...back) + 5);
    const seen = await game.locator('html').getAttribute('data-seen');
    expect(seen).toContain('ball');
    expect(seen).toContain('spider');
    expect((await waveState(game)).state).toBe('playing');

    // Praktyka from sector 2, section 3: the pilot plays it and lets go; after the crash a
    // moment later the vehicle is back at sector 2's start, and practice keeps no record.
    const kept = await page.evaluate(() => localStorage.getItem('lifexp-fliprush-best'));
    await openWaveWith(page, host, 'seed=12&sector=2&section=3&autopilot=1');
    await flyFrom(game, 'Praktyka');
    await expect(game.locator('.hud__practice')).toBeVisible();
    const start = await waveState(game);
    await expect.poll(async () => (await waveState(game)).section, { timeout: 30000 }).toBeGreaterThanOrEqual(4);
    await expect(stage).toHaveAttribute('data-state', 'dead', { timeout: 20000 });
    // Practice shows no result card and needs no tap: the vehicle is back by itself.
    await expect(game.getByText('Stuknij, żeby wrócić do punktu kontrolnego')).toBeHidden();
    await expect.poll(async () => (await waveState(game)).attempt, { timeout: 3000 }).toBe(2);
    const after = await waveState(game);
    expect(after.checkpoint).toBe(start.checkpoint);
    expect(after.x).toBeLessThan(start.x);
    expect(await page.evaluate(() => localStorage.getItem('lifexp-fliprush-best'))).toBe(kept);
    expect(problems).toEqual([]);
  });
});

// ── Flip Rush hotfix: a plain run, no pilot and no jump (the seed only fixes the shuffle) ──

test.describe('Flip Rush, a plain run', () => {
  test('sideways 800×360: the first portal into a spider section makes the spider, says so (pl, en), and the track fits the vehicle', async ({ page, account }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Flip Rush');
    const stage = game.locator('#stage');

    for (const lang of ['pl', 'en']) {
      // A shuffle whose sector 1 opens with a spider section: its portal stands in the very
      // first joint, reached with no input at all.
      let seed = 0;
      for (let k = 1; k <= 40 && !seed; k++) {
        const query = `lang=${lang}&seed=${k}`;
        await host.locator('iframe').evaluate((frame, q) => { frame.src = `${(frame.contentWindow?.location.href ?? frame.src).split('?')[0]}?${q}`; }, query);
        await expect.poll(() => page.frames().some((f) => f.url().endsWith(`?${query}`))).toBe(true);
        const frame = page.frames().find((f) => f.url().endsWith(`?${query}`));
        await expect(frame.locator('#stage')).toHaveAttribute('data-debug-order', /\d/);
        const first = Number((await frame.locator('#stage').getAttribute('data-debug-order')).split('|')[0].split('.')[0]);
        if ([2, 4, 6, 8].includes(first)) seed = k;
      }
      expect(seed).toBeGreaterThan(0);
      // Hands off, the spider crashes some cells past the portal; a slow runner's poll could
      // first look after that. So the frame itself notes the first drawn frame past x 1.5.
      const played = page.frames().find((f) => f.url().endsWith(`?lang=${lang}&seed=${seed}`));
      await notePast(played, 1.5);
      await game.locator('#play').click();
      await expect(stage).toHaveAttribute('data-state', 'ready');
      await stage.click();
      await expect.poll(() => played.evaluate(() => window.__past), { timeout: 10000 }).toBeTruthy();
      const w = await played.evaluate(() => window.__past);
      expect(w.state).toBe('playing');
      expect(w.pieceMode).toBe('spider');
      expect(w.mode).toBe('spider');
      const toast = game.locator('.toast');
      await expect(toast).toContainText(lang === 'pl' ? 'Pająk' : 'Spider');
      await expect(toast).not.toContainText(lang === 'pl' ? 'Fala' : 'Wave');
    }
    expect(problems).toEqual([]);
  });
});

// ── Flip Rush f-2: orbs and pads, by the pilot ──

test.describe('Flip Rush f-2', () => {
  test('sideways 800×360: the pilot fires a pad in sector 1 and an orb chain in sector 2', async ({ page, account }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Flip Rush');
    await host.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const stage = game.locator('#stage');

    // Where the seed puts r1-09 (pads) and r2-15 (a pad onto a chain of jump orbs).
    await openWaveWith(page, host, 'seed=3');
    await flyFrom(game, 'Graj');
    const order = (await stage.evaluate((el) => el.dataset.debugOrder)).split('|').map((s) => s.split('.').map(Number));
    const padPlace = order[0].indexOf(9) + 1;
    const orbPlace = order[1].indexOf(15) + 1;

    for (const [sector, place, kind] of [[1, padPlace, 'pad'], [2, orbPlace, 'ring']]) {
      const frame = await openWaveWith(page, host, `seed=3&sector=${sector}&section=${place}&autopilot=1`);
      await recordStates(frame);
      await flyFrom(game, 'Graj');
      await expect.poll(() => game.locator('html').getAttribute('data-seen'), { timeout: 20000 }).toContain(kind);
      expect(await waveState(game)).toMatchObject({ sector, section: place, state: 'playing' });
      // And on into the next section (or sector), still playing.
      await expect.poll(async () => { const w = await waveState(game); return (w.sector - sector) * 100 + w.section; }, { timeout: 20000 }).toBeGreaterThan(place);
      expect((await waveState(game)).state).toBe('playing');
    }
    expect(problems).toEqual([]);
  });
});

// ── Flip Rush f-2: sectors 4–6, the Demon, the achievement and the finale ──

test.describe('Flip Rush f-2, sectors 4–6 and the finale', () => {
  test('sideways 800×360: sectors 4 and 5 by the pilot — a gravity flip and a mini stretch at their speeds and looks', async ({ page, account }) => {
    test.setTimeout(240000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Flip Rush');
    for (const [sector, tier, name] of [[4, 'harder', 'Trudniejszy'], [5, 'insane', 'Insane']]) {
      const frame = await openWaveWith(page, host, `seed=12&sector=${sector}&section=1&autopilot=10`);
      await recordStates(frame);
      await flyFrom(game, 'Graj');
      await expect.poll(async () => (await waveState(game)).sector).toBe(sector);
      expect(await waveState(game)).toMatchObject({ tier });
      await expect(game.locator('#hud-sector')).toContainText(`Sektor ${sector}: ${name}`);
      // The mini portal pair is the sector's only one; the pilot plays on through it.
      await expect.poll(() => game.locator('html').getAttribute('data-seen'), { timeout: 120000 }).toMatch(/^(?=.*mini)(?=.*ball)(?=.*spider)/);
      expect((await waveState(game)).state).toBe('playing');
    }
    expect(problems).toEqual([]);
  });

  test('sideways 800×360: the Demon tiers by test jump, each at its own speed and look, named in the HUD', async ({ page, account }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Flip Rush');
    for (const [section, tier, name] of [[1, 'easyDemon', 'Easy Demon'], [11, 'hardDemon', 'Hard Demon'], [16, 'insaneDemon', 'Insane Demon'], [26, 'extremeDemon', 'Extreme Demon']]) {
      await openWaveWith(page, host, `seed=8&sector=6&section=${section}&autopilot=1`);
      await flyFrom(game, 'Graj');
      await expect.poll(async () => (await waveState(game)).section).toBe(section);
      expect(await waveState(game)).toMatchObject({ sector: 6, tier });
      await expect(game.locator('#hud-sector')).toContainText(`Sektor 6: ${name}`);
    }
    expect(problems).toEqual([]);
  });

  test.describe('on a touch phone held upright', () => {
    test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

    test('finishing the Demon: the achievement, the last skin and the finale unlock', async ({ page, account }) => {
      test.setTimeout(90000);
      const problems = await watchProblems(page);
      const { host, game } = await playFromList(page, account, 'Flip Rush');
      await expect(game.getByRole('button', { name: 'Zagraj finał' })).toBeDisabled();
      await game.getByRole('button', { name: 'Skórki' }).tap();
      await expect(game.locator('#skin-list').getByRole('button', { name: /Korona Maszyn/ })).toBeDisabled();
      await game.getByRole('button', { name: 'Gotowe' }).tap();

      await openWaveWith(page, host, 'seed=8&sector=6&section=30&autopilot=3');
      await game.getByRole('button', { name: 'Graj', exact: true }).tap();
      await game.locator('#stage').tap();
      const achievement = game.getByRole('region', { name: 'Pogromca Demona' });
      await expect(achievement).toBeVisible({ timeout: 40000 });
      await expect(achievement).toContainText('Nowa skórka: Korona Maszyn');
      await expect(achievement).toContainText('Odblokowany poziom finałowy: Serce Fabryki');
      expect(JSON.parse(await page.evaluate(() => localStorage.getItem('lifexp-fliprush-progress')))).toMatchObject({ demonComplete: true });
      await achievement.getByRole('button', { name: 'Dalej' }).tap();
      await game.getByRole('region', { name: 'Trasa ukończona!' }).getByRole('button', { name: 'Menu' }).tap();
      await expect(game.getByRole('button', { name: 'Zagraj finał' })).toBeEnabled();
      await game.getByRole('button', { name: 'Skórki' }).tap();
      const crown = game.locator('#skin-list').getByRole('button', { name: /Korona Maszyn/ });
      await expect(crown).toBeEnabled();
      await crown.tap();
      await expect(crown).toHaveAttribute('aria-pressed', 'true');
      expect(problems).toEqual([]);
    });
  });

  test('sideways 800×360: the finale by the pilot — ball and spider, orbs and pads, its own name and record; practice back to the stretch', async ({ page, account }) => {
    test.setTimeout(150000);
    await page.setViewportSize({ width: 800, height: 360 });
    const problems = await watchProblems(page);
    const { host, game } = await playFromList(page, account, 'Flip Rush');
    const stage = game.locator('#stage');
    await page.evaluate(() => localStorage.setItem('lifexp-fliprush-progress', JSON.stringify({ demonComplete: true })));
    // The whole finale by the validator's path: its achievement and its own record.
    const frame = await openWaveWith(page, host, 'seed=1&autopilot=10');
    await recordStates(frame);
    await flyFrom(game, 'Zagraj finał');
    expect(await waveState(game)).toMatchObject({ level: 'finale' });
    await expect(game.locator('#hud-sector')).toContainText('Serce Fabryki');
    const achievement = game.getByRole('region', { name: 'Władca Fabryki' });
    await expect(achievement).toBeVisible({ timeout: 90000 });
    await expect(game.locator('html')).toHaveAttribute('data-seen', /^(?=.*ball)(?=.*spider)(?=.*ring)(?=.*pad)/);
    expect(JSON.parse(await page.evaluate(() => localStorage.getItem('lifexp-fliprush-finale-best')))).toMatchObject({ percent: 100 });
    await achievement.getByRole('button', { name: 'Dalej' }).click();
    await expect(game.getByRole('region', { name: 'Serce Fabryki za tobą!' })).toBeVisible();

    // Practice from stretch 3: the pilot plays it and lets go; the respawn goes back to the start
    // of the stretch it crashed in (a checkpoint every stretch), not the finale's start.
    await openWaveWith(page, host, 'seed=1&finale=3&autopilot=1');
    await flyFrom(game, 'Praktyka finału');
    await expect(game.locator('.hud__practice')).toBeVisible();
    await expect(stage).toHaveAttribute('data-state', 'dead', { timeout: 30000 });
    const crash = await waveState(game);
    expect(crash.section).toBeGreaterThanOrEqual(3);
    // No tap needed: practice respawns by itself.
    await expect.poll(async () => (await waveState(game)).attempt, { timeout: 3000 }).toBe(2);
    const after = await waveState(game);
    // (The vehicle restarts a little before the checkpoint, so it may show the stretch before.)
    expect(after.level).toBe('finale');
    expect(after.checkpoint).toBe(crash.checkpoint);
    expect(after.x).toBeLessThan(crash.x);
    expect(problems).toEqual([]);
  });
});

// ── Normal play's sector checkpoints (after f-2), Ship Rush and Flip Rush ──

test.describe('Sector checkpoints in normal play', () => {
  for (const [name, button] of [['Ship Rush', 'Graj'], ['Flip Rush', 'Graj'], ['Robot Rush', 'Graj']]) {
    test(`${name}, sideways 800×360: the pilot reaches sector 2 (a toast says so), a crash there starts sector 2 again; Demon starts the run again`, async ({ page, account }) => {
      test.setTimeout(120000);
      await page.setViewportSize({ width: 800, height: 360 });
      const problems = await watchProblems(page);
      const { host, game } = await playFromList(page, account, name);
      const stage = game.locator('#stage');
      // The validator's path plays sector 1's last section and lets go in sector 2.
      await openWaveWith(page, host, 'seed=9&sector=1&section=10&autopilot=1');
      await flyFrom(game, button);
      await expect.poll(async () => (await waveState(game)).sector, { timeout: 20000 }).toBe(2);
      await expect(game.locator('.toast')).toContainText('Punkt kontrolny');
      const sectorStart = Number(await stage.getAttribute('data-debug-sector-start'));
      expect(sectorStart).toBeGreaterThan(0);
      await expect(stage).toHaveAttribute('data-state', 'dead', { timeout: 20000 });
      await expect(game.getByText('Stuknij, żeby zacząć ten sektor od nowa')).toBeVisible();
      await page.waitForTimeout(600);
      await stage.click();
      await expect.poll(async () => (await waveState(game)).attempt).toBe(2);
      const back = await waveState(game);
      expect(back.x).toBeLessThan(sectorStart + 0.5);
      expect(back.x).toBeGreaterThan(sectorStart - 3);
      await expect.poll(async () => (await waveState(game)).sector).toBe(2);

      // The Demon keeps none.
      await openWaveWith(page, host, 'seed=9&sector=6&section=2');
      await flyFrom(game, button);
      await expect(stage).toHaveAttribute('data-state', 'dead', { timeout: 20000 });
      await expect(game.getByText('Stuknij, żeby zacząć od nowa')).toBeVisible();
      await page.waitForTimeout(600);
      await stage.click();
      await expect.poll(async () => (await waveState(game)).attempt).toBe(2);
      expect(await waveState(game)).toMatchObject({ sector: 1, section: 1 });
      expect(problems).toEqual([]);
    });
  }
});

// ── The Rush level editor (stages r-3 and r-4) ──

/** The frame's page once it is at a path ending so. */
async function frameAt(page, ending) {
  await expect.poll(() => page.frames().some((f) => f.url().split('?')[0].endsWith(ending)), { timeout: 15000 }).toBe(true);
  return page.frames().find((f) => f.url().split('?')[0].endsWith(ending));
}

/** A world place (cells) on the editor's board, in the page's pixels (camera at its start). */
async function boardPoint(editor, x, y) {
  const box = await editor.locator('#ed-canvas').boundingBox();
  // The board's mapping (editor.js): cell = height/15 × zoom, camera x −2, y 6 in the middle.
  const cell = box.height / 15;
  return { x: box.x + (x + 2) * cell, y: box.y + box.height / 2 + (y - 6) * cell, cell };
}

/** Taps the editor's board at a world place (cells). */
async function tapBoard(editor, x, y) {
  const canvas = editor.locator('#ed-canvas');
  const box = await canvas.boundingBox();
  const cell = box.height / 15;
  await canvas.click({ position: { x: (x + 2) * cell, y: box.height / 2 + (y - 6) * cell } });
}

/** Drags on the board from one world place to another (a mouse; pointer events either way). */
async function dragBoard(page, editor, from, to) {
  const a = await boardPoint(editor, from[0], from[1]);
  const b = await boardPoint(editor, to[0], to[1]);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / 8, a.y + ((b.y - a.y) * i) / 8);
  await page.mouse.up();
}

/** The level as the editor exports it. */
async function exported(editor) {
  await editor.getByRole('button', { name: 'Eksport' }).click();
  const level = JSON.parse(await editor.locator('#ed-export-text').inputValue());
  await editor.locator('#ed-export').getByRole('button', { name: 'Zamknij' }).click();
  return level;
}

test.describe('Rush level editor', () => {
  test('Flip Rush, sideways: a floating block, turned, mirrored, scaled and dragged; box select, duplicate, delete; export and import back; test-play', async ({ page, account }) => {
    test.setTimeout(150000);
    await page.setViewportSize({ width: 1000, height: 600 });
    const problems = await watchProblems(page);
    const { game } = await playFromList(page, account, 'Flip Rush');
    await game.getByRole('button', { name: 'Edytor poziomów' }).click();
    const editor = await frameAt(page, '/flip-rush/editor.html');
    await expect(editor.getByRole('heading', { name: /Edytor poziomów/ })).toBeVisible();
    const body = editor.locator('body');
    await expect(body).toHaveAttribute('data-items', '0');
    // No checker any more: a person verifies.
    await expect(editor.getByRole('button', { name: 'Sprawdź' })).toHaveCount(0);
    await expect(editor.locator('#ed-verified')).toHaveText('Niezweryfikowany');

    // A block (2 × 1) in the air, at the height tapped (on the grid), selected once placed.
    await editor.getByRole('button', { name: 'Blok', exact: true }).click();
    await tapBoard(editor, 12, 4.4);
    await expect(body).toHaveAttribute('data-items', '1');
    await expect(body).toHaveAttribute('data-selected', '1');
    let level = await exported(editor);
    expect(level).toMatchObject({ version: 2, verified: false });
    expect(level.sections[0].hazards).toEqual([{ type: 'block', x: 11, y: 4, w: 2, h: 1 }]);

    // Turned, mirrored and scaled from the selection bar.
    await editor.getByRole('button', { name: '+90°' }).click();
    await editor.getByRole('button', { name: 'Odbij ↕' }).click();
    await editor.locator('#ed-axes').check();
    await editor.locator('#ed-sx').fill('2');
    await editor.locator('#ed-sx').press('Enter');
    await editor.locator('#ed-sy').fill('0.5');
    await editor.locator('#ed-sy').press('Enter');
    level = await exported(editor);
    expect(level.sections[0].hazards).toEqual([{ type: 'block', x: 11, y: 4, w: 2, h: 1, rot: 90, fy: true, sx: 2, sy: 0.5 }]);
    await editor.locator('#ed-rot').fill('45');
    await editor.locator('#ed-rot').press('Enter');
    level = await exported(editor);
    expect(level.sections[0].hazards[0].rot).toBe(45);

    // Dragged with the select tool: 3 cells on, 2 down (snapped to whole cells).
    await editor.getByRole('button', { name: 'Zaznacz', exact: true }).click();
    await dragBoard(page, editor, [12, 4.5], [15.1, 6.4]);
    level = await exported(editor);
    expect(level.sections[0].hazards[0]).toMatchObject({ type: 'block', x: 14, y: 6 });
    // Undo takes the whole drag back in one step; redo brings it.
    await editor.getByRole('button', { name: 'Cofnij' }).click();
    expect((await exported(editor)).sections[0].hazards[0]).toMatchObject({ x: 11, y: 4 });
    await editor.getByRole('button', { name: 'Ponów' }).click();
    // Arrow keys nudge the selection.
    await page.keyboard.press('ArrowLeft');
    expect((await exported(editor)).sections[0].hazards[0]).toMatchObject({ x: 13, y: 6 });

    // A floating row of spikes; then a box round both, duplicated, and the copies deleted.
    await editor.getByRole('button', { name: 'Kolce' }).click();
    await tapBoard(editor, 8, 7.2);
    await expect(body).toHaveAttribute('data-items', '2');
    await editor.getByRole('button', { name: 'Obszar' }).click();
    await dragBoard(page, editor, [5, 2.5], [17, 9.5]);
    await expect(body).toHaveAttribute('data-selected', '2');
    await editor.getByRole('button', { name: 'Powiel', exact: true }).last().click();
    await expect(body).toHaveAttribute('data-items', '4');
    await expect(body).toHaveAttribute('data-selected', '2');
    await editor.getByRole('button', { name: 'Usuń', exact: true }).click();
    await expect(body).toHaveAttribute('data-items', '2');
    level = await exported(editor);
    expect(level.sections[0].hazards).toEqual(expect.arrayContaining([{ type: 'spike', x: 7, y: 7, dir: 'up', count: 2 }]));

    // Export, then import the text back under another name: the same level.
    await editor.locator('#ed-name').fill('Moja próba');
    await editor.locator('#ed-name').press('Enter');
    await editor.locator('#ed-name').blur();
    const text = JSON.stringify(await exported(editor));
    const out = JSON.parse(text);
    expect(out).toMatchObject({ format: 'LifeXP Rush level', version: 2, game: 'flip-rush', name: 'Moja próba', verified: false });
    await editor.getByRole('button', { name: 'Import' }).click();
    // A broken file first: every problem is named.
    await editor.locator('#ed-import-text').fill(JSON.stringify({ ...out, game: 'ship-rush', tier: 'warp' }));
    await editor.getByRole('button', { name: 'Wczytaj', exact: true }).click();
    await expect(editor.locator('#ed-import-errors')).toContainText('game: to poziom z innej gry');
    await expect(editor.locator('#ed-import-errors')).toContainText('tier: nieznana trudność');
    await editor.locator('#ed-import-text').fill(JSON.stringify({ ...out, name: 'Z importu' }));
    await editor.getByRole('button', { name: 'Wczytaj', exact: true }).click();
    await expect(editor.locator('#ed-name')).toHaveValue('Z importu');
    expect((await exported(editor)).sections).toEqual(out.sections);
    // A version 1 file (stage r-3) still loads.
    await editor.getByRole('button', { name: 'Import' }).click();
    await editor.locator('#ed-import-text').fill(JSON.stringify({ ...out, version: 1, verified: undefined, name: 'Stary', sections: [{ length: 30, ceil: '2 r30', floor: '10 r30', mode: 'ball', hazards: [{ type: 'spike', x: 8, on: 'floor', count: 3 }] }] }));
    await editor.getByRole('button', { name: 'Wczytaj', exact: true }).click();
    await expect(editor.locator('#ed-name')).toHaveValue('Stary');
    await expect(body).toHaveAttribute('data-items', '1');

    // A save in this browser, under the game's own key.
    await editor.getByRole('button', { name: 'Zapisy' }).click();
    await editor.locator('#ed-slot-list [data-slot="1"]').click();
    const slots = JSON.parse(await page.evaluate(() => localStorage.getItem('lifexp-fliprush-editor-slots')));
    expect(JSON.parse(slots[0].level).name).toBe('Stary');
    await editor.locator('#ed-slots').getByRole('button', { name: 'Zamknij' }).click();

    // Testuj: the game plays it in practice; back to the editor with the level kept.
    await editor.getByRole('button', { name: 'Testuj od początku' }).click();
    const play = await frameAt(page, '/flip-rush/index.html');
    const stage = play.locator('#stage');
    await expect(stage).toHaveAttribute('data-state', 'ready');
    await expect(play.locator('#hud-sector')).toContainText('Poziom z edytora');
    await stage.click();
    await expect(stage).toHaveAttribute('data-state', /playing|dead|finished/);
    await play.getByRole('button', { name: '← Edytor' }).click();
    const back = await frameAt(page, '/flip-rush/editor.html');
    await expect(back.locator('#ed-name')).toHaveValue('Stary');
    await expect(back.locator('body')).toHaveAttribute('data-items', '1');
    // A test never verifies.
    await expect(back.locator('#ed-verified')).toHaveText('Niezweryfikowany');
    expect(problems).toEqual([]);
  });

  test('Wave Rush: speed, mini and vehicle portals placed in a section; the test play passes through them as the ball and the spider', async ({ page, account }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 1000, height: 600 });
    const problems = await watchProblems(page);
    const { game } = await playFromList(page, account, 'Wave Rush');
    await game.getByRole('button', { name: 'Edytor poziomów' }).click();
    const editor = await frameAt(page, '/wave-rush/editor.html');
    // Every vehicle in Wave Rush too: the section starts as the ball (it rolls on the floor).
    await editor.locator('#ed-mode').selectOption('ball');
    await editor.getByRole('button', { name: 'Portal prędkości' }).click();
    await editor.locator('#ed-options select').selectOption('fast');
    await tapBoard(editor, 7, 6);
    await editor.getByRole('button', { name: 'Portal mini' }).click();
    await tapBoard(editor, 10, 6);
    await editor.getByRole('button', { name: 'Portal pojazdu' }).click();
    await editor.locator('#ed-options select').selectOption('spider');
    await tapBoard(editor, 14, 6);
    await editor.getByRole('button', { name: 'Portal grawitacji' }).click();
    await editor.locator('#ed-options select').selectOption('up');
    await tapBoard(editor, 18, 6);
    const level = await exported(editor);
    expect(level.sections[0].mode).toBe('ball');
    expect(level.sections[0].hazards).toEqual([
      { type: 'speed', x: 7, k: 'fast' },
      { type: 'portal', x: 10, kind: 'mini' },
      { type: 'portal', x: 14, kind: 'spider' },
      { type: 'portal', x: 18, kind: 'up' },
    ]);

    // The game plays it: the ball, faster, mini, then the spider falling up — to the end.
    await editor.getByRole('button', { name: 'Testuj od początku' }).click();
    const play = await frameAt(page, '/wave-rush/index.html');
    const stage = play.locator('#stage');
    await expect(stage).toHaveAttribute('data-state', 'ready');
    await stage.click();
    await expect(stage).toHaveAttribute('data-state', 'finished', { timeout: 30000 });
    await expect(play.getByText('Poziom ukończony')).toBeVisible();
    await play.getByRole('button', { name: '← Edytor' }).click();
    await frameAt(page, '/wave-rush/editor.html');
    expect(problems).toEqual([]);
  });

  test.describe('on a touch phone held upright', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('Ship Rush: the whole level in one view; a floating block nudged by buttons; verified by finishing it; any change unverifies', async ({ page, account }) => {
      test.setTimeout(120000);
      const problems = await watchProblems(page);
      const { game } = await playFromList(page, account, 'Ship Rush');
      await game.getByRole('button', { name: 'Edytor poziomów' }).tap();
      const editor = await frameAt(page, '/ship-rush/editor.html');
      const body = editor.locator('body');
      // A whole official sector: ten sections on one strip; the section bar follows the view.
      await editor.getByRole('button', { name: 'Wczytaj z gry' }).tap();
      await editor.locator('#ed-off-sector').selectOption('5');
      await editor.getByRole('button', { name: 'Cały sektor' }).tap();
      await expect(editor.locator('#ed-section')).toHaveText('Sekcja 1 z 10');
      await expect(editor.locator('#ed-tier')).toHaveValue('insane');
      await editor.getByRole('button', { name: 'Następna' }).tap();
      await expect(editor.locator('#ed-section')).toHaveText('Sekcja 2 z 10');
      await expect(body).toHaveAttribute('data-all-items', /^[1-9]\d+$/);

      // A new level: a block high up (out of the ship's way), nudged with the buttons.
      await editor.getByRole('button', { name: 'Nowy' }).tap();
      await expect(editor.locator('#ed-section')).toHaveText('Sekcja 1 z 1');
      await editor.getByRole('button', { name: 'Blok', exact: true }).tap();
      await tapBoard(editor, 5, 3.6);
      await expect(body).toHaveAttribute('data-selected', '1');
      await editor.getByRole('button', { name: 'W prawo' }).tap();
      await editor.getByRole('button', { name: 'W górę' }).tap();
      let level = await exported(editor);
      expect(level.sections[0].hazards).toEqual([{ type: 'block', x: 5, y: 2, w: 2, h: 1 }]);

      // Zweryfikuj: normal mode from the start, no checkpoints; finishing it verifies.
      await editor.getByRole('button', { name: 'Zweryfikuj' }).tap();
      const play = await frameAt(page, '/ship-rush/index.html');
      const stage = play.locator('#stage');
      await expect(stage).toHaveAttribute('data-state', 'ready');
      await expect(play.locator('#hud-sector')).toContainText('Weryfikacja poziomu');
      await expect(stage).not.toHaveClass(/is-practice/);
      // The ship rests on the floor and rides to the end: nothing in the way.
      await stage.tap();
      await expect(stage).toHaveAttribute('data-state', 'finished', { timeout: 30000 });
      await expect(play.getByText('Poziom zweryfikowany!')).toBeVisible();
      await play.getByRole('button', { name: '← Edytor' }).tap();
      const back = await frameAt(page, '/ship-rush/editor.html');
      await expect(back.locator('#ed-verified')).toHaveText('Zweryfikowany');
      await expect(back.locator('body')).toHaveAttribute('data-verified', 'true');
      level = await exported(back);
      expect(level.verified).toBe(true);
      // Renaming keeps it; any change to the level takes it away.
      await back.locator('#ed-name').fill('Gotowy');
      await back.locator('#ed-name').blur();
      await expect(back.locator('#ed-verified')).toHaveText('Zweryfikowany');
      await back.getByRole('button', { name: 'Zaznacz', exact: true }).tap();
      await tapBoard(back, 6.5, 2.5);
      await expect(back.locator('body')).toHaveAttribute('data-selected', '1');
      await back.getByRole('button', { name: 'W dół' }).tap();
      await expect(back.locator('#ed-verified')).toHaveText('Niezweryfikowany');
      expect((await exported(back)).verified).toBe(false);
      // Verification counted no attempt and kept no record.
      expect(await page.evaluate(() => [localStorage.getItem('lifexp-shiprush-attempts'), localStorage.getItem('lifexp-shiprush-finale-best')])).toEqual([null, null]);
      expect(problems).toEqual([]);
    });
  });
});

