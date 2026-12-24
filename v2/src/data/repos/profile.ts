// Live users/{uid}: one listener for the whole session (PLAN.md 4.5), the two
// writes the streak and the badges need (stage 3e), each a transaction on the
// server's profile so two tabs record a freeze or a badge once, and the plain
// settings fields (stage 4), written as v1 settings.js writes them.
import { deleteField, doc, getDocFromServer, onSnapshot, runTransaction, updateDoc } from 'firebase/firestore';
import type { NewProfileData } from '@/domain/signup';
import type { StoredCode } from '@/domain/parent-email';
import type { AccountMode, Language, Profile } from '@/domain/profile';
import type { Rewards } from '@/domain/rewards';
import { isFreezeAvailable } from '@/domain/streak';
import { profileFromData } from '../converters/profile';
import { db } from '../firebase';

/** `null` = the document does not exist yet (sign-up creates it, see createProfileIfMissing). */
export function watchProfile(
  uid: string,
  onChange: (profile: Profile | null) => void,
  onError: (error: unknown) => void,
): () => void {
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => onChange(snap.exists() ? profileFromData(snap.data()) : null),
    onError,
  );
}

/** Calls `onSynced` once the server has confirmed the profile (until then it may be this device's copy). */
export function whenProfileSynced(uid: string, onSynced: () => void): () => void {
  let stop: (() => void) | null = null;
  let done = false;
  stop = onSnapshot(
    doc(db, 'users', uid),
    { includeMetadataChanges: true },
    (snap) => {
      if (snap.metadata.fromCache || done) return;
      done = true;
      stop?.();
      onSynced();
    },
    // The profile's own listener reports the error.
    () => undefined,
  );
  if (done) stop();
  return () => stop?.();
}

/**
 * G3: the freeze bridges a gap today (UTC day `day`). Recorded only while the
 * server's profile still has it available; resolves to whether it wrote.
 */
export function recordStreakFreeze(uid: string, day: string, now: Date): Promise<boolean> {
  const ref = doc(db, 'users', uid);
  return runTransaction(db, async (tx) => {
    const lastUsed: unknown = (await tx.get(ref)).data()?.streakFreezeLastUsed;
    if (!isFreezeAvailable(typeof lastUsed === 'string' ? lastUsed : null, now)) return false;
    tx.update(ref, { streakFreezeLastUsed: day });
    return true;
  });
}

/** G4: the badges added after the ones the server has, in the order given; resolves to the ids added. */
export function addAchievements(uid: string, ids: readonly string[]): Promise<string[]> {
  const ref = doc(db, 'users', uid);
  return runTransaction(db, async (tx) => {
    const raw: unknown = (await tx.get(ref)).data()?.achievements;
    const held = Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : [];
    const added = ids.filter((id) => !held.includes(id));
    if (added.length > 0) tx.update(ref, { achievements: [...held, ...added] });
    return added;
  });
}

/** users/{uid} fields Settings changes, under v1's names and types. */
export interface SettingsFields {
  name?: string;
  dailyLimit?: number;
  lang?: Language;
  pointsRateGeneralZl?: number;
  pointsRateGeneralPts?: number;
  pointsRateChoresZl?: number;
  pointsRateChoresPts?: number;
  enabledModules?: string[];
  disabledModules?: string[];
  /** v2 only: opt-in modules turned on (domain/modules). */
  optInModules?: string[];
  /** v2 only: anonymous crash reports. */
  crashReports?: boolean;
  /** v1 saveOnboarding() sets it with the survey. */
  onboardingDone?: boolean;
  accountMode?: AccountMode;
}

/** One update of the given fields; others stay as they are. Queued offline like any write. */
export function updateSettings(uid: string, fields: SettingsFields): Promise<void> {
  return updateDoc(doc(db, 'users', uid), { ...fields });
}

/**
 * v1 setAccountMode() going solo with a parent linked: solo means solo, so the
 * parent's e-mail, its verification and the weekly report go (the rules give the
 * parent access only through parentEmail). One update, as in v1.
 */
export function goSoloUnlinkingParent(uid: string): Promise<void> {
  return updateDoc(doc(db, 'users', uid), {
    accountMode: 'solo',
    autoReport: false,
    parentEmail: '',
    parentEmailVerifiedAt: deleteField(),
    pendingParentEmail: deleteField(),
    parentEmailCode: deleteField(),
    parentEmailCodeExpiry: deleteField(),
  });
}

