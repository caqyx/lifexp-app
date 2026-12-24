// Live data behind the Today screen (stage 2a). The screen starts the listeners when
// it mounts and they stop a moment after it leaves (stores/shared.ts); each source fills
// in on its own, so the page shows what has arrived instead of waiting for everything.
import { signal } from '@preact/signals';
import type { Activity, ActivityDef, DayLog } from '@/domain/activity';
import type { ChoreDef, ChoreEntry } from '@/domain/chores';
import type { MoneyTx } from '@/domain/money';
import { localDayKey } from '@/lib/dates';
import { watchStreakDays } from './dayLogs';
import { SCREEN_GRACE_MS, sharedWatch } from './shared';

/** undefined = still loading. */
export interface TodaySources {
  /** The last weeks and as far back as the streak goes (stores/dayLogs), not every day. */
  days: ReadonlyMap<string, DayLog> | undefined;
  recent: readonly Activity[] | undefined;
  /** What can be logged, in v1's order. */
  activityDefs: readonly ActivityDef[] | undefined;
  activityNames: ReadonlyMap<string, string> | undefined;
  /** Grosze; null = no money/balance document. */
  balance: number | null | undefined;
  /** This month's Money transactions (the local month in which the watch began, and later). */
  monthTxs: readonly MoneyTx[] | undefined;
  choreDefs: readonly ChoreDef[] | undefined;
  /** Every unpaid chore entry. */
  choreEntries: readonly ChoreEntry[] | undefined;
  failed: boolean;
}

const EMPTY: TodaySources = {
  days: undefined,
  recent: undefined,
  activityDefs: undefined,
  activityNames: undefined,
  balance: undefined,
  monthTxs: undefined,
  choreDefs: undefined,
  choreEntries: undefined,
  failed: false,
};

export const today = signal<TodaySources>(EMPTY);

/** v1's dashboard shows the last five activities. */
export const RECENT_COUNT = 5;

const repos = () => Promise.all([import('@/data/repos/today'), import('@/data/repos/activities')]);

/**
 * Fetches the repositories' code before the screen mounts (app/registry.ts preloadRoute):
 * at start they arrive while the profile loads, not one round trip after it.
 */
export function preloadToday(): void {
  repos().catch(() => undefined);
}

/** Start watching (or join the watch already running: Today, Ex-us); call the result to leave. */
export const watchToday = sharedWatch(start, SCREEN_GRACE_MS, () => today.peek().failed);

function start(uid: string): () => void {
  today.value = EMPTY;
  let stopped = false;
  const stops: (() => void)[] = [];
  const set = (patch: Partial<TodaySources>) => {
    if (!stopped) today.value = { ...today.value, ...patch };
  };
  const fail = () => set({ failed: true });

  void repos()
    .then(([repo, activities]) => {
      if (stopped) return;
      stops.push(
        watchStreakDays((from, onChange) => repo.watchDayLogs(uid, from, onChange, fail), (days) => set({ days })),
        repo.watchRecentActivities(uid, RECENT_COUNT, (recent) => set({ recent }), fail),
        activities.watchActivityDefs(
          uid,
          (activityDefs) => set({ activityDefs, activityNames: new Map(activityDefs.map((d) => [d.id, d.name])) }),
          fail,
        ),
        repo.watchMoneyBalance(uid, (balance) => set({ balance }), fail),
        repo.watchMoneySince(uid, `${localDayKey(new Date()).slice(0, 7)}-01`, (monthTxs) => set({ monthTxs }), fail),
        repo.watchChoreDefs(uid, (choreDefs) => set({ choreDefs }), fail),
        repo.watchChoreEntries(uid, (choreEntries) => set({ choreEntries }), fail),
      );
    })
    .catch(fail);

  return () => {
    stopped = true;
    for (const stop of stops) stop();
  };
}
