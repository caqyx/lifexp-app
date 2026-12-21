// Sign-in and sign-up use cases. Results instead of exceptions, so screens only translate a key.
import { createEmailAccount, currentAuthUser, sendPasswordReset, signInWithEmail, signInWithGoogle } from '@/data/auth';
import { createProfileIfMissing } from '@/data/repos/profile';
import type { Language, SessionUser } from '@/domain/profile';
import { newProfileData, signUpProblem, type NewProfileInput, type SignUpForm } from '@/domain/signup';
import { unlock } from '@/stores/accounts';
import { authErrorKey, type AuthErrorKey } from './auth-errors';

export type AuthResult = { ok: true } | { ok: false; error: AuthErrorKey };

export async function login(email: string, password: string): Promise<AuthResult> {
  if (!email.trim() || !password) return { ok: false, error: 'auth.errors.fillAll' };
  try {
    await signInWithEmail(email.trim(), password);
    // The password proves more than a PIN would.
    const user = currentAuthUser();
    if (user) unlock(user.uid);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: authErrorKey(e) };
  }
}

/**
 * Profile creation, one at a time. Signing up fires the session (the account exists,
 * its profile not yet), so the "no profile" screen asks for one too; it waits for the
 * sign-up's own write instead of racing it with a nameless profile (v1 index.html vs
 * core.js loadProfile, where the faster page won).
 */
let creating: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const run = creating.then(work, work);
  creating = run.catch(() => undefined);
  return run;
}

function createProfile(user: SessionUser, extra: Pick<NewProfileInput, 'name' | 'parentEmail' | 'lang'>): Promise<boolean> {
  const data = newProfileData({
    ...extra,
    displayName: user.displayName,
    email: user.email,
    authEmailVerified: user.emailVerified,
    now: new Date(),
  });
  return createProfileIfMissing(user.uid, data);
}

/**
 * v1 registerEmail(): checks, the Auth account (signed in at once) with the name, then
 * users/{uid} as v1 writes it. The e-mail code comes next, on the verification screen.
 */
export function register(form: SignUpForm, lang: Language): Promise<AuthResult> {
  const problem = signUpProblem(form);
  if (problem) return Promise.resolve({ ok: false, error: `auth.errors.${problem}` });
  return oneAtATime(async (): Promise<AuthResult> => {
    let user: SessionUser;
    try {
      user = await createEmailAccount(form.email.trim(), form.password, form.name.trim());
    } catch (e) {
      return { ok: false, error: authErrorKey(e) };
    }
    // The account exists and is signed in: a failed write here is retried by the
    // "no profile" screen (ensureProfile), so the sign-up itself counts as done.
    await createProfile(user, { name: form.name, parentEmail: form.parentEmail, lang }).catch(() => false);
    return { ok: true };
  });
}

/** Popup, as in v1; a first sign-in creates the profile (v1 createUserProfile), Google's address counts as confirmed. */
export function loginWithGoogle(lang: Language): Promise<AuthResult> {
  return oneAtATime(async (): Promise<AuthResult> => {
    let user: SessionUser;
    try {
      user = await signInWithGoogle();
    } catch (e) {
      return { ok: false, error: authErrorKey(e) };
    }
    await createProfile(user, { lang }).catch(() => false);
    return { ok: true };
  });
}

/**
 * v1 core.js loadProfile() self-heal: a signed-in account without users/{uid} gets one
 * from its Auth data. Resolves once the profile exists; rejects when it cannot be written.
 */
export function ensureProfile(user: SessionUser, lang: Language): Promise<void> {
  return oneAtATime(async () => {
    const now = currentAuthUser();
    await createProfile(now && now.uid === user.uid ? now : user, { lang });
  });
}

/**
 * "Nie pamiętam hasła": Firebase e-mails a link to set a new password. An address
 * without an account answers like one with it, so the screen never tells who has one.
 */
export async function requestPasswordReset(email: string, languageCode: string): Promise<AuthResult> {
  const address = email.trim();
  if (!address) return { ok: false, error: 'auth.errors.emailFirst' };
  try {
    await sendPasswordReset(address, languageCode);
    return { ok: true };
  } catch (e) {
    const error = authErrorKey(e);
    return error === 'auth.errors.userNotFound' ? { ok: true } : { ok: false, error };
  }
}