// ── The parent's e-mail (v1 settings.js sendParentEmailVerification and after) ──

/** The code and its address wait on the profile, as v1 keeps them (rules: owner only). */
export function startParentEmailVerification(uid: string, email: string, code: string, expiry: number): Promise<void> {
  return updateDoc(doc(db, 'users', uid), { pendingParentEmail: email, parentEmailCode: code, parentEmailCodeExpiry: expiry });
}

/** v1 reads the code from the server, not from what the screen last saw. */
export async function readParentCode(uid: string): Promise<StoredCode> {
  const data = (await getDocFromServer(doc(db, 'users', uid))).data() ?? {};
  return {
    pendingParentEmail: typeof data.pendingParentEmail === 'string' && data.pendingParentEmail ? data.pendingParentEmail : null,
    parentEmailCode: typeof data.parentEmailCode === 'string' && data.parentEmailCode ? data.parentEmailCode : null,
    parentEmailCodeExpiry: typeof data.parentEmailCodeExpiry === 'number' ? data.parentEmailCodeExpiry : null,
  };
}

export function confirmParentEmail(uid: string, email: string, now: Date): Promise<void> {
  return updateDoc(doc(db, 'users', uid), {
    parentEmail: email,
    parentEmailVerifiedAt: now.toISOString(),
    pendingParentEmail: deleteField(),
    parentEmailCode: deleteField(),
    parentEmailCodeExpiry: deleteField(),
  });
}

export function cancelParentEmailVerification(uid: string): Promise<void> {
  return updateDoc(doc(db, 'users', uid), {
    pendingParentEmail: deleteField(),
    parentEmailCode: deleteField(),
    parentEmailCodeExpiry: deleteField(),
  });
}

/** v2 parentAlerts (6-3b): e-mails to the parent on 60+ minutes of gaming or a purchase. */
export function setParentAlerts(uid: string, on: boolean): Promise<void> {
  return updateDoc(doc(db, 'users', uid), { parentAlerts: on });
}

/** v1 addNotifHour()/removeNotifHour(): the whole list, as v1 writes it. */
export function setNotifHours(uid: string, hours: readonly number[]): Promise<void> {
  return updateDoc(doc(db, 'users', uid), { notifHours: [...hours] });
}

/**
 * M4 (PLAN.md 5.4): local days from now on, with its marker, in one transaction on the
 * server's profile, so two tabs record it once. Resolves to whether this call wrote.
 */
export function switchToLocalDays(uid: string, now: Date): Promise<boolean> {
  const ref = doc(db, 'users', uid);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists() || snap.data().dayKeyMode === 'local') return false;
    tx.update(ref, { dayKeyMode: 'local', 'migrations.M4': now.toISOString() });
    return true;
  });
}

/** users.rewards (rw-1): the given choices; the others stay. */
export function updateRewards(uid: string, patch: Partial<Rewards>): Promise<void> {
  return updateDoc(doc(db, 'users', uid), Object.fromEntries(Object.entries(patch).map(([key, value]) => [`rewards.${key}`, value])));
}

/** v1 toggleAutoReport(). */
export function setAutoReport(uid: string, on: boolean): Promise<void> {
  return updateDoc(doc(db, 'users', uid), { autoReport: on });
}

// ── A new account (v1 index.html createUserProfile, core.js loadProfile self-heal) ──

/**
 * users/{uid} for a new account, only if it does not exist yet: a transaction, so the
 * sign-up and the self-heal of a second tab never overwrite each other or a profile v1
 * already made. Resolves to whether this call wrote it.
 */
export function createProfileIfMissing(uid: string, data: NewProfileData): Promise<boolean> {
  const ref = doc(db, 'users', uid);
  return runTransaction(db, async (tx) => {
    if ((await tx.get(ref)).exists()) return false;
    tx.set(ref, { ...data, points: { ...data.points } });
    return true;
  });
}

/** v1 verify.html confirmCode(): the right code marks the address as confirmed. */
export function markEmailVerified(uid: string): Promise<void> {
  return updateDoc(doc(db, 'users', uid), { emailVerified: true });
}
