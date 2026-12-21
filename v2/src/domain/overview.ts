// The statistics overview (st-1, owner 2026-12-21): one period against the one before
// it, from the day logs and the period's activities. Days are dailyLog keys; `today` is
// the key new entries go under. Pure.
import { addDays, weekOf } from '@/lib/dates';
import { GENERATED_TYPE, type Activity, type DayLog } from './activity';
import type { StatsDay, TopActivity } from './stats';

/** Days a period can cover: a week and a month by day, twelve weeks by week. */
export const PERIODS = [7, 30, 84] as const;
export type Period = (typeof PERIODS)[number];
/** The longest period: what the activities are loaded for. */
export const LONGEST: Period = 84;

export interface Compared {
  value: number;
  previous: number;
}

export interface Overview {
  points: Compared;
  gamingMinutes: Compared;
  activeDays: Compared;
  /** Points per day of the period, rounded. */
  average: Compared;
  best: StatsDay | null;
  /** Every day of the period, oldest first. */
  days: StatsDay[];
}

export function daysOf(logs: ReadonlyMap<string, DayLog>, last: string, count: number): StatsDay[] {
  return Array.from({ length: count }, (_, i) => {
    const key = addDays(last, i - count + 1);
    const log = logs.get(key);
    return { key, points: log?.pointsEarned ?? 0, gamingMinutes: log?.gamingMinutes ?? 0 };
  });
}

const total = (days: readonly StatsDay[], pick: (d: StatsDay) => number) => days.reduce((sum, d) => sum + pick(d), 0);

export function overview(logs: ReadonlyMap<string, DayLog>, today: string, period: Period): Overview {
  const days = daysOf(logs, today, period);
  const before = daysOf(logs, addDays(today, -period), period);
  const compare = (measure: (list: readonly StatsDay[]) => number): Compared => ({ value: measure(days), previous: measure(before) });
  const points = compare((list) => total(list, (d) => d.points));
  const best = days.reduce<StatsDay | null>((top, d) => (d.points > (top?.points ?? 0) ? d : top), null);
  return {
    points,
    gamingMinutes: compare((list) => total(list, (d) => d.gamingMinutes)),
    activeDays: compare((list) => list.filter((d) => d.points > 0).length),
    average: { value: Math.round(points.value / period), previous: Math.round(points.previous / period) },
    best,
    days,
  };
}

/** The change in whole percent; null when there is nothing to compare with. */
export function changePercent({ value, previous }: Compared): number | null {
  return previous === 0 ? null : Math.round(((value - previous) / previous) * 100);
}

export interface WeekSum {
  from: string;
  to: string;
  points: number;
  gamingMinutes: number;
}

/** Days joined by seven, the last week ending on the last day. */
export function byWeek(days: readonly StatsDay[]): WeekSum[] {
  const weeks: WeekSum[] = [];
  for (let end = days.length; end > 0; end -= 7) {
    const week = days.slice(Math.max(0, end - 7), end);
    weeks.unshift({
      from: week[0]!.key,
      to: week[week.length - 1]!.key,
      points: total(week, (d) => d.points),
      gamingMinutes: total(week, (d) => d.gamingMinutes),
    });
  }
  return weeks;
}

export interface Share extends TopActivity {
  minutes: number;
  /** Of the points of all the activities given, 0–1. */
  share: number;
}

/** What the points came from, the most first; what is past `max` groups is not listed. */
export function pointShares(activities: readonly Activity[], max: number): Share[] {
  const groups = new Map<string, Share>();
  let all = 0;
  for (const a of activities) {
    if (!a.type) continue;
    all += a.points;
    const key = a.type === GENERATED_TYPE ? `${a.type}:${a.typeName ?? ''}` : a.type;
    const group = groups.get(key) ?? { type: a.type, typeName: a.typeName, count: 0, points: 0, minutes: 0, share: 0 };
    groups.set(key, { ...group, count: group.count + 1, points: group.points + a.points, minutes: group.minutes + a.duration });
  }
  return [...groups.values()]
    .map((g) => ({ ...g, share: all > 0 ? g.points / all : 0 }))
    .sort((a, b) => b.points - a.points || b.count - a.count)
    .slice(0, max);
}

/** Average points of each weekday, Monday first; days before the first log do not count. */
export function weekdayAverages(logs: ReadonlyMap<string, DayLog>, today: string, days: number): number[] {
  const first = [...logs.keys()].sort()[0];
  const sums = Array.from({ length: 7 }, () => ({ points: 0, days: 0 }));
  if (first) {
    for (const day of daysOf(logs, today, days)) {
      if (day.key < first) continue;
      const slot = sums[weekOf(day.key).indexOf(day.key)]!;
      slot.points += day.points;
      slot.days += 1;
    }
  }
  return sums.map((s) => (s.days ? Math.round(s.points / s.days) : 0));
}

export interface HeatDay extends StatsDay {
  /** 0 = nothing, 1–4 by quarters of the best day shown. */
  level: 0 | 1 | 2 | 3 | 4;
}

/** The last `weeks` calendar weeks (Monday first), up to today: a column per week. */
export function heatWeeks(logs: ReadonlyMap<string, DayLog>, today: string, weeks: number): HeatDay[][] {
  const monday = weekOf(today)[0]!;
  const columns = Array.from({ length: weeks }, (_, i) => weekOf(addDays(monday, (i - weeks + 1) * 7)).filter((key) => key <= today));
  const points = (key: string) => logs.get(key)?.pointsEarned ?? 0;
  const max = Math.max(0, ...columns.flat().map(points));
  return columns.map((keys) =>
    keys.map((key) => {
      const value = points(key);
      const level = value > 0 ? (Math.min(4, Math.max(1, Math.ceil((value / max) * 4))) as 1 | 2 | 3 | 4) : 0;
      return { key, points: value, gamingMinutes: logs.get(key)?.gamingMinutes ?? 0, level };
    }),
  );
}

export interface AllTime {
  activeDays: number;
  /** The longest run of days with points. */
  bestStreak: number;
}

export function allTime(logs: ReadonlyMap<string, DayLog>): AllTime {
  const active = [...logs].filter(([, log]) => log.pointsEarned > 0).map(([key]) => key).sort();
  let bestStreak = 0;
  let run = 0;
  let last: string | null = null;
  for (const key of active) {
    run = last !== null && addDays(last, 1) === key ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
    last = key;
  }
  return { activeDays: active.length, bestStreak };
}
