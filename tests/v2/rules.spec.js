// firestore.rules against someone who writes to Firestore directly, past the app
// (docs/v2/PLAN.md 9.1, sec-1). The real SDK, signed in on the emulators; no browser.
const { auth, createUser, db } = require('../support/emulator');
const { test, expect } = require('../support/v2');
const { initializeApp, deleteApp } = require('../../v2/node_modules/firebase/app');
const { getAuth, connectAuthEmulator, signInWithEmailAndPassword } = require('../../v2/node_modules/firebase/auth');
const F = require('../../v2/node_modules/firebase/firestore');

const open = [];
test.afterEach(() => Promise.all(open.splice(0).map((app) => deleteApp(app))));

/** Firestore as this account sees it. */
async function as(account) {
  const app = initializeApp({ apiKey: 'demo', projectId: 'demo-lifexp' }, `rules-${account.uid}-${open.length}`);
  open.push(app);
  const signedIn = getAuth(app);
  connectAuthEmulator(signedIn, 'http://127.0.0.1:9099', { disableWarnings: true });
  await signInWithEmailAndPassword(signedIn, account.email, account.password);
  const store = F.getFirestore(app);
  F.connectFirestoreEmulator(store, '127.0.0.1', 8080);
  return store;
}
const denied = (work) => expect(work).rejects.toMatchObject({ code: 'permission-denied' });
const day = (daysAgo = 0) => {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
};

test.describe('the parent', () => {
  const profileOf = (store, child) => F.getDoc(F.doc(store, 'users', child.uid));

  test('an address the child typed, or marked as verified itself, opens nothing', async () => {
    const parent = await createUser({ tag: 'rules-parent' });
    const store = await as(parent);
    for (const profile of [{ parentEmail: parent.email }, { parentEmail: parent.email, parentEmailVerifiedAt: '2026-12-25T10:00:00.000Z' }]) {
      const child = await createUser({ tag: 'rules-child', profile });
      await db.doc(`users/${child.uid}/notes/n`).set({ title: 'sekret' });
      await denied(profileOf(store, child));
      await denied(F.getDoc(F.doc(store, 'users', child.uid, 'notes', 'n')));
    }
    await denied(F.getDocs(F.query(F.collection(store, 'users'), F.where('parentEmail', '==', parent.email))));
  });

  test('a confirmed parent reads, except what is private, and changes nothing', async () => {
    const parent = await createUser({ tag: 'rules-parent' });
    const child = await createUser({ tag: 'rules-child', profile: { parentEmail: parent.email, verifiedParentEmail: parent.email } });
    const store = await as(parent);
    expect((await profileOf(store, child)).exists()).toBe(true);
    await F.getDoc(F.doc(store, 'users', child.uid, 'dailyLog', '2026-12-25'));
    for (const col of ['moneyTransactions', 'moneyCategories', 'moneyLoans', 'fcmTokens', 'noteCanvas', 'noteImages']) await denied(F.getDoc(F.doc(store, 'users', child.uid, col, 'x')));
    await denied(F.updateDoc(F.doc(store, 'users', child.uid), { name: 'x' }));
    // The same address without Firebase's own verification: nothing.
    await auth.updateUser(parent.uid, { emailVerified: false });
    await denied(profileOf(await as(parent), child));
  });

  test('an account cannot confirm a parent itself, only take one off', async () => {
    const child = await createUser({ tag: 'rules-child', profile: { parentEmail: 'mama@poczta.pl', verifiedParentEmail: 'mama@poczta.pl' } });
    const store = await as(child);
    const mine = F.doc(store, 'users', child.uid);
    await denied(F.updateDoc(mine, { verifiedParentEmail: 'ktos@poczta.pl' }));
    await denied(F.updateDoc(mine, { verifiedParentEmail: '' }));
    await F.updateDoc(mine, { name: 'Ola' });
    await F.updateDoc(mine, { verifiedParentEmail: F.deleteField() });
    await denied(F.updateDoc(mine, { verifiedParentEmail: 'mama@poczta.pl' }));
    // Nor by starting the profile over.
    await F.deleteDoc(mine);
    await denied(F.setDoc(mine, { name: 'Ola', verifiedParentEmail: 'ktos@poczta.pl' }));
    await F.setDoc(mine, { name: 'Ola' });
  });
});

