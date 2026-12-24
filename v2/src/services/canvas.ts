// Saving a mind map or a whiteboard (nb-1): every change is written as it is made, so
// there is no save button. It shows at once; offline Firestore keeps it.
import { readImage, removeImagesOf, writeCanvas, type NewImage } from '@/data/repos/canvas';
import { CANVAS_BYTES_MAX, applyPatch, canvasBytes } from '@/domain/canvas';
import type { OpenCanvas } from '@/stores/canvas';

export type { NewImage };

export type CanvasSave = { ok: true; saved: Promise<void> } | { ok: false; problem: 'full' };

export function saveCanvas(
  uid: string,
  noteId: string,
  canvas: OpenCanvas,
  changes: ReadonlyMap<string, string | null>,
  images: readonly NewImage[] = [],
  now = new Date(),
): CanvasSave {
  const items = canvas.items.peek() ?? new Map<string, string>();
  const next = canvasBytes(applyPatch(items, changes));
  // Taking things away is always allowed, also from a canvas that is too full.
  if (next > CANVAS_BYTES_MAX && next > canvasBytes(items)) return { ok: false, problem: 'full' };
  const settle = canvas.show(changes);
  return { ok: true, saved: writeCanvas(uid, noteId, changes, images, now).finally(settle) };
}

export const loadImage = (uid: string, id: string): Promise<Blob | null> => readImage(uid, id);

const DAY_MS = 86_400_000;
/** Images no longer on the board, a day after they were added: until then an undo may bring one back. */
export function clearLostImages(uid: string, noteId: string, used: ReadonlySet<string>, now = new Date()): Promise<void> {
  return removeImagesOf(uid, noteId, used, new Date(now.getTime() - DAY_MS));
}
