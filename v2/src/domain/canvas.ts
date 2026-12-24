// What a whiteboard and a mind map share (nb-1, owner 2026-12-27): items by id, changes
// that can be undone, and the view of an endless plane. Pure: drawing and storage are
// elsewhere (features/notes/canvas, data/repos/canvas).

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point {
  w: number;
  h: number;
}

export interface Size {
  w: number;
  h: number;
}

export type Items<T> = ReadonlyMap<string, T>;
/** The new value of each changed item; null = the item goes. */
export type Patch<T> = ReadonlyMap<string, T | null>;

export function applyPatch<T>(items: Items<T>, patch: Patch<T>): Map<string, T> {
  const next = new Map(items);
  for (const [id, item] of patch) {
    if (item === null) next.delete(id);
    else next.set(id, item);
  }
  return next;
}

/** The patch that takes `patch` back, for the items as they are before it. */
export function inversePatch<T>(items: Items<T>, patch: Patch<T>): Map<string, T | null> {
  return new Map([...patch.keys()].map((id) => [id, items.get(id) ?? null]));
}

/** Steps kept for undo. */
const HISTORY_MAX = 100;

export interface History<T> {
  undo: readonly Patch<T>[];
  redo: readonly Patch<T>[];
}

export const NO_HISTORY: History<never> = { undo: [], redo: [] };

export function remember<T>(history: History<T>, back: Patch<T>): History<T> {
  return { undo: [...history.undo, back].slice(-HISTORY_MAX), redo: [] };
}

/** One step back or forward: the patch to apply and the history after it; null when there is none. */
export function step<T>(history: History<T>, items: Items<T>, way: 'undo' | 'redo'): { patch: Patch<T>; history: History<T> } | null {
  const patch = history[way].at(-1);
  if (!patch) return null;
  const back = inversePatch(items, patch);
  return {
    patch,
    history:
      way === 'undo'
        ? { undo: history.undo.slice(0, -1), redo: [...history.redo, back] }
        : { undo: [...history.undo, back], redo: history.redo.slice(0, -1) },
  };
}

// ── The view: screen = (world − origin) × scale ──

export interface View extends Point {
  scale: number;
}

export const SCALE_MIN = 0.1;
export const SCALE_MAX = 4;

export const toWorld = (view: View, p: Point): Point => ({ x: view.x + p.x / view.scale, y: view.y + p.y / view.scale });
export const toScreen = (view: View, p: Point): Point => ({ x: (p.x - view.x) * view.scale, y: (p.y - view.y) * view.scale });

/** Moves by screen pixels: the plane follows the finger. */
export const panBy = (view: View, dx: number, dy: number): View => ({ ...view, x: view.x - dx / view.scale, y: view.y - dy / view.scale });

/** Zooms so that what is under `at` (screen) stays under it. */
export function zoomAt(view: View, at: Point, factor: number): View {
  const scale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, view.scale * factor));
  const under = toWorld(view, at);
  return { x: under.x - at.x / scale, y: under.y - at.y / scale, scale };
}

/** The whole `rect` in a screen of `size`, centred; never larger than life. */
export function fitTo(rect: Rect, size: Size, padding: Point = { x: 48, y: 48 }): View {
  const room = { w: Math.max(1, size.w - 2 * padding.x), h: Math.max(1, size.h - 2 * padding.y) };
  const scale = Math.min(1, Math.max(SCALE_MIN, Math.min(room.w / Math.max(1, rect.w), room.h / Math.max(1, rect.h))));
  return { x: rect.x + rect.w / 2 - size.w / 2 / scale, y: rect.y + rect.h / 2 - size.h / 2 / scale, scale };
}

// ── Rectangles ──

export const centreOf = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
export const contains = (r: Rect, p: Point, margin = 0): boolean =>
  p.x >= r.x - margin && p.x <= r.x + r.w + margin && p.y >= r.y - margin && p.y <= r.y + r.h + margin;
export const intersects = (a: Rect, b: Rect): boolean => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

/** The rectangle between two corners, whichever way it was drawn. */
export const rectOf = (a: Point, b: Point): Rect => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

export function union(rects: Iterable<Rect>): Rect | null {
  let out: { x0: number; y0: number; x1: number; y1: number } | null = null;
  for (const r of rects) {
    out = out
      ? { x0: Math.min(out.x0, r.x), y0: Math.min(out.y0, r.y), x1: Math.max(out.x1, r.x + r.w), y1: Math.max(out.y1, r.y + r.h) }
      : { x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h };
  }
  return out && { x: out.x0, y: out.y0, w: out.x1 - out.x0, h: out.y1 - out.y0 };
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const along = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - a.x - along * dx, p.y - a.y - along * dy);
}

// ── Limits: a canvas is one Firestore document (1 MiB) ──

export const CANVAS_BYTES_MAX = 900_000;

/** What the items take in the document: each is stored as JSON text under its id. */
export function canvasBytes(stored: Items<string>): number {
  let bytes = 0;
  for (const [id, json] of stored) {
    bytes += id.length + 2;
    // UTF-8: enough to count without encoding (Polish letters 2 bytes, emoji 4).
    for (let i = 0; i < json.length; i++) bytes += json.charCodeAt(i) < 0x80 ? 1 : json.charCodeAt(i) < 0x800 ? 2 : 3;
  }
  return bytes;
}

/** Colours by name, so they read well in every theme (features/notes/canvas/palette). */
export const CANVAS_COLORS = ['ink', 'violet', 'teal', 'green', 'yellow', 'orange', 'red', 'pink'] as const;
export type CanvasColor = (typeof CANVAS_COLORS)[number];
export const canvasColor = (value: unknown, fallback: CanvasColor = 'ink'): CanvasColor =>
  (CANVAS_COLORS as readonly unknown[]).includes(value) ? (value as CanvasColor) : fallback;

export const finite = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
/** Tenths are enough for a pixel and keep the document small. */
export const rounded = (n: number): number => Math.round(n * 10) / 10;
