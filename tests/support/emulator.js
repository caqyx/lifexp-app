// Accounts and data for the tests, straight on the Firebase emulators (Auth, Firestore;
// firebase.emulators.json, project "demo-lifexp"), with firebase-admin.
const PROJECT_ID = 'demo-lifexp';
const FIRESTORE_HOST = '127.0.0.1:8080';
const AUTH_HOST = '127.0.0.1:9099';

// firebase-admin reads these when it initialises; they must be set first.
process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_HOST;
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
process.env.GCLOUD_PROJECT = PROJECT_ID;
// No Google Cloud metadata server exists here; skip the lookup (and its warning).
process.env.METADATA_SERVER_DETECTION = 'none';

const { initializeApp, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
if (!getApps().length) initializeApp({ projectId: PROJECT_ID });
const db = getFirestore();
const auth = getAuth();

let counter = 0;
/** Unique e-mail per test so parallel tests never share an account. */
function uniqueEmail(tag) {
  counter += 1;
  return `${tag}-${process.pid}-${Date.now()}-${counter}@test.lifexp`;
}

/**
 * A profile that passes every boot gate (verified, account mode, onboarding), as an
 * account looks after the cutover: M4 done (local days, PLAN.md 5.4), so v2's first start
 * writes nothing to it. tests/v2/m4.spec.js removes those two fields to see M4 run.
 */
function readyProfile(overrides = {}) {
  return {
    name: 'Tester',
    email: '',
    parentEmail: '',
    createdAt: new Date().toISOString(),
    points: { total: 0, earnedAllTime: 0, spentAllTime: 0 },
    emailVerified: true,
    accountMode: 'solo',
    enabledModules: ['chores', 'money', 'games', 'stats', 'notes', 'aichat'],
    onboardingDone: true,
    lang: 'pl',
    dayKeyMode: 'local',
    migrations: { M4: '2026-12-01T00:00:00.000Z' },
    ...overrides,
  };
}

/** Create an Auth user and their users/{uid} document. Returns { uid, email, password }. */
async function createUser({ tag = 'user', profile = {} } = {}) {
  const email = uniqueEmail(tag);
  const password = 'test-password-123';
  const user = await auth.createUser({ email, password, emailVerified: true });
  await db.doc(`users/${user.uid}`).set(readyProfile({ email, ...profile }));
  return { uid: user.uid, email, password };
}

/** The day an account without M4 keeps its dailyLog under. */
function todayUtcKey() {
  return new Date().toISOString().split('T')[0];
}

module.exports = { PROJECT_ID, auth, db, createUser, readyProfile, todayUtcKey };
