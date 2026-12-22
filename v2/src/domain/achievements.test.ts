import { describe, expect, test } from 'vitest';
import { ACHIEVEMENTS, achievementInput, heldNow, newAchievements, type AchievementInput } from './achievements';

const none: AchievementInput = {
  earnedAllTime: 0,
  spentAllTime: 0,
  streak: 0,
  pointsToday: 0,
  dailyLimit: 150,
  moneyIncomeAllTime: null,
};
const ids = (held: string[], patch: Partial<AchievementInput>) => newAchievements(held, { ...none, ...patch }).map((a) => a.id);

describe('G4 achievements', () => {
  test('nothing yet: no badge', () => {
    expect(ids([], {})).toEqual([]);
  });

  test.each([
    ['first_activity', { earnedAllTime: 1 }],
    ['pts_1000', { earnedAllTime: 1000 }],
    ['pts_5000', { earnedAllTime: 5000 }],
    ['first_purchase', { spentAllTime: 1 }],
    ['streak_7', { streak: 7 }],
    ['streak_30', { streak: 30 }],
    ['daily_limit', { pointsToday: 150 }],
    ['money_100', { moneyIncomeAllTime: 10000 }],
    ['money_10000', { moneyIncomeAllTime: 1000000 }],
  ] as const)('%s at its threshold', (id, patch) => {
    expect(ids([], patch)).toContain(id);
  });

  test('just under a threshold: not yet', () => {
    expect(ids([], { earnedAllTime: 999 })).toEqual(['first_activity']);
    expect(ids([], { moneyIncomeAllTime: 9999 })).toEqual([]);
    expect(ids([], { pointsToday: 149 })).toEqual([]);
  });

  test('held badges are not added again, and v1 order is kept', () => {
    expect(ids(['first_activity'], { earnedAllTime: 5000, streak: 7 })).toEqual(['pts_1000', 'pts_5000', 'streak_7']);
  });

  test('13 badges with v1 ids; the gaming one is gone, and an account that has it is fine', () => {
    expect(ACHIEVEMENTS).toHaveLength(13);
    expect(ACHIEVEMENTS.map((a) => a.id)).not.toContain('gaming_hour');
    expect(ids(['gaming_hour'], { earnedAllTime: 1 })).toEqual(['first_activity']);
  });
});

describe('what counts as held on screen', () => {
  const profile = { points: { total: 0, earnedAllTime: 1200, spentAllTime: 0 }, dailyLimit: 0, moneyIncomeAllTime: 1200000 };

  test('reached but not recorded yet counts too; recorded ones stay first', () => {
    expect(heldNow(['streak_7'], achievementInput(profile))).toEqual([
      'streak_7', 'first_activity', 'pts_1000', 'money_100', 'money_500', 'money_1000', 'money_2500', 'money_5000', 'money_10000',
    ]);
  });

  test('without the day logs the streak and the daily limit wait', () => {
    const input = achievementInput(profile);
    expect(input).toMatchObject({ streak: 0, pointsToday: 0, dailyLimit: 150 });
    expect(heldNow([], achievementInput(profile, { streak: 7, pointsToday: 150 }))).toEqual(expect.arrayContaining(['streak_7', 'daily_limit']));
  });
});
