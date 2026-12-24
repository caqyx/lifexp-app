import { REWARDS_DEFAULT } from '@/domain/rewards';
import { describe, expect, test } from 'vitest';
import type { Profile, SessionUser } from '@/domain/profile';
import type { ProfileState } from '@/stores/session';
import { sessionGate } from './gates';

const user: SessionUser = { uid: 'u1', email: 'ala@example.com', displayName: null, emailVerified: false };
const ready: Profile = {
  name: 'Ala',
  email: 'ala@example.com',
  emailVerified: true,
  accountModeChosen: true,
  accountMode: 'solo',
  parentEmail: '',
  parentEmailVerifiedAt: null,
  pendingParentEmail: null,
  autoReport: false,
  parentAlerts: true,
  crashReports: true,
  modulesChosen: true,
  enabledModules: ['chores'],
  disabledModules: null,
  optInModules: [],
  lang: 'pl',
  points: { total: 0, earnedAllTime: 0, spentAllTime: 0 },
  dailyLimit: null,
  rateGeneral: { zloty: null, points: null },
  rateChores: { zloty: null, points: null },
  streakFreezeLastUsed: null,
  goals: [],
  moneyIncomeAllTime: null,
  choresCard: { mode: 'random', ids: [] },
  achievements: [],
  rewards: REWARDS_DEFAULT,
  lastBugReportAt: null,
  notifHours: [],
  dayKeyMode: 'utc',
  localDaysSince: null,
};

const signedIn = (profile: ProfileState, u: SessionUser = user) => sessionGate({ status: 'signedIn', user: u, profile });

describe('boot gates', () => {
  test('before Firebase answers, and while the profile loads: boot screen', () => {
    expect(sessionGate({ status: 'loading' })).toEqual({ kind: 'boot' });
    expect(signedIn('loading')).toEqual({ kind: 'boot' });
  });

  test('signed out: login', () => {
    expect(sessionGate({ status: 'signedOut' })).toEqual({ kind: 'login' });
  });

  test('Firebase or the profile could not load: failure screen', () => {
    expect(sessionGate({ status: 'failed' })).toEqual({ kind: 'failed', signedIn: false });
    expect(signedIn('error')).toEqual({ kind: 'failed', signedIn: true });
  });

  test('a set-up, verified account: ready, with who it is', () => {
    expect(signedIn(ready)).toEqual({ kind: 'ready', user, profile: ready });
  });

  test('no profile document yet (just signed up, first Google sign-in): created for this account', () => {
    expect(signedIn(null)).toEqual({ kind: 'finishSetup', user });
  });

  test('e-mail not verified anywhere: the code screen, for this account', () => {
    const unverified = { ...ready, emailVerified: false };
    expect(signedIn(unverified)).toEqual({ kind: 'verify', user, profile: unverified });
  });

  test('verified in Auth only (Google): passes, as in v1', () => {
    expect(signedIn({ ...ready, emailVerified: false }, { ...user, emailVerified: true }).kind).toBe('ready');
  });

  test('verification comes before setup, as in v1', () => {
    expect(signedIn({ ...ready, emailVerified: false, accountModeChosen: false }).kind).toBe('verify');
  });

  test('account mode, then the module survey, asked in v2 (stage 4b)', () => {
    const noMode = { ...ready, accountModeChosen: false, modulesChosen: false };
    expect(signedIn(noMode)).toEqual({ kind: 'setup', step: 'accountMode', user, profile: noMode });
    const noModules = { ...ready, modulesChosen: false };
    expect(signedIn(noModules)).toEqual({ kind: 'setup', step: 'modules', user, profile: noModules });
  });
});
