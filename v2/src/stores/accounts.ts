// The accounts of this device (ac-1, owner 2026-12-21): who has signed in here and can be
// switched to, and which of them are locked with a PIN. Kept in localStorage: a name, an
// e-mail and the PIN's hash, never a password; the sessions themselves are Firebase's
// (data/accounts.ts). No Firebase here, so the menu can show the list at once.
import { signal } from '@preact/signals';
import type { StoredPin } from '@/lib/pin';

export interface SavedAccount {
  uid: string;
  name: string;
  email: string;
  pin: StoredPin | null;
  /** Wrong PINs in a row, and when the next try is allowed (ms). */
  wrongTries: number;
  waitUntil: number;
}

export const ACCOUNTS_MAX = 5;
const KEY = 'lifexp-v2-accounts';
/** This tab has proved the PIN of (or signed in to) the account. */
const UNLOCKED_KEY = 'lifexp-v2-unlocked';

function read(): SavedAccount[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.flatMap((item: Partial<SavedAccount> | null) =>
      item && typeof item.uid === 'string' && typeof item.email === 'string'
        ? [
            {
              uid: item.uid,
              email: item.email,
              name: typeof item.name === 'string' ? item.name : item.email,
              pin: item.pin && typeof item.pin.salt === 'string' && typeof item.pin.hash === 'string' ? item.pin : null,
              wrongTries: Number(item.wrongTries) || 0,
              waitUntil: Number(item.waitUntil) || 0,
            },
          ]
        : [],
    );
  } catch {
    return [];
  }
}

export const accounts = signal<readonly SavedAccount[]>(read());

function write(list: readonly SavedAccount[]): void {
  accounts.value = list;
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage blocked: the list lasts as long as the page.
  }
}
/** Follows what another tab adds, removes or locks. */
export function followOtherTabs(): void {
  addEventListener('storage', (e) => {
    if (e.key === KEY) accounts.value = read();
  });
}

const patch = (uid: string, change: Partial<SavedAccount>) => write(accounts.peek().map((a) => (a.uid === uid ? { ...a, ...change } : a)));

/** The signed-in account joins the list, or its name and e-mail are brought up to date. */
export function rememberAccount(uid: string, name: string, email: string): void {
  const known = accounts.peek().find((a) => a.uid === uid);
  if (!known) write([...accounts.peek(), { uid, name, email, pin: null, wrongTries: 0, waitUntil: 0 }]);
  else if (known.name !== name || known.email !== email) patch(uid, { name, email });
}

export function forgetAccount(uid: string): void {
  write(accounts.peek().filter((a) => a.uid !== uid));
  if (unlocked.peek() === uid) lock();
}

export function setPin(uid: string, pin: StoredPin | null): void {
  patch(uid, { pin, wrongTries: 0, waitUntil: 0 });
  unlock(uid);
}

export const countWrongTry = (uid: string, wrongTries: number, waitUntil: number): void => patch(uid, { wrongTries, waitUntil });

/** What the menu asks Settings → Konto to open (app/AccountMenu); taken once by features/settings/AccountsSection. */
export type AccountTask = { kind: 'add' } | { kind: 'pin' } | { kind: 'remove'; uid: string };
export const accountTask = signal<AccountTask | null>(null);

function readUnlocked(): string | null {
  try {
    return sessionStorage.getItem(UNLOCKED_KEY);
  } catch {
    return null;
  }
}
const unlocked = signal<string | null>(readUnlocked());

export function unlock(uid: string): void {
  unlocked.value = uid;
  if (accounts.peek().some((a) => a.uid === uid && a.wrongTries > 0)) patch(uid, { wrongTries: 0, waitUntil: 0 });
  try {
    sessionStorage.setItem(UNLOCKED_KEY, uid);
  } catch {
    // Asked again after a reload.
  }
}

export function lock(): void {
  unlocked.value = null;
  try {
    sessionStorage.removeItem(UNLOCKED_KEY);
  } catch {
    // Nothing kept.
  }
}

/** The account has a PIN this tab has not been given yet. */
export function isLocked(uid: string): boolean {
  return unlocked.value !== uid && accounts.value.some((a) => a.uid === uid && a.pin !== null);
}
