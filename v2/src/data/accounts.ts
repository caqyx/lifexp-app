// The sessions of the accounts that are not in use (ac-1). The account in use stays in the
// default Firebase app, where v1 and everything else expect it; each other one waits in
// an Auth of its own (its own key in Firebase's IndexedDB), and switching copies its user
// over with updateCurrentUser. No password is kept or needed. Loaded when someone adds
// or switches an account.
import {
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateCurrentUser,
  type Auth,
} from 'firebase/auth';
import { auth, authOf } from './firebase';

const vaultOf = (uid: string): Auth => authOf(`lifexp-${uid}`);

/** Keeps the session in use, before another account takes its place. */
async function keepCurrent(): Promise<void> {
  if (auth.currentUser) await updateCurrentUser(vaultOf(auth.currentUser.uid), auth.currentUser);
}

/** Resolves to whether the switch was made; false = this device has no session of that account any more. */
export async function switchSession(uid: string): Promise<boolean> {
  const vault = vaultOf(uid);
  await Promise.all([vault.authStateReady(), auth.authStateReady()]);
  if (!vault.currentUser) return false;
  await keepCurrent();
  await updateCurrentUser(auth, vault.currentUser);
  return true;
}

/**
 * Signs in next to the account in use; it changes only if this succeeds. `before` runs with
 * the account's id just before the change, which starts the page afresh.
 */
async function addSession(signIn: (adding: Auth) => Promise<unknown>, before: (uid: string) => void): Promise<string> {
  const adding = authOf('lifexp-adding');
  await adding.authStateReady();
  await signIn(adding);
  const user = adding.currentUser!;
  await signOut(adding);
  if (user.uid !== auth.currentUser?.uid) await keepCurrent();
  before(user.uid);
  await updateCurrentUser(auth, user);
  return user.uid;
}

export const addWithEmail = (email: string, password: string, before: (uid: string) => void): Promise<string> =>
  addSession((a) => signInWithEmailAndPassword(a, email, password), before);

export function addWithGoogle(before: (uid: string) => void): Promise<string> {
  const provider = new GoogleAuthProvider();
  // Google otherwise signs the account in use in again without asking.
  provider.setCustomParameters({ prompt: 'select_account' });
  return addSession((a) => signInWithPopup(a, provider, browserPopupRedirectResolver), before);
}

/** Ends the kept session of an account that is not in use. */
export async function dropSession(uid: string): Promise<void> {
  const vault = vaultOf(uid);
  await vault.authStateReady();
  await signOut(vault);
}