test.describe('bug reports', () => {
  const report = (uid, more = {}) => ({
    reporterUid: uid, reporterName: 'Ola', title: 'Saldo', area: 'money', description: 'nie działa', status: 'new', messages: [], createdAt: new Date(), ...more,
  });

  test('one a day, of the right shape and size', async () => {
    const me = await createUser({ tag: 'rules-reports' });
    const store = await as(me);
    const at = (id) => F.doc(store, 'bugReports', id);
    const today = at(`${me.uid}_${day()}`);
    for (const bad of [
      { description: 'x'.repeat(401) },
      { title: 'x'.repeat(81) },
      { title: 7 },
      { extra: 'x' },
      { status: 'accepted' },
      { bonusGranted: true },
      { messages: [{ text: 'ok', isAdmin: true, at: '' }] },
      { reporterUid: 'ktos' },
    ])
      await denied(F.setDoc(today, report(me.uid, bad)));
    await denied(F.setDoc(at('dowolny'), report(me.uid)));
    await denied(F.setDoc(at(`${me.uid}_${day(2)}`), report(me.uid)));
    await denied(F.setDoc(at(`${me.uid}_${day(-1)}`), report(me.uid)));
    await F.setDoc(today, report(me.uid));
    await denied(F.setDoc(today, report(me.uid, { title: 'Drugie' })));
    // Sent offline yesterday, it arrives today.
    await F.setDoc(at(`${me.uid}_${day(1)}`), report(me.uid));
  });

  test('a bonus gives one more, and only one', async () => {
    const me = await createUser({ tag: 'rules-bonus' });
    const other = await createUser({ tag: 'rules-other' });
    const [mine, plain, theirs] = [`b-${me.uid}`, `p-${me.uid}`, `b-${other.uid}`];
    await db.doc(`bugReports/${mine}`).set({ ...report(me.uid), status: 'accepted', bonusGranted: true });
    await db.doc(`bugReports/${plain}`).set(report(me.uid));
    await db.doc(`bugReports/${theirs}`).set({ ...report(other.uid), status: 'accepted', bonusGranted: true });
    const store = await as(me);
    const extra = (from, spend) => {
      const batch = F.writeBatch(store);
      batch.set(F.doc(store, 'bugReports', `${me.uid}_bonus_${from}`), report(me.uid, { bonusOf: from }));
      if (spend) batch.update(F.doc(store, 'bugReports', from), { bonusUsed: true });
      return batch.commit();
    };
    await denied(extra(mine, false));
    await denied(extra(plain, true));
    await denied(extra(theirs, true));
    await extra(mine, true);
    await denied(extra(mine, true));
  });

  test('the reporter adds a message of their own, never as the admin, and keeps the others', async () => {
    const me = await createUser({ tag: 'rules-thread' });
    const asked = { text: 'Gdzie?', isAdmin: true, at: '2026-12-25T10:00:00.000Z' };
    const ref = db.doc(`bugReports/t-${me.uid}`);
    await ref.set(report(me.uid, { messages: [asked] }));
    const store = await as(me);
    const thread = F.doc(store, 'bugReports', ref.id);
    const say = (more) => ({ text: 'Tu', isAdmin: false, at: '2026-12-25T10:01:00.000Z', ...more });
    await denied(F.updateDoc(thread, { messages: F.arrayUnion(say({ isAdmin: true })) }));
    await denied(F.updateDoc(thread, { messages: F.arrayUnion(say({ text: 'x'.repeat(501) })) }));
    await denied(F.updateDoc(thread, { messages: F.arrayUnion(say({ text: 'a' }), say({ text: 'b' })) }));
    await denied(F.updateDoc(thread, { messages: [say()] }));
    await denied(F.updateDoc(thread, { messages: [] }));
    await denied(F.updateDoc(thread, { status: 'accepted' }));
    await F.updateDoc(thread, { messages: F.arrayUnion(say()) });
    expect((await ref.get()).data().messages).toEqual([asked, say()]);
  });
});
