import { describe, expect, test } from 'vitest';
import type { Activity, DayLog } from './activity';
import { allTime, byWeek, changePercent, heatWeeks, overview, pointShares, weekdayAverages } from './overview';

// A Wednesday.
const TODAY = '2026-12-16';
const logs = (entries: Record<string, [number, number?]>): Map<string, DayLog> =>
  new Map(Object.entries(entries).map(([key, [pointsEarned, gamingMinutes = 0]]) => [key, { pointsEarned, gamingMinutes }]));
let n = 0;
const act = (type: string, points: number, duration = 60, typeName: string | null = null): Activity => ({ id: `a${(n += 1)}`, type, typeName, desc: '', duration, points, at: new Date(0) });

describe('a period against the one before', () => {
  const days = logs({ '2026-12-16': [60, 30], '2026-12-14': [60, 90], '2026-12-10': [20], '2026-12-07': [50, 30] });

  test('seven days end today; the seven before end the day before them', () => {
    const o = overview(days, TODAY, 7);
    expect(o.days.map((d) => d.key)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16']);
    expect(o.points).toEqual({ value: 140, previous: 50 });
    expect(o.gamingMinutes).toEqual({ value: 120, previous: 30 });
    expect(o.activeDays).toEqual({ value: 3, previous: 1 });
    expect(o.average).toEqual({ value: 20, previous: 7 });
    // Two days with 60: the older.
    expect(o.best?.key).toBe('2026-12-14');
  });

  test('the change in percent, or nothing to compare with', () => {
    expect(changePercent({ value: 140, previous: 50 })).toBe(180);
    expect(changePercent({ value: 25, previous: 50 })).toBe(-50);
    expect(changePercent({ value: 5, previous: 0 })).toBeNull();
    expect(overview(new Map(), TODAY, 30).best).toBeNull();
  });

  test('twelve weeks of seven days, the sums kept', () => {
    const weeks = byWeek(overview(days, TODAY, 84).days);
    expect(weeks).toHaveLength(12);
    expect(weeks[11]).toEqual({ from: '2026-12-10', to: TODAY, points: 140, gamingMinutes: 120 });
    expect(weeks.reduce((s, w) => s + w.points, 0)).toBe(190);
  });
});

test('what the points came from: grouped, with time and share, the most first', () => {
  const shares = pointShares([act('read', 10, 30), act('run', 50), act('read', 20, 30), act('__task__', 20, 0, 'Zadanie'), act('__generated__', 0, 5, 'Szachy')], 3);
  expect(shares.map((s) => [s.typeName ?? s.type, s.points, s.minutes, s.count, s.share])).toEqual([
    ['run', 50, 60, 1, 0.5],
    ['read', 30, 60, 2, 0.3],
    ['Zadanie', 20, 0, 1, 0.2],
  ]);
  expect(pointShares([], 5)).toEqual([]);
});

test('weekday averages count only since the first log', () => {
  const averages = weekdayAverages(logs({ '2026-12-09': [10], '2026-12-14': [30], '2026-12-16': [50] }), TODAY, 84);
  // Monday 14.12 alone; Wednesdays 9.12 and 16.12.
  expect(averages).toEqual([30, 0, 30, 0, 0, 0, 0]);
  expect(weekdayAverages(new Map(), TODAY, 84)).toEqual([0, 0, 0, 0, 0, 0, 0]);
});

test('the map of weeks: Monday first, nothing after today, levels by quarters of the best day', () => {
  const weeks = heatWeeks(logs({ '2026-12-16': [100], '2026-12-15': [51], '2026-12-08': [10] }), TODAY, 3);
  expect(weeks.map((w) => w.length)).toEqual([7, 7, 3]);
  expect(weeks[2]!.map((d) => d.level)).toEqual([0, 3, 4]);
  expect(weeks[1]![1]).toMatchObject({ key: '2026-12-08', level: 1 });
});

test('since the beginning: days with points and the longest run of them', () => {
  expect(allTime(logs({ '2026-12-01': [5], '2026-12-02': [5], '2026-12-03': [5], '2026-12-05': [5], '2026-12-06': [0] }))).toEqual({ activeDays: 4, bestStreak: 3 });
  expect(allTime(new Map())).toEqual({ activeDays: 0, bestStreak: 0 });
});
