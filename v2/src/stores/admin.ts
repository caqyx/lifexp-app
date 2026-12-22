// Whether this account is the bug-report admin, asked of the server (data/repos/admin)
// and remembered on this device under the account, so the admin's views and rewards are
// there from the start, also offline. The rules guard the data either way.
// undefined = not known yet; it stays so when the server never answered.
import { signal } from '@preact/signals';

export const admin = signal<{ uid: string | null; isAdmin: boolean | undefined }>({ uid: null, isAdmin: undefined });

const key = (uid: string) => `lifexp-admin:${uid}`;

function remembered(uid: string): boolean | undefined {
  try {
    const value = localStorage.getItem(key(uid));
    return value === null ? undefined : value === '1';
  } catch {
    return undefined;
  }
}

function remember(uid: string, isAdmin: boolean): void {
  try {
    localStorage.setItem(key(uid), isAdmin ? '1' : '0');
  } catch {
    // Private mode: asked again next time.
  }
}

/** The account the server has answered about since the app opened. */
let asked: string | null = null;

/** What this device remembers, checked with the server once per start. */
export function checkAdmin(uid: string): void {
  if (asked === uid) return;
  asked = uid;
  if (admin.peek().uid !== uid) admin.value = { uid, isAdmin: remembered(uid) };
  void import('@/data/repos/admin')
    .then((repo) => repo.probeAdmin())
    .then((isAdmin) => {
      remember(uid, isAdmin);
      if (admin.peek().uid === uid) admin.value = { uid, isAdmin };
    })
    .catch(() => {
      if (asked === uid) asked = null;
    });
}

/** At the start, on any screen: an account already known not to be the admin's costs no request. */
export function recallAdmin(uid: string): void {
  if (remembered(uid) !== false) checkAdmin(uid);
}
