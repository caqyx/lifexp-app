// The one Firebase app of v2. Same project, same default app name and the same
// Firestore cache settings as v1 (core.js), so both share the signed-in session
// and the IndexedDB cache on this origin (docs/v2/PLAN.md 3.2). SDK pinned to
// 10.12.x until v1 is retired.
import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentSingleTabManager,
} from 'firebase/firestore';
import { emulatorTarget } from '@/lib/emulator';

// Public by design (visible in any browser); security comes from Auth and firestore.rules.
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyD7Nk7rZydzSA5AdKPJpn0Jm18_LvpAsS4',
  authDomain: 'faiobaj4.firebaseapp.com',
  projectId: 'faiobaj4',
  storageBucket: 'faiobaj4.firebasestorage.app',
  messagingSenderId: '256487131449',
  appId: '1:256487131449:web:9161866d149951b1e580e8',
};

function sessionStorageOrNull(): Storage | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

/** The emulators this tab uses (?emulator=1 on localhost), or null: data/functions.ts connects to them too. */
export const emulator = emulatorTarget(location.hostname, location.search, sessionStorageOrNull());

const CONFIG = emulator ? { ...FIREBASE_CONFIG, projectId: emulator.projectId } : FIREBASE_CONFIG;
export const app = initializeApp(CONFIG);

/**
 * A session stored on this device opens at once. The SDK otherwise asks the server about
 * the account first and waits up to 30 s (60 s on a phone), and until it is done Firestore
 * answers nothing, not even from its cache. Its only public switch is being offline, so
 * this replaces the one internal step (the SDK is pinned to 10.12.x; without the step the
 * start is merely slower, tests/v2/weak-network.spec.js notices). data/auth.ts asks the
 * server right after, and signs out an account that is no longer valid.
 */
interface AuthStart {
  directlySetCurrentUser?: (user: unknown) => Promise<void>;
  reloadAndSetCurrentUserOrClear?: (user: unknown) => Promise<void>;
}

function startAuth(of: FirebaseApp): Auth {
  // getAuth() without its popup/redirect helper: that helper loads Google's gapi
  // script and an iframe at every start. The persistence list is getAuth()'s own,
  // so the session stored by v1 is read as before; data/auth.ts passes the helper
  // to the one call that needs it (Google sign-in).
  const started = initializeAuth(of, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
  });
  const steps = started as unknown as AuthStart;
  if (typeof steps.reloadAndSetCurrentUserOrClear === 'function' && typeof steps.directlySetCurrentUser === 'function') {
    steps.reloadAndSetCurrentUserOrClear = (user) => steps.directlySetCurrentUser!(user);
  }
  if (emulator) connectAuthEmulator(started, `http://${emulator.host}:${emulator.authPort}`, { disableWarnings: true });
  return started;
}

/** The account in use. */
export const auth = startAuth(app);

const others = new Map<string, Auth>();
/** An Auth of its own, with its own stored session, for an account not in use (data/accounts.ts). */
export function authOf(name: string): Auth {
  const known = others.get(name) ?? startAuth(initializeApp(CONFIG, name));
  others.set(name, known);
  return known;
}

export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentSingleTabManager({}) }),
});

if (emulator) connectFirestoreEmulator(db, emulator.host, emulator.firestorePort);
