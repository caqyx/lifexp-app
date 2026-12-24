// The open canvas as the editors see it (nb-1): parsed items, one way to change them, and
// undo. Reads and writes go through the store and the service; this keeps the steps back.
import { useSignal } from '@preact/signals';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { inversePatch, NO_HISTORY, remember, step, type History, type Items, type Patch } from '@/domain/canvas';
import { t } from '@/i18n';
import { saveCanvas, type NewImage } from '@/services/canvas';
import { openCanvas, type OpenCanvas } from '@/stores/canvas';
import { showToast } from '@/ui/toast';

export interface CanvasDoc<T> {
  ready: boolean;
  failed: boolean;
  /** As of this render. */
  items: Items<T>;
  /** As of now, for a handler that runs before the next render. */
  now: () => Items<T>;
  /** false = it did not fit. */
  commit: (patch: Patch<T>, images?: readonly NewImage[]) => boolean;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

export function useCanvasDoc<T>(uid: string, noteId: string, parse: (json: string) => T | null, stringify: (item: T) => string): CanvasDoc<T> {
  const canvas = useMemo<OpenCanvas>(() => openCanvas(uid, noteId), [uid, noteId]);
  useEffect(() => () => canvas.close(), [canvas]);
  const history = useSignal<History<T>>(NO_HISTORY);

  // Each text is parsed once; an unchanged item stays the same object.
  const parsed = useRef(new Map<string, T | null>());
  const last = useRef<{ raw: unknown; items: Items<T> }>({ raw: null, items: new Map() });
  const read = (raw: Items<string> | undefined): Items<T> => {
    if (last.current.raw === raw) return last.current.items;
    const items = new Map<string, T>();
    for (const [id, json] of raw ?? []) {
      let item = parsed.current.get(json);
      if (item === undefined) parsed.current.set(json, (item = parse(json)));
      if (item !== null) items.set(id, item);
    }
    last.current = { raw, items };
    return items;
  };
  const now = () => read(canvas.items.peek());

  const write = (patch: Patch<T>, images: readonly NewImage[] = []): boolean => {
    if (patch.size === 0) return true;
    const result = saveCanvas(uid, noteId, canvas, new Map([...patch].map(([id, item]) => [id, item === null ? null : stringify(item)])), images);
    if (!result.ok) {
      showToast({ message: t('canvas.full'), tone: 'negative' });
      return false;
    }
    result.saved.catch(() => showToast({ message: t('notes.saveFailed'), tone: 'negative' }));
    return true;
  };
  const go = (way: 'undo' | 'redo') => {
    const next = step(history.peek(), now(), way);
    if (next && write(next.patch)) history.value = next.history;
  };

  const raw = canvas.items.value;
  return {
    ready: raw !== undefined,
    failed: canvas.failed.value,
    items: read(raw),
    now,
    commit(patch, images) {
      const back = inversePatch(now(), patch);
      if (patch.size === 0) return true;
      if (!write(patch, images)) return false;
      history.value = remember(history.peek(), back);
      return true;
    },
    undo: () => go('undo'),
    redo: () => go('redo'),
    canUndo: history.value.undo.length > 0,
    canRedo: history.value.redo.length > 0,
  };
}

/** Short and safe as a Firestore field name: letters and digits, a letter first. */
export function newItemId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return `i${Array.from(bytes, (b) => (b % 36).toString(36)).join('')}`;
}
