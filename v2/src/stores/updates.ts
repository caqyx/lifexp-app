// The history of updates, live while its screen is open; the repository is loaded on
// first use.
import { UPDATES_SHOWN, type AppUpdate } from '@/domain/updates';

/** Returns the stop function. */
export function watchAppUpdates(onChange: (list: AppUpdate[]) => void, onError: () => void = () => {}): () => void {
  let stopped = false;
  let stop: (() => void) | null = null;
  void import('@/data/repos/updates')
    .then((repo) => {
      if (!stopped) stop = repo.watchUpdates(UPDATES_SHOWN, (list) => !stopped && onChange(list), onError);
    })
    .catch(onError);
  return () => {
    stopped = true;
    stop?.();
  };
}
