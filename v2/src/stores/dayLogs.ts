// The day logs Today needs (rel-3): the last weeks, and as many more as the streak goes
// back, so its length is exact without reading every day since the account began.
import { activeDays, type DayLog } from '@/domain/activity';
import { STREAK_WINDOW_DAYS, streakReaches } from '@/domain/streak';
import { addDays, localDayKey } from '@/lib/dates';

/** Starts one listener for the days from `from` on. */
type WatchFrom = (from: string, onChange: (days: Map<string, DayLog>) => void) => () => void;

export function watchStreakDays(watchFrom: WatchFrom, onChange: (days: Map<string, DayLog>) => void, now = () => new Date()): () => void {
  let stop: (() => void) | null = null;
  let current = 0;
  const start = (count: number) => {
    const mine = ++current;
    stop?.();
    const from = addDays(localDayKey(now()), -count);
    const mineStop = watchFrom(from, (days) => {
      if (mine !== current) return;
      // Too short for this streak: read further back before showing a wrong length.
      if (streakReaches(activeDays(days), localDayKey(now()), from)) start(count * 3);
      else onChange(days);
    });
    // The first answer may come at once and start a longer watch before this one has its stop.
    if (mine === current) stop = mineStop;
    else mineStop();
  };
  start(STREAK_WINDOW_DAYS);
  return () => {
    current += 1;
    stop?.();
  };
}
