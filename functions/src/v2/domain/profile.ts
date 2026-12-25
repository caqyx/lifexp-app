// GENERATED from v2/src/domain/profile.ts by `npm run gen:shared-domain --prefix v2`. Do not edit here:
// change v2/src/domain/profile.ts and regenerate (a v2 test fails while this copy is stale).
// What v2 needs to know about the signed-in person. Grows module by module;
// everything here is read from users/{uid} through data/converters/profile.ts.
import type { ChoresCardSettings } from './chores';
import type { Goal } from './goals';
import type { Rewards } from './rewards';
import type { DayKeyMode } from '../lib/dates';

export type Language = 'pl' | 'en';

/** v1 accountMode: alone, or with a parent who gets weekly reports. */
export type AccountMode = 'solo' | 'supervised';

/** The Firebase Auth side of the account. */
export interface SessionUser {
  uid: string;
  email: string;
  displayName: string | null;
  /** Firebase trusts Google accounts; email+password accounts verify with a code in v1. */
  emailVerified: boolean;
}

/** users/{uid} as v2 reads it. */
export interface Profile {
  name: string;
  email: string;
  emailVerified: boolean;
  /** v1 asks solo/supervised once (accountMode); until then the account is not set up. */
  accountModeChosen: boolean;
  /** null = not chosen, or a value v1 never writes. */
  accountMode: AccountMode | null;
  /** The parent's verified or unverified e-mail (v1 parentEmail); '' = none. */
  parentEmail: string;
  /** ISO time the server confirmed the parent's address with a code (domain/parent-email parentVerifiedAt); null = never. */
  parentEmailVerifiedAt: string | null;
  /** An address a code was sent to and waits for (v1 pendingParentEmail). */
  pendingParentEmail: string | null;
  /** The weekly report to the parent is on (v1 autoReport). */
  autoReport: boolean;
  /** E-mails to the parent on 60+ minutes of gaming or a purchase (v2 parentAlerts; on unless turned off). */
  parentAlerts: boolean;
  /** v1's first-run module survey (enabledModules) is done. */
  modulesChosen: boolean;
  /** v1 module ids the person turned on (chores, money, notes, games, stats, aichat, …); null = not chosen. */
  enabledModules: readonly string[] | null;
  /** Modules turned off, written by v2 (M3, domain/modules); null = not written yet. */
  disabledModules: readonly string[] | null;
  /** Opt-in modules turned on (v2 only, domain/modules OPT_IN_MODULES, e.g. the reader); [] = none. */
  optInModules: readonly string[];
  lang: Language | null;
  points: PointsTotals;
  /** Daily points cap; null = v1's default (domain/points DAILY_LIMIT_DEFAULT). */
  dailyLimit: number | null;
  /** Złoty and points of the general rate; v1 uses them only when both are set. */
  rateGeneral: { zloty: number | null; points: number | null };
  /** The same for chores (v1 rateChores). */
  rateChores: { zloty: number | null; points: number | null };
  /** UTC day key of the last streak freeze, if any (G3). */
  streakFreezeLastUsed: string | null;
  /** users.goals (G7), at most three. */
  goals: readonly Goal[];
  /** Grosze ever received in Money; null until v1 or v2 backfills it (M2). */
  moneyIncomeAllTime: number | null;
  /** What Today's chore card shows (v2 only; v1 ignores the field). */
  choresCard: ChoresCardSettings;
  /** Ids of the badges earned (G4), never taken away. */
  achievements: readonly string[];
  /** What the person chose of the rewards of achievements (v2 only, domain/rewards; use rewardsInForce). */
  rewards: Rewards;
  /** ISO time of the day's bug report (v1 lastBugReportAt); null = never. */
  lastBugReportAt: string | null;
  /** Anonymous crash reports may be sent (v2 crashReports; on unless turned off). */
  crashReports: boolean;
  /** v1 notifHours: hours (Warsaw clock) for push reminders, in the order added; [] = none. */
  notifHours: readonly number[];
  /** M4: which day new dailyLog entries go under ('utc' until the migration, as v1). */
  dayKeyMode: DayKeyMode;
  /** M4: when the migration ran (users.migrations.M4); entries before it are on UTC days. */
  localDaysSince: Date | null;
}

/** users.points — v1 keeps all three in step. */
export interface PointsTotals {
  /** Spendable balance. */
  total: number;
  earnedAllTime: number;
  spentAllTime: number;
}
