// Who is signed in and their profile, for the whole app (PLAN.md 4.5). Firebase
// is loaded after the first paint (its own chunk), so the boot screen shows at once.
import { computed, signal } from '@preact/signals';
import type { Profile, SessionUser } from '@/domain/profile';
import { handThemeOver } from '@/lib/applied-theme';
import type { DayKeyMode } from '@/lib/dates';
import { rememberAccount } from './accounts';

export type ProfileState = Profile | null | 'loading' | 'error';

export type Session =
  | { status: 'loading' }
  /** Firebase could not even load (offline on a first visit, missing chunk). */
  | { status: 'failed' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; user: SessionUser; profile: ProfileState };

export const session = signal<Session>({ status: 'loading' });

/**
 * The data on screen is this device's copy: the server has not answered since the start
 * (weak connection). The top bar says so (app/SyncNote.tsx).
 */
export const syncing = signal(false);

/** The signed-in person with a loaded profile; null otherwise. Module screens only render then. */
export const account = computed(() => {
  const current = session.value;
  if (current.status !== 'signedIn' || typeof current.profile !== 'object' || current.profile === null) return null;
  return { user: current.user, profile: current.profile };
});

/**
 * M4 (PLAN.md 5.4): which day new dailyLog entries go under for the signed-in account —
 * the device's local day once the migration ran, v1's UTC day before (and signed out).
 */
export function dayKeyModeNow(): DayKeyMode {
  return account.peek()?.profile.dayKeyMode ?? 'utc';
}

/**
 * An open sheet or menu goes with the shell and takes its own history entry back, which
 * would cancel a reload started at the same moment.
 */
const HISTORY_SETTLES_MS = 150;

export async function startSession(): Promise<void> {
  let modules;
  try {
    modules = await Promise.all([import('@/data/auth'), import('@/data/repos/profile')]);
  } catch {
    session.value = { status: 'failed' };
    return;
  }
  const [{ watchAuth, confirmSession }, { watchProfile, whenProfileSynced }] = modules;
  let stopProfile: (() => void) | null = null;
  let leaving = false;

  watchAuth((user) => {
    stopProfile?.();
    stopProfile = null;
    syncing.value = false;
    // Another account took over (a switch here, or a sign-in in another tab): start afresh,
    // so nothing one account has loaded is shown, or written, under the other.
    const before = session.peek();
    if (user && before.status === 'signedIn' && before.user.uid !== user.uid) {
      leaving = true;
      session.value = { status: 'loading' };
      handThemeOver(before.user.uid, user.uid);
      setTimeout(() => {
        history.replaceState(null, '', '#/today');
        location.reload();
      }, HISTORY_SETTLES_MS);
    }
    if (leaving) return;
    if (!user) {
      session.value = { status: 'signedOut' };
      return;
    }
    const setProfile = (profile: ProfileState) => {
      const current = session.value;
      if (current.status !== 'signedIn' || current.user.uid !== user.uid) return;
      session.value = { ...current, profile };
      if (typeof profile === 'object' && profile) rememberAccount(user.uid, profile.name, user.email);
    };
    session.value = { status: 'signedIn', user, profile: 'loading' };
    syncing.value = true;
    const stops = [
      watchProfile(user.uid, setProfile, () => setProfile('error')),
      whenProfileSynced(user.uid, () => {
        syncing.value = false;
      }),
    ];
    stopProfile = () => stops.forEach((stop) => stop());
  });
  void confirmSession((user) => {
    const current = session.value;
    if (current.status === 'signedIn' && current.user.uid === user.uid) session.value = { ...current, user };
  });
}

/** Sends Firebase's verification link to the signed-in address (the parent's view, 6-8). */
export async function sendVerificationLink(): Promise<void> {
  const { sendAuthVerificationLink } = await import('@/data/auth');
  await sendAuthVerificationLink();
}

/** Re-reads the account after the link was opened; true when the address is now verified. */
export async function recheckEmailVerified(): Promise<boolean> {
  const { reloadAuthUser } = await import('@/data/auth');
  const user = await reloadAuthUser();
  const current = session.value;
  if (user && current.status === 'signedIn' && current.user.uid === user.uid) {
    session.value = { ...current, user: { ...current.user, emailVerified: user.emailVerified } };
  }
  return user?.emailVerified ?? false;
}
