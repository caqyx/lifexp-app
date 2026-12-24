// One open canvas (nb-1): what the server's copy says, with this screen's own changes on
// top until they come back in it, so nothing jumps to an old place for a frame.
import { signal, type ReadonlySignal } from '@preact/signals';

export type CanvasItems = ReadonlyMap<string, string>;

export interface OpenCanvas {
  /** undefined = still loading. */
  items: ReadonlySignal<CanvasItems | undefined>;
  failed: ReadonlySignal<boolean>;
  /** Shows a change at once; call the result when it is saved (or was refused): from then on the server's copy counts. */
  show: (changes: ReadonlyMap<string, string | null>) => () => void;
  close: () => void;
}

type Watch = (onChange: (items: Map<string, string>) => void, onError: () => void) => () => void;

export function openCanvasWith(watch: Watch): OpenCanvas {
  const items = signal<CanvasItems | undefined>(undefined);
  const failed = signal(false);
  let base: CanvasItems = new Map();
  let ready = false;
  let run = 0;
  const own = new Map<string, { json: string | null; run: number }>();

  const publish = () => {
    if (!ready) return;
    const next = new Map(base);
    for (const [id, { json }] of own) {
      if (json === null) next.delete(id);
      else next.set(id, json);
    }
    items.value = next;
  };
  const stop = watch(
    (list) => {
      base = list;
      ready = true;
      // It has arrived: from here the server's copy may change it.
      for (const [id, { json }] of own) if ((list.get(id) ?? null) === json) own.delete(id);
      failed.value = false;
      publish();
    },
    () => (failed.value = true),
  );
  return {
    items,
    failed,
    show(changes) {
      const mine = ++run;
      for (const [id, json] of changes) own.set(id, { json, run: mine });
      publish();
      return () => {
        for (const id of changes.keys()) if (own.get(id)?.run === mine) own.delete(id);
        publish();
      };
    },
    close: stop,
  };
}

/** The repository is loaded on first use, as every store does. */
export function openCanvas(uid: string, noteId: string): OpenCanvas {
  return openCanvasWith((onChange, onError) => {
    let stopped = false;
    let stop: (() => void) | null = null;
    void import('@/data/repos/canvas')
      .then((repo) => {
        if (!stopped) stop = repo.watchCanvas(uid, noteId, onChange, onError);
      })
      .catch(onError);
    return () => {
      stopped = true;
      stop?.();
    };
  });
}
