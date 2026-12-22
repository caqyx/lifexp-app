// GENERATED from v2/src/domain/achievements.ts by `npm run gen:shared-domain --prefix v2`. Do not edit here:
// change v2/src/domain/achievements.ts and regenerate (a v2 test fails while this copy is stale).
// Achievements (docs/v2/GOLDEN.md G4; v1 checkAchievements): 13 badges, added and
// never taken away; what each unlocks is domain/rewards. v1 checks them on every dashboard load and after an income in
// Money; v2 checks them on every screen (features/shared/AchievementRecorder) and
// records new ones through a service.

import { DAILY_LIMIT_DEFAULT } from './points';
import type { Profile } from './profile';

/** v1's ids, kept in users.achievements, in v1's order. v1's gaming_hour is gone from v2 (owner, 2026-12-21); who has it keeps the id. */
export const ACHIEVEMENT_IDS = [
  'first_activity',
  'pts_1000',
  'pts_5000',
  'first_purchase',
  'streak_7',
  'streak_30',
  'daily_limit',
  'money_100',
  'money_500',
  'money_1000',
  'money_2500',
  'money_5000',
  'money_10000',
] as const;
export type AchievementId = (typeof ACHIEVEMENT_IDS)[number];

export interface Achievement {
  id: AchievementId;
  /** How hard it is, for the look of its medal. */
  tier: 'bronze' | 'silver' | 'gold';
}

const TIERS: Record<AchievementId, Achievement['tier']> = {
  first_activity: 'bronze',
  pts_1000: 'silver',
  pts_5000: 'gold',
  first_purchase: 'bronze',
  streak_7: 'silver',
  streak_30: 'gold',
  daily_limit: 'bronze',
  money_100: 'bronze',
  money_500: 'bronze',
  money_1000: 'silver',
  money_2500: 'silver',
  money_5000: 'gold',
  money_10000: 'gold',
};

export const ACHIEVEMENTS: readonly Achievement[] = ACHIEVEMENT_IDS.map((id) => ({ id, tier: TIERS[id] }));

export interface AchievementInput {
  earnedAllTime: number;
  spentAllTime: number;
  /** Days, as Today shows it. */
  streak: number;
  /** The UTC day's dailyLog. */
  pointsToday: number;
  /** The daily limit in force (the profile's, or v1's default). */
  dailyLimit: number;
  /** Grosze; null = not counted yet (M2), as 0 in v1. */
  moneyIncomeAllTime: number | null;
}

const ZLOTY = 100;

export interface AchievementProgress {
  value: number;
  target: number;
  unit: 'points' | 'grosze' | 'days' | 'none';
}

/** How far each badge is; held once value reaches target. */
export function achievementProgress(id: AchievementId, input: AchievementInput): AchievementProgress {
  const points = (target: number): AchievementProgress => ({ value: input.earnedAllTime, target, unit: 'points' });
  const income = (zloty: number): AchievementProgress => ({ value: input.moneyIncomeAllTime ?? 0, target: zloty * ZLOTY, unit: 'grosze' });
  const days = (target: number): AchievementProgress => ({ value: input.streak, target, unit: 'days' });
  switch (id) {
    case 'first_activity':
      return { value: input.earnedAllTime > 0 ? 1 : 0, target: 1, unit: 'none' };
    case 'first_purchase':
      return { value: input.spentAllTime > 0 ? 1 : 0, target: 1, unit: 'none' };
    case 'pts_1000':
      return points(1000);
    case 'pts_5000':
      return points(5000);
    case 'streak_7':
      return days(7);
    case 'streak_30':
      return days(30);
    case 'daily_limit':
      return { value: input.pointsToday, target: input.dailyLimit, unit: 'points' };
    case 'money_100':
      return income(100);
    case 'money_500':
      return income(500);
    case 'money_1000':
      return income(1000);
    case 'money_2500':
      return income(2500);
    case 'money_5000':
      return income(5000);
    case 'money_10000':
      return income(10000);
  }
}

/** G4: the badges earned now and not held yet, in v1's order. */
export function newAchievements(held: readonly string[], input: AchievementInput): Achievement[] {
  return ACHIEVEMENTS.filter((a) => {
    const { value, target } = achievementProgress(a.id, input);
    return !held.includes(a.id) && value >= target;
  });
}

/**
 * What the profile says about the badges. `streak` and `pointsToday` come from the day
 * logs: without them those badges just wait until the logs are there.
 */
export function achievementInput(
  profile: Pick<Profile, 'points' | 'dailyLimit' | 'moneyIncomeAllTime'>,
  { streak = 0, pointsToday = 0 }: { streak?: number; pointsToday?: number } = {},
): AchievementInput {
  return {
    earnedAllTime: profile.points.earnedAllTime,
    spentAllTime: profile.points.spentAllTime,
    streak,
    pointsToday,
    dailyLimit: profile.dailyLimit || DAILY_LIMIT_DEFAULT,
    moneyIncomeAllTime: profile.moneyIncomeAllTime,
  };
}

/** The recorded badges and those reached this moment, whose record is still on its way (or waits for the network). */
export function heldNow(recorded: readonly string[], input: AchievementInput): string[] {
  return [...recorded, ...newAchievements(recorded, input).map((a) => a.id)];
}
