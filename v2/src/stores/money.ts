// Money, live (stage 3c): transactions, categories, the monthly limit, loans and
// the balance. The Money screen starts the listeners when it mounts and they stop a
// moment after it leaves (stores/shared.ts).
import { signal } from '@preact/signals';
import type { Loan } from '@/domain/loans';
import { historyStart, olderStart, type MoneyCategory } from '@/domain/money';
import { localDayKey } from '@/lib/dates';
import { watchHistory, type HistoryState, type MoneyHistory } from './moneyHistory';
import { SCREEN_GRACE_MS, sharedWatch } from './shared';

/** undefined = still loading. */
export interface MoneyState extends HistoryState {
  categories: readonly MoneyCategory[] | undefined;
  /** Grosze; 0 = no limit. */
  limit: number | undefined;
  loans: readonly Loan[] | undefined;
  /** Grosze; null = no money/balance document yet. */
  balance: number | null | undefined;
  failed: boolean;
}

const EMPTY: MoneyState = {
  txs: undefined,
  from: null,
  older: null,
  loadingOlder: false,
  categories: undefined,
  limit: undefined,
  loans: undefined,
  balance: undefined,
  failed: false,
};

export const money = signal<MoneyState>(EMPTY);

/** Start watching (or join the watch already running: the Money screen, Ex-us); call the result to leave. */
export const watchMoney = sharedWatch(start, SCREEN_GRACE_MS, () => money.peek().failed);

let history: MoneyHistory | null = null;
/** Asked for before the repositories have loaded. */
let wholeWanted = false;

/** The next older months, on request (rel-3): Money opens with the last few. */
export function loadOlderMoney(): void {
  const { older } = money.peek();
  if (older) history?.extend(olderStart(older));
}

/** Every transaction, for what has to look at all of them (repeated categories, Ex-us's search); `money.from` is then null. */
export function loadWholeMoney(): void {
  wholeWanted = true;
  history?.extend(null);
}

function start(uid: string): () => void {
  let stopped = false;
  const stops: Array<() => void> = [];
  const set = (patch: Partial<MoneyState>) => {
    if (!stopped) money.value = { ...money.value, ...patch };
  };
  const fail = () => set({ failed: true });
  void Promise.all([import('@/data/repos/money'), import('@/data/repos/loans'), import('@/data/repos/today')])
    .then(([moneyRepo, loansRepo, todayRepo]) => {
      if (stopped) return;
      const mine = watchHistory(
        {
          txs: (from, onChange, onError) => moneyRepo.watchMoneyTxs(uid, from, onChange, onError),
          older: (from, onChange, onError) => moneyRepo.watchOlderTxDay(uid, from, onChange, onError),
        },
        wholeWanted ? null : historyStart(localDayKey(new Date())),
        set,
        fail,
      );
      history = mine;
      stops.push(() => mine.stop());
      stops.push(
        moneyRepo.watchMoneyCategories(uid, (categories) => set({ categories }), fail),
        moneyRepo.watchMonthlyLimit(uid, (limit) => set({ limit }), fail),
        loansRepo.watchLoans(uid, (loans) => set({ loans }), fail),
        todayRepo.watchMoneyBalance(uid, (balance) => set({ balance }), fail),
      );
    })
    .catch(fail);
  return () => {
    stopped = true;
    history = null;
    wholeWanted = false;
    for (const stop of stops) stop();
    money.value = EMPTY;
  };
}
