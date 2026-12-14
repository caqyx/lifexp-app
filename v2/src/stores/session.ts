// Who is signed in and their profile, for the whole app (PLAN.md 4.5). Firebase
// is loaded after the first paint (its own chunk), so the boot screen shows at once.
import { computed, signal } from '@preact/signals';
import type { Profile, SessionUser } from '@/domain/profile';
import type { DayKeyMode } from '@/lib/dates';

export type ProfileState = Profile | null | 'loading' | 'error';

export type Session =
  | { status: 'loading' }
  /** Firebase could not even load (offline on a first visit, missing chunk). */
  | { status: 'failed' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; user: SessionUser; profile: ProfileState };

export const session = signal<Session>({ status: 'loading' });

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

export async function startSession(): Promise<void> {
  let modules;
  try {
    modules = await Promise.all([import('@/data/auth'), import('@/data/repos/profile')]);
  } catch {
    session.value = { status: 'failed' };
    return;
  }
  const [{ watchAuth }, { watchProfile }] = modules;
  let stopProfile: (() => void) | null = null;

  watchAuth((user) => {
    stopProfile?.();
    stopProfile = null;
    if (!user) {
      session.value = { status: 'signedOut' };
      return;
    }
    const setProfile = (profile: ProfileState) => {
      const current = session.value;
      if (current.status === 'signedIn' && current.user.uid === user.uid) session.value = { ...current, profile };
    };
    session.value = { status: 'signedIn', user, profile: 'loading' };
    stopProfile = watchProfile(user.uid, setProfile, () => setProfile('error'));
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
