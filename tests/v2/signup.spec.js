// Creating an account in v2 (stage C1; v1 index.html, verify.html, core.js) on the
// Firebase emulators: sign-up with e-mail and password or Google, the profile v1
// writes, the 6-digit e-mail code, the first-run questions, and v1 opening the
// account v2 created. EmailJS is answered by the test; Google's popup is the Auth
// emulator's own (tests/support/fake-google.js).
const { auth, db, openApp, serveCdnFromNpm } = require('../support/emulator');
const { fakeGoogleApis, signInWithEmulatedGoogle } = require('../support/fake-google');
const { test, expect, appUrl, signIn } = require('../support/v2');

test.use({ viewport: { width: 390, height: 844 } });

const EMAILJS = 'https://api.emailjs.com/api/v1.0/email/send';

/** Answers EmailJS with `status` and keeps what was sent. */
async function fakeEmailJs(page, status = 200) {
  const sent = [];
  await page.route(EMAILJS, async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status, body: status === 200 ? 'OK' : 'Bad request' });
  });
  return sent;
}

let counter = 0;
const newEmail = (tag) => `${tag}-${process.pid}-${Date.now()}-${++counter}@test.lifexp`;
const PASSWORD = 'test-password-123';

const heading = (page, name) => page.getByRole('heading', { level: 1, name });
const profileOf = async (uid) => (await db.doc(`users/${uid}`).get()).data();
const uidOf = async (email) => (await auth.getUserByEmail(email)).uid;

async function fillSignUp(page, { name, email, password = PASSWORD, parentEmail = '' }) {
  await page.getByLabel('Imię').fill(name);
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Hasło').fill(password);
  if (parentEmail) await page.getByLabel('E-mail rodzica (opcjonalnie)').fill(parentEmail);
  await page.getByRole('button', { name: 'Utwórz konto' }).click();
}

/** v1's first-run questions, answered as in setup.spec.js. */
async function answerFirstRun(page) {
  await expect(heading(page, 'Jak chcesz korzystać z LifeXP?')).toBeVisible({ timeout: 15000 });
  await page.getByRole('radio', { name: /Solo/ }).check();
  await page.getByRole('button', { name: 'Kontynuuj' }).click();
  await expect(heading(page, 'Z czego chcesz korzystać?')).toBeVisible();
  await page.getByRole('button', { name: 'Zapisz i zacznij' }).click();
  await expect(page.locator('.topbar__title')).toHaveText('Dziś', { timeout: 15000 });
}

test('a new e-mail account end to end: sign-up, the code, the first run, then Today', async ({ page }) => {
  const sent = await fakeEmailJs(page);
  const email = newEmail('signup');
  await page.goto(appUrl('#/today'));
  await page.getByRole('button', { name: 'Załóż konto' }).click();
  await expect(heading(page, 'Załóż konto')).toBeVisible();
  await fillSignUp(page, { name: 'Ola', email, parentEmail: 'mama@poczta.pl' });

  // The code goes out as the verification screen opens (v1 verify.html), once.
  await expect(heading(page, 'Potwierdź adres e-mail')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Kod wysłany. Sprawdź skrzynkę (także spam).');
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    service_id: 'service_417sg11',
    template_id: 'template_f2b4jeo',
    template_params: { to_email: email, user_name: 'Ola' },
  });
  const code = sent[0].template_params.code;
  expect(code).toMatch(/^\d{6}$/);

  // The profile v1 index.html writes, field for field (plus the language).
  const uid = await uidOf(email);
  expect((await auth.getUser(uid)).displayName).toBe('Ola');
  const created = await profileOf(uid);
  expect(Object.keys(created).sort()).toEqual(['createdAt', 'email', 'emailVerified', 'lang', 'name', 'parentEmail', 'points']);
  expect(created).toMatchObject({
    name: 'Ola',
    email,
    parentEmail: 'mama@poczta.pl',
    emailVerified: false,
    lang: 'pl',
    points: { total: 0, earnedAllTime: 0, spentAllTime: 0 },
  });
  expect(new Date(created.createdAt).toISOString()).toBe(created.createdAt);

  // v1's checks of the code, then the right one.
  const codeField = page.getByLabel('Kod z e-maila');
  await codeField.fill('12');
  await page.getByRole('button', { name: 'Potwierdź' }).click();
  await expect(page.getByRole('alert')).toHaveText('Wpisz 6-cyfrowy kod.');
  await codeField.fill(code === '000000' ? '111111' : '000000');
  await page.getByRole('button', { name: 'Potwierdź' }).click();
  await expect(page.getByRole('alert')).toHaveText('Nieprawidłowy kod. Pozostało prób: 4.');
  // "Wyślij ponownie" waits 30 s after a send.
  await expect(page.getByRole('button', { name: /^Wyślij ponownie \(\d+ s\)$/ })).toBeDisabled();
  await codeField.fill(code);
  await page.getByRole('button', { name: 'Potwierdź' }).click();

  await answerFirstRun(page);
  await expect.poll(() => profileOf(uid)).toMatchObject({ emailVerified: true, accountMode: 'solo', onboardingDone: true });
  expect(sent).toHaveLength(1);
});

