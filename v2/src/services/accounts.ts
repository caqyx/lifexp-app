// Several accounts on one device (ac-1): add by signing in, switch, lock with a PIN, take
// off the list. After a switch the page starts afresh (stores/session.ts), so nothing of
// one account is ever on screen, or written, under another.
import { addWithEmail, addWithGoogle, dropSession, switchSession } from '@/data/accounts';
import { signOutUser } from '@/data/auth';
import { isPin, pinMatches, storePin, waitAfter } from '@/lib/pin';
import { accounts, ACCOUNTS_MAX, countWrongTry, forgetAccount, lock, setPin, unlock } from '@/stores/accounts';
import { authErrorKey, type AuthErrorKey } from './auth-errors';

export type AddResult = { ok: true } | { ok: false; error: AuthErrorKey | 'accounts.tooMany' };

const isFull = () => accounts.peek().length >= ACCOUNTS_MAX;

/** A password (or Google) proves more than a PIN, so the account comes in unlocked. */
async function add(signIn: (before: (uid: string) => void) => Promise<string>): Promise<AddResult> {
  try {
    await signIn(unlock);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: authErrorKey(e) };
  }
}

export function addAccount(email: string, password: string): Promise<AddResult> {
  const address = email.trim();
  if (!address || !password) return Promise.resolve({ ok: false, error: 'auth.errors.fillAll' });
  // Signing in again to one already listed (its session ended) needs no free place.
  if (isFull() && !accounts.peek().some((a) => a.email.toLowerCase() === address.toLowerCase())) return Promise.resolve({ ok: false, error: 'accounts.tooMany' });
  return add((before) => addWithEmail(address, password, before));
}

export function addGoogleAccount(): Promise<AddResult> {
  if (isFull()) return Promise.resolve({ ok: false, error: 'accounts.tooMany' });
  return add(addWithGoogle);
}

/**
 * "Nie pamiętam PIN-u": signing in again to the locked account takes its PIN off. With
 * another account's data nothing happens to this one: that account comes in instead.
 */
export async function signInPastPin(uid: string, credentials: { email: string; password: string } | 'google'): Promise<AddResult> {
  const before = (signedIn: string) => (signedIn === uid ? setPin(uid, null) : unlock(signedIn));
  try {
    await (credentials === 'google' ? addWithGoogle(before) : addWithEmail(credentials.email, credentials.password, before));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: authErrorKey(e) };
  }
}

/** Resolves to whether it switched; false: the account has to sign in again. A PIN is asked once it is in. */
export async function switchAccount(uid: string): Promise<boolean> {
  lock();
  return switchSession(uid);
}

/** Logging out of the account in use: its session and its place on the list go; the others stay. */
export async function leaveAccount(uid: string): Promise<void> {
  await dropSession(uid);
  await signOutUser();
  forgetAccount(uid);
}

/** Takes an account that is not in use off this device; its data on the server stays. */
export async function removeAccount(uid: string): Promise<void> {
  await dropSession(uid);
  forgetAccount(uid);
}

export async function choosePin(uid: string, pin: string): Promise<boolean> {
  if (!isPin(pin)) return false;
  setPin(uid, await storePin(pin));
  return true;
}

export type PinResult = { ok: true } | { ok: false; waitUntil: number };

export async function tryPin(uid: string, pin: string, now = Date.now()): Promise<PinResult> {
  const account = accounts.peek().find((a) => a.uid === uid);
  if (!account?.pin) return { ok: true };
  if (now < account.waitUntil) return { ok: false, waitUntil: account.waitUntil };
  if (await pinMatches(pin, account.pin)) {
    unlock(uid);
    return { ok: true };
  }
  const tries = account.wrongTries + 1;
  const wait = waitAfter(tries);
  const waitUntil = wait ? now + wait : 0;
  countWrongTry(uid, tries, waitUntil);
  return { ok: false, waitUntil };
}
