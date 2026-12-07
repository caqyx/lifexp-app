// Sign-up, Google's first sign-in, the profile self-heal (services/auth.ts) and the
// e-mail code (services/email-verify.ts), with the data layer replaced.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { SessionUser } from '@/domain/profile';
import type { NewProfileData } from '@/domain/signup';

const written = new Map<string, NewProfileData>();
let failProfileWrite = false;
const createProfileIfMissing = vi.fn(async (uid: string, data: NewProfileData) => {
  await Promise.resolve();
  if (failProfileWrite) throw new Error('offline');
  if (written.has(uid)) return false;
  written.set(uid, data);
  return true;
});
const markEmailVerified = vi.fn(() => Promise.resolve());

let authUser: SessionUser | null = null;
let accountError: unknown = null;
/** The Auth account appears (and fires the session) before its displayName is set, as in Firebase. */
let onAccountCreated: (() => void) | null = null;
const createEmailAccount = vi.fn(async (email: string, _password: string, name: string) => {
  if (accountError) throw accountError;
  authUser = { uid: 'u-new', email, displayName: null, emailVerified: false };
  onAccountCreated?.();
  await Promise.resolve();
  authUser = { ...authUser, displayName: name };
  return authUser;
});
const signInWithGoogle = vi.fn(async () => {
  authUser = { uid: 'u-google', email: 'ola@gmail.test', displayName: 'Ola Nowak', emailVerified: true };
  return authUser;
});
const sendVerifyCodeEmail = vi.fn<(to: string, name: string, code: string) => Promise<void>>(() => Promise.resolve());

vi.mock('@/data/repos/profile', () => ({ createProfileIfMissing, markEmailVerified }));
vi.mock('@/data/auth', () => ({
  createEmailAccount,
  signInWithGoogle,
  currentAuthUser: () => authUser,
  signInWithEmail: vi.fn(),
  sendPasswordReset: vi.fn(),
  signOutUser: vi.fn(),
}));
vi.mock('@/data/emailjs', () => ({ sendVerifyCodeEmail }));

const { register, loginWithGoogle, ensureProfile } = await import('./auth');
const { confirmVerificationCode, resendWait, sendVerificationCode, startVerification } = await import('./email-verify');

const FORM = { name: 'Ola', email: 'ola@test.lifexp', password: 'sekret1', parentEmail: '' };

beforeEach(() => {
  written.clear();
  failProfileWrite = false;
  authUser = null;
  accountError = null;
  onAccountCreated = null;
  vi.clearAllMocks();
});

describe('register', () => {
  test('checks the form before Firebase is asked', async () => {
    expect(await register({ ...FORM, password: '123' }, 'pl')).toEqual({ ok: false, error: 'auth.errors.weakPassword' });
    expect(await register({ ...FORM, name: '' }, 'pl')).toEqual({ ok: false, error: 'auth.errors.fillRequired' });
    expect(createEmailAccount).not.toHaveBeenCalled();
  });

  test("creates the account with the name, then v1's profile document", async () => {
    expect(await register({ ...FORM, parentEmail: 'mama@poczta.pl' }, 'en')).toEqual({ ok: true });
    expect(createEmailAccount).toHaveBeenCalledWith('ola@test.lifexp', 'sekret1', 'Ola');
    expect(written.get('u-new')).toMatchObject({
      name: 'Ola',
      email: 'ola@test.lifexp',
      parentEmail: 'mama@poczta.pl',
      emailVerified: false,
      lang: 'en',
      points: { total: 0, earnedAllTime: 0, spentAllTime: 0 },
    });
  });

  test('a taken address gets its own message', async () => {
    accountError = { code: 'auth/email-already-in-use' };
    expect(await register(FORM, 'pl')).toEqual({ ok: false, error: 'auth.errors.emailInUse' });
  });

  test('the self-heal fired by the new session waits for the sign-up instead of writing a nameless profile', async () => {
    let selfHeal: Promise<void> | null = null;
    onAccountCreated = () => {
      selfHeal = ensureProfile({ uid: 'u-new', email: FORM.email, displayName: null, emailVerified: false }, 'pl');
    };
    await register(FORM, 'pl');
    await selfHeal;
    expect(written.get('u-new')?.name).toBe('Ola');
    expect(createProfileIfMissing).toHaveBeenCalledTimes(2);
  });

  test('a failed profile write still counts as signed up: the self-heal writes it with the name', async () => {
    failProfileWrite = true;
    expect(await register(FORM, 'pl')).toEqual({ ok: true });
    expect(written.size).toBe(0);
    failProfileWrite = false;
    await ensureProfile({ uid: 'u-new', email: FORM.email, displayName: null, emailVerified: false }, 'pl');
    expect(written.get('u-new')?.name).toBe('Ola');
  });
});

test('Google: a first sign-in creates a confirmed profile under Google’s name', async () => {
  expect(await loginWithGoogle('pl')).toEqual({ ok: true });
  expect(written.get('u-google')).toMatchObject({ name: 'Ola Nowak', email: 'ola@gmail.test', emailVerified: true, parentEmail: '' });
});

describe('the e-mail code', () => {
  const NOW = 1_000_000;
  const sentCode = () => sendVerifyCodeEmail.mock.calls.at(-1)![2];

  test('is sent once per start, then again only on request, 30 s apart', async () => {
    expect(await startVerification('u-1', 'ola@test.lifexp', 'Ola', NOW)).toBe('sent');
    expect(sendVerifyCodeEmail).toHaveBeenCalledWith('ola@test.lifexp', 'Ola', expect.stringMatching(/^\d{6}$/));
    expect(startVerification('u-1', 'ola@test.lifexp', 'Ola', NOW + 1)).toBeNull();
    expect(resendWait('u-1', NOW + 10_000)).toBe(20);
    expect(resendWait('u-other', NOW)).toBe(0);
  });

  test('the right code writes the flag; wrong ones count down', async () => {
    await sendVerificationCode('u-2', 'ola@test.lifexp', 'Ola', NOW);
    const code = sentCode();
    const wrong = code === '000000' ? '111111' : '000000';
    expect(confirmVerificationCode('u-2', wrong, NOW).check).toEqual({ kind: 'wrong', attemptsLeft: 4 });
    expect(confirmVerificationCode('u-2', '12', NOW).check).toEqual({ kind: 'format' });
    const ok = confirmVerificationCode('u-2', code, NOW + 1000);
    expect(ok.check).toEqual({ kind: 'ok' });
    expect(markEmailVerified).toHaveBeenCalledWith('u-2');
    await ('saved' in ok ? ok.saved : null);
  });

  test('a failed send says so, and the code of another account never works', async () => {
    sendVerifyCodeEmail.mockRejectedValueOnce(new Error('EmailJS 400'));
    expect(await sendVerificationCode('u-3', 'ola@test.lifexp', 'Ola', NOW)).toBe('sendFailed');
    expect(confirmVerificationCode('u-4', sentCode(), NOW).check).toEqual({ kind: 'expired' });
    expect(markEmailVerified).not.toHaveBeenCalled();
  });
});
