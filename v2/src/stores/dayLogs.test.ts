import { describe, expect, test, vi } from 'vitest';
import type { DayLog } from '@/domain/activity';
import { calculateStreak, STREAK_WINDOW_DAYS } from '@/domain/streak';
import { addDays } from '@/lib/dates';
import { watchStreakDays } from './dayLogs';

const TODAY = '2026-12-24';
const now = () => new Date(2026, 11, 24, 12);
const log = (pointsEarned: number): DayLog => ({ pointsEarned, gamingMinutes: 0 });

/** An account with points on each of the days `ago`; the watch answers at once or a tick later. */
function account(ago: number[], late = false) {
  const all = new Map(ago.map((n) => [addDays(TODAY, -n), log(10)]));
  const froms: string[] = [];
  let live = 0;
  const watch = (from: string, onChange: (days: Map<string, DayLog>) => void) => {
    froms.push(from);
    live += 1;
    const answer = () => onChange(new Map([...all].filter(([day]) => day >= from)));
    if (late) queueMicrotask(answer);
    else answer();
    return () => void (live -= 1);
  };
  return { watch, froms, live: () => live };
}
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const streak = (days: ReadonlyMap<string, DayLog>) => calculateStreak(new Set(days.keys()), TODAY, false).days;

describe.each([false, true])('day logs for the streak (answers later: %s)', (late) => {
  test('a short streak reads the window only', async () => {
    const { watch, froms, live } = account([0, 1, 2, 200], late);
    const shown = vi.fn();
    watchStreakDays(watch, shown, now);
    await Promise.resolve();
    expect(froms).toEqual([addDays(TODAY, -STREAK_WINDOW_DAYS)]);
    expect(shown).toHaveBeenCalledTimes(1);
    expect(live()).toBe(1);
  });

  test.each([59, 60, 61, 100, 179, 181, 700])('a streak of %i days is exact, and only the right length is ever shown', async (length) => {
    const { watch, live } = account(range(length), late);
    const lengths: number[] = [];
    const stop = watchStreakDays(watch, (days) => lengths.push(streak(days)), now);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(lengths).toEqual([length]);
    expect(live()).toBe(1);
    stop();
    expect(live()).toBe(0);
  });

  test('a gap a freeze bridges near the edge still counts the days behind it', async () => {
    const days = range(90).filter((n) => n !== STREAK_WINDOW_DAYS - 1);
    const { watch } = account(days, late);
    const shown = vi.fn<(d: Map<string, DayLog>) => void>();
    watchStreakDays(watch, shown, now);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(calculateStreak(new Set(shown.mock.lastCall![0].keys()), TODAY, true).days).toBe(89);
  });
});
