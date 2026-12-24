// The crash reports for the admin, live while their screen is open.
import type { StoredCrash } from '@/domain/crash';

/** How many of the newest the admin sees. */
export const CRASHES_SHOWN = 200;

/** Returns the stop function. */
export function watchLatestCrashes(onChange: (list: StoredCrash[]) => void, onError: () => void): () => void {
  let stopped = false;
  let stop: (() => void) | null = null;
  void import('@/data/repos/crashes')
    .then((repo) => {
      if (!stopped) stop = repo.watchCrashes(CRASHES_SHOWN, onChange, onError);
    })
    .catch(onError);
  return () => {
    stopped = true;
    stop?.();
  };
}
