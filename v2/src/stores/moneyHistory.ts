// The transactions Money holds (rel-3): the last months at first, older ones when asked
// for. A longer list replaces the shorter one only once it is here, so nothing blinks.
import type { MoneyTx } from '@/domain/money';

export interface HistoryState {
  /** Those dated `from` or later; undefined = still loading. */
  txs: readonly MoneyTx[] | undefined;
  /** The first day loaded; null = every transaction (once `txs` is there). */
  from: string | null;
  /** The day of the newest transaction before `from`: there is more to load. */
  older: string | null;
  /** Older ones are on their way. */
  loadingOlder: boolean;
}

type OnError = (error: unknown) => void;

export interface HistorySources {
  txs(from: string | null, onChange: (txs: MoneyTx[]) => void, onError: OnError): () => void;
  older(from: string, onChange: (day: string | null) => void, onError: OnError): () => void;
}

export interface MoneyHistory {
  /** Loads back to `from` (null = everything); less than there is already does nothing. */
  extend(from: string | null): void;
  stop(): void;
}

export function watchHistory(sources: HistorySources, first: string | null, set: (patch: Partial<HistoryState>) => void, onError: OnError): MoneyHistory {
  let wanted = first;
  let run = 0;
  let shown = false;
  /** Listeners of the list on screen, then of the one on its way. */
  let current: (() => void)[] = [];
  let next: (() => void)[] = [];
  const stopAll = (list: (() => void)[]) => list.splice(0).forEach((stop) => stop());

  const load = (from: string | null) => {
    wanted = from;
    const mine = ++run;
    stopAll(next);
    /** What is left before `from`; null until this load's own answer (the previous one's is about a later day). */
    let left: string | null = null;
    let here = false;
    const arrived = (txs: MoneyTx[]) => {
      if (mine !== run) return;
      if (next.length > 0) {
        stopAll(current);
        [current, next] = [next, current];
      }
      shown = true;
      here = true;
      set({ txs, from, older: left, loadingOlder: false });
    };
    const olderChanged = (day: string | null) => {
      left = day;
      if (mine === run && here) set({ older: day });
    };
    const failed = (error: unknown) => {
      if (mine !== run) return;
      // The list on screen stays good without the older part.
      if (shown) set({ loadingOlder: false });
      else onError(error);
    };
    if (shown) set({ loadingOlder: true });
    // Kept before anything answers: an answer from the cache may come at once.
    const started: (() => void)[] = [() => undefined];
    next = started;
    started.push(sources.txs(from, arrived, failed));
    if (from !== null) started.push(sources.older(from, olderChanged, failed));
  };
  load(first);

  return {
    extend(from) {
      if (wanted === null || (from !== null && from >= wanted)) return;
      load(from);
    },
    stop() {
      run += 1;
      stopAll(current);
      stopAll(next);
    },
  };
}