test('sign-up checks: required fields, a short password, a taken address', async ({ page }) => {
  await page.goto(appUrl('#/signup'));
  await expect(heading(page, 'Załóż konto')).toBeVisible();
  await expect(page).toHaveTitle('Załóż konto · LifeXP');

  await page.getByRole('button', { name: 'Utwórz konto' }).click();
  await expect(page.getByRole('alert')).toHaveText('Wypełnij wymagane pola.');
  await fillSignUp(page, { name: 'Ola', email: newEmail('signup-short'), password: '12345' });
  await expect(page.getByRole('alert')).toHaveText('Hasło musi mieć minimum 6 znaków.');

  const taken = newEmail('signup-taken');
  await auth.createUser({ email: taken, password: PASSWORD });
  await fillSignUp(page, { name: 'Ola', email: taken });
  await expect(page.getByRole('alert')).toHaveText('Ten e-mail jest już zajęty.');
  await expect(page.getByRole('button', { name: 'Utwórz konto' })).toBeEnabled();

  // Back to the login, in place.
  await page.getByRole('button', { name: 'Zaloguj się' }).last().click();
  await expect(heading(page, 'Zaloguj się')).toBeVisible();
  await expect(page.getByLabel('Imię')).toHaveCount(0);
});

test('sign-up in English keeps the language in the profile', async ({ page }) => {
  await fakeEmailJs(page);
  const email = newEmail('signup-en');
  await page.goto(appUrl('#/signup'));
  await page.getByRole('radio', { name: 'English' }).check();
  await expect(heading(page, 'Create an account')).toBeVisible();
  await page.getByLabel('Name').fill('Ola');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(heading(page, 'Confirm your email')).toBeVisible({ timeout: 15000 });
  expect((await profileOf(await uidOf(email))).lang).toBe('en');
});

test.describe('the unverified gate', () => {
  test('an unverified account on any address gets the code screen, and a failed send says so', async ({ page }) => {
    const sent = await fakeEmailJs(page, 400);
    const email = newEmail('signup-gate');
    const user = await auth.createUser({ email, password: PASSWORD, emailVerified: false });
    await db.doc(`users/${user.uid}`).set({
      name: 'Ola',
      email,
      parentEmail: '',
      createdAt: new Date().toISOString(),
      points: { total: 0, earnedAllTime: 0, spentAllTime: 0 },
      emailVerified: false,
    });
    await page.goto(appUrl('#/money'));
    await signIn(page, { email, password: PASSWORD });
    await expect(heading(page, 'Potwierdź adres e-mail')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveText('Nie udało się wysłać kodu. Kliknij „Wyślij ponownie”.');
    expect(sent).toHaveLength(1);
    await expect(page.locator('.shell')).toHaveCount(0);

    // Confirmed elsewhere (v1 verify.html, another tab): the live profile opens the app.
    await db.doc(`users/${user.uid}`).update({ emailVerified: true, accountMode: 'solo', enabledModules: ['money'], onboardingDone: true });
    await expect(page.locator('.topbar__title')).toHaveText('Pieniądze');
  });

  test('Wyloguj leaves the code screen for the login', async ({ page }) => {
    await fakeEmailJs(page);
    const email = newEmail('signup-out');
    await page.goto(appUrl('#/signup'));
    await fillSignUp(page, { name: 'Ola', email });
    await expect(heading(page, 'Potwierdź adres e-mail')).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'Wyloguj' }).click();
    await expect(heading(page, 'Zaloguj się')).toBeVisible();
  });
});

test('Google through the Auth emulator: the first sign-in creates a confirmed profile, then the first run', async ({ page }) => {
  await fakeGoogleApis(page);
  const email = newEmail('signup-google');
  await page.goto(appUrl('#/today'));
  await signInWithEmulatedGoogle(page, page.getByRole('button', { name: 'Kontynuuj z Google' }), { email, name: 'Ola Google' });

  // No code for Google: Firebase has the address confirmed.
  await answerFirstRun(page);
  const uid = await uidOf(email);
  expect(await profileOf(uid)).toMatchObject({ name: 'Ola Google', email, parentEmail: '', emailVerified: true, lang: 'pl' });
});

test.describe('v1 reads what v2 created', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('v1 starts on the account v2 signed up, verified and set up, without asking anything', async ({ page, context }) => {
    const sent = await fakeEmailJs(page);
    const email = newEmail('signup-v1');
    await page.goto(appUrl('#/signup'));
    await fillSignUp(page, { name: 'Ola z v2', email });
    await expect(heading(page, 'Potwierdź adres e-mail')).toBeVisible({ timeout: 15000 });
    // The code goes out as the screen opens; wait for it before reading it.
    await expect.poll(() => sent.length).toBe(1);
    await page.getByLabel('Kod z e-maila').fill(sent[0].template_params.code);
    await page.getByRole('button', { name: 'Potwierdź' }).click();
    await answerFirstRun(page);

    await serveCdnFromNpm(context);
    await openApp(page);
    await expect(page).toHaveURL(/app\.html/);
    await expect(page.locator('#user-name')).toHaveText('Ola z v2');
    await expect(page.locator('#account-mode-modal')).not.toHaveClass(/open/);
    await expect(page.locator('#onboarding-modal')).not.toHaveClass(/open/);
  });
});
