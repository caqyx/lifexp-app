// users/{uid} → Profile. Tolerates every shape found in production
// (docs/v2/INVENTORY.md): missing accountMode/enabledModules/lang, rates as int
// or float, empty strings. Read-only: it never writes a "fixed" document back
// (PLAN.md 5.1).
import type { DocumentData } from 'firebase/firestore';
import { CHORES_CARD_DEFAULT, type ChoresCardSettings } from '@/domain/chores';
import { parentVerifiedAt } from '@/domain/parent-email';
import type { Profile } from '@/domain/profile';
import { DEFAULT_PROFILE_NAME } from '@/domain/signup';
import { celebrationOf, heroStyleOf, todayCardsOf, walletStyleOf, type Rewards } from '@/domain/rewards';
import { notifHoursFromData } from '@/domain/push';
import { goalsFromData } from './goals';
import { themeFrom } from '@/lib/custom-theme';
import { groszeFromZloty } from '@/lib/money';
import { dayKeyOrNull, numberOr, numberOrNull } from './fields';

/** v1's name for a profile without one (index.html, core.js). */
export const DEFAULT_NAME = DEFAULT_PROFILE_NAME;

export function profileFromData(data: DocumentData): Profile {
  const name = typeof data.name === 'string' && data.name.trim() !== '' ? data.name : DEFAULT_NAME;
  const points: Record<string, unknown> = typeof data.points === 'object' && data.points !== null ? data.points : {};
  return {
    name,
    email: typeof data.email === 'string' ? data.email : '',
    emailVerified: data.emailVerified === true,
    // v1 gates on `=== undefined` (core.js), so any stored value counts as chosen.
    accountModeChosen: data.accountMode !== undefined,
    accountMode: data.accountMode === 'solo' || data.accountMode === 'supervised' ? data.accountMode : null,
    parentEmail: typeof data.parentEmail === 'string' ? data.parentEmail : '',
    parentEmailVerifiedAt: parentVerifiedAt(data),
    pendingParentEmail: nonEmptyString(data.pendingParentEmail),
    autoReport: data.autoReport === true,
    // New in v2 (6-3b): missing means on.
    parentAlerts: data.parentAlerts !== false,
    modulesChosen: data.enabledModules !== undefined,
    enabledModules: stringsOrNull(data.enabledModules),
    disabledModules: stringsOrNull(data.disabledModules),
    // New in v2 (reader): missing means no opt-in module is on.
    optInModules: stringsOrNull(data.optInModules) ?? [],
    lang: data.lang === 'pl' || data.lang === 'en' ? data.lang : null,
    points: {
      total: numberOr(points.total),
      earnedAllTime: numberOr(points.earnedAllTime),
      spentAllTime: numberOr(points.spentAllTime),
    },
    // v1 reads `dailyLimit || DEFAULT`, so 0 means "default" too.
    dailyLimit: numberOrNull(data.dailyLimit) || null,
    rateGeneral: { zloty: numberOrNull(data.pointsRateGeneralZl), points: numberOrNull(data.pointsRateGeneralPts) },
    rateChores: { zloty: numberOrNull(data.pointsRateChoresZl), points: numberOrNull(data.pointsRateChoresPts) },
    streakFreezeLastUsed: dayKeyOrNull(data.streakFreezeLastUsed),
    goals: goalsFromData(data.goals),
    moneyIncomeAllTime: typeof data.moneyIncomeAllTime === 'number' ? groszeFromZloty(data.moneyIncomeAllTime) : null,
    choresCard: choresCardFromData(data.choresCard),
    achievements: Array.isArray(data.achievements)
      ? data.achievements.filter((id: unknown): id is string => typeof id === 'string')
      : [],
    rewards: rewardsFromData(data.rewards),
    lastBugReportAt: typeof data.lastBugReportAt === 'string' && data.lastBugReportAt !== '' ? data.lastBugReportAt : null,
    // New in v2 (rel-1): missing means on.
    crashReports: data.crashReports !== false,
    notifHours: notifHoursFromData(data.notifHours),
    // New in v2 (M4): missing means v1's UTC days.
    dayKeyMode: data.dayKeyMode === 'local' ? 'local' : 'utc',
    localDaysSince: isoDateOrNull(typeof data.migrations === 'object' && data.migrations !== null ? data.migrations.M4 : null),
  };
}

/** users.rewards (v2 only): missing means the defaults. */
export function rewardsFromData(value: unknown): Rewards {
  const data = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const today = typeof data.today === 'object' && data.today !== null ? (data.today as Record<string, unknown>) : null;
  return {
    hero: heroStyleOf(data.hero),
    wallet: walletStyleOf(data.wallet),
    celebration: celebrationOf(data.celebration),
    today: today ? { order: todayCardsOf(today.order), hidden: todayCardsOf(today.hidden) } : null,
    themes: Array.isArray(data.themes) ? data.themes.flatMap((theme) => themeFrom(theme) ?? []) : [],
  };
}

function isoDateOrNull(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function stringsOrNull(value: unknown): string[] | null {
  return Array.isArray(value) ? value.filter((m: unknown): m is string => typeof m === 'string') : null;
}

/** users.choresCard (v2 only): random unless "chosen" was saved. */
export function choresCardFromData(value: unknown): ChoresCardSettings {
  if (typeof value !== 'object' || value === null) return CHORES_CARD_DEFAULT;
  const data = value as Record<string, unknown>;
  if (data.mode !== 'chosen') return CHORES_CARD_DEFAULT;
  const ids = Array.isArray(data.ids) ? data.ids.filter((id): id is string => typeof id === 'string') : [];
  return { mode: 'chosen', ids };
}

export function choresCardData(settings: ChoresCardSettings): DocumentData {
  return { mode: settings.mode, ids: [...settings.ids] };
}
