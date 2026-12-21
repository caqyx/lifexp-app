// Firebase Auth for v2: the same accounts and the same signed-in session as v1.
import {
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import type { SessionUser } from '@/domain/profile';
import { auth, authOf } from './firebase';

function toSessionUser(user: User): SessionUser {
  return { uid: user.uid, email: user.email ?? '', displayName: user.displayName, emailVerified: user.emailVerified };
}

export function watchAuth(onChange: (user: SessionUser | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => onChange(user ? toSessionUser(user) : null));
}

/** Auth's answers that end a session; anything else (no network, a busy server) keeps it. */
const SESSION_ENDED = new Set(['auth/user-disabled', 'auth/user-not-found', 'auth/user-token-expired', 'auth/invalid-user-token']);

/**
 * The server's word on the session this device opened from its own storage (data/firebase.ts):
 * reports the account as the server has it, or signs out. Without a connection it asks
 * again when one is back.
 */
export async function confirmSession(onConfirmed: (user: SessionUser) => void): Promise<void> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) return;
  try {
    await user.reload();
    if (auth.currentUser?.uid === user.uid) onConfirmed(toSessionUser(auth.currentUser));
  } catch (error) {
    if (SESSION_ENDED.has((error as { code?: string }).code ?? '')) {
      // Its kept copy (data/accounts.ts) is just as dead: switching to it must ask to sign in.
      await signOut(authOf(`lifexp-${user.uid}`));
      // The SDK ends some of these sessions by itself.
      if (auth.currentUser?.uid === user.uid) await signOut(auth);
    } else if (auth.currentUser?.uid === user.uid) {
      addEventListener('online', () => void confirmSession(onConfirmed), { once: true });
    }
  }
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth, email, password);
}

/** Popup, as in v1. Resolves to the account, so the caller can create its profile. */
export async function signInWithGoogle(): Promise<SessionUser> {
  // The popup helper is loaded here, not at start (see firebase.ts).
  const credential = await signInWithPopup(auth, new GoogleAuthProvider(), browserPopupRedirectResolver);
  return toSessionUser(credential.user);
}

/**
 * v1 registerEmail(): the Auth account, signed in at once, with the typed name as its
 * displayName. Resolves to the account; its profile is the caller's next step.
 */
export async function createEmailAccount(email: string, password: string, name: string): Promise<SessionUser> {
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(credential.user, { displayName: name });
  return toSessionUser(credential.user);
}

/** Firebase's own "reset your password" e-mail, in the app's language. */
export async function sendPasswordReset(email: string, languageCode: string): Promise<void> {
  auth.languageCode = languageCode;
  await sendPasswordResetEmail(auth, email);
}

/** The signed-in account as Auth has it now (e.g. its displayName set after sign-up); null when signed out. */
export function currentAuthUser(): SessionUser | null {
  return auth.currentUser ? toSessionUser(auth.currentUser) : null;
}

export function signOutUser(): Promise<void> {
  return signOut(auth);
}

/**
 * Firebase's own verification link to the signed-in address (6-8: the rules trust a
 * parent's e-mail only when Firebase Auth has it verified; v1's 6-digit code sets only
 * the profile flag). Rejects when nobody is signed in.
 */
export async function sendAuthVerificationLink(): Promise<void> {
  if (!auth.currentUser) throw new Error('signed out');
  await sendEmailVerification(auth.currentUser);
}

/** After the link was opened: the fresh state, with a new token so the rules see it. */
export async function reloadAuthUser(): Promise<SessionUser | null> {
  const user = auth.currentUser;
  if (!user) return null;
  await user.reload();
  await user.getIdToken(true);
  return toSessionUser(user);
}
