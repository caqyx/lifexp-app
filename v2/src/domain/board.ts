// The whiteboard's items (nb-1): strokes, sticky notes, text, shapes, arrows that hold on
// to what they connect, and images. Coordinates are the plane's own pixels at 100%.
import {
  canvasColor,
  centreOf,
  contains,
  distanceToSegment,
  finite,
  intersects,
  rounded,
  union,
  type CanvasColor,
  type Items,
  type Patch,
  type Point,
  type Rect,
} from './canvas';

export const BOARD_TEXT_MAX = 1000;
export const BOARD_IMAGES_MAX = 20;
export const SHAPE_KINDS = ['rect', 'ellipse', 'diamond'] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];
/** Pen widths; the highlighter draws them wider and see-through. */
export const STROKE_WIDTHS = [2, 4, 8] as const;

interface Base {
  /** Higher is in front. */
  z: number;
  color: CanvasColor;
}

export interface Stroke extends Base, Point {
  type: 'stroke';
  /** From (x, y), as encodePoints writes them. */
  points: string;
  width: number;
  highlighter: boolean;
}
interface Texted {
  text: string;
  /** The task made of it (Plan). */
  task?: string;
}
export interface Sticky extends Base, Rect, Texted {
  type: 'sticky';
}
/** Free text; its height follows the text (features/notes/canvas), kept so bounds need no font. */
export interface TextItem extends Base, Rect, Texted {
  type: 'text';
  size: number;
}
export interface Shape extends Base, Rect, Texted {
  type: 'shape';
  shape: ShapeKind;
}
/** An end: on an item (then x, y are where it was last), or a free point. */
export interface ArrowEnd extends Point {
  on?: string;
}
export interface Arrow extends Base {
  type: 'arrow';
  from: ArrowEnd;
  to: ArrowEnd;
}
export interface ImageItem extends Base, Rect {
  type: 'image';
  /** The document in noteImages. */
  image: string;
}

export type BoardItem = Stroke | Sticky | TextItem | Shape | Arrow | ImageItem;
export type BoxItem = Sticky | TextItem | Shape | ImageItem;
export type TextedItem = Sticky | TextItem | Shape;
export type Board = Items<BoardItem>;

export const isBox = (item: BoardItem): item is BoxItem => item.type !== 'stroke' && item.type !== 'arrow';
export const isTexted = (item: BoardItem): item is TextedItem => item.type === 'sticky' || item.type === 'text' || item.type === 'shape';

// ── Strokes ──

/** Half pixels as whole numbers, each point as the step from the one before: "0,0 3,-1 …". */
export function encodePoints(points: readonly Point[]): string {
  let px = 0;
  let py = 0;
  return points
    .map((p) => {
      const x = Math.round(p.x * 2);
      const y = Math.round(p.y * 2);
      const step = `${x - px},${y - py}`;
      px = x;
      py = y;
      return step;
    })
    .join(' ');
}

const decoded = new Map<string, Point[]>();
/** The points relative to the stroke's (x, y); decoded once, since every frame draws them. */
export function decodePoints(text: string): readonly Point[] {
  const known = decoded.get(text);
  if (known) return known;
  let x = 0;
  let y = 0;
  const points: Point[] = [];
  for (const pair of text.split(' ')) {
    const [dx, dy] = pair.split(',').map(Number);
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) continue;
    x += dx!;
    y += dy!;
    points.push({ x: x / 2, y: y / 2 });
  }
  if (decoded.size > 4000) decoded.clear();
  decoded.set(text, points);
  return points;
}

/** Ramer–Douglas–Peucker: the same line within `tolerance`, with far fewer points. */
export function simplify(points: readonly Point[], tolerance: number): Point[] {
  if (points.length < 3) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const ranges: [number, number][] = [[0, points.length - 1]];
  for (let range = ranges.pop(); range; range = ranges.pop()) {
    const [a, b] = range;
    let far = -1;
    let most = tolerance;
    for (let i = a + 1; i < b; i++) {
      const d = distanceToSegment(points[i]!, points[a]!, points[b]!);
      if (d > most) [far, most] = [i, d];
    }
    if (far < 0) continue;
    keep[far] = 1;
    ranges.push([a, far], [far, b]);
  }
  return points.filter((_, i) => keep[i]);
}

export function strokeOf(points: readonly Point[], tolerance: number, look: Pick<Stroke, 'color' | 'width' | 'highlighter' | 'z'>): Stroke | null {
  const [first] = points;
  if (!first) return null;
  const line = simplify(points, tolerance).map((p) => ({ x: p.x - first.x, y: p.y - first.y }));
  return { type: 'stroke', x: rounded(first.x), y: rounded(first.y), points: encodePoints(line), ...look };
}

export const strokeWidth = (s: Pick<Stroke, 'width' | 'highlighter'>): number => (s.highlighter ? s.width * 4 : s.width);

// ── Geometry ──

const edgePoint = (box: BoxItem, towards: Point): Point => {
  const c = centreOf(box);
  const dx = towards.x - c.x;
  const dy = towards.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const x = Math.abs(dx) / (box.w / 2);
  const y = Math.abs(dy) / (box.h / 2);
  const shape = box.type === 'shape' ? box.shape : 'rect';
  const reach = Math.min(1, 1 / (shape === 'ellipse' ? Math.hypot(x, y) : shape === 'diamond' ? x + y : Math.max(x, y)));
  return { x: c.x + dx * reach, y: c.y + dy * reach };
};

/** Where the arrow's line starts and ends: at the edge of what it holds on to. */
export function arrowLine(board: Board, arrow: Arrow): [Point, Point] {
  const box = (end: ArrowEnd) => {
    const item = end.on === undefined ? undefined : board.get(end.on);
    return item && isBox(item) ? item : null;
  };
  const from = box(arrow.from);
  const to = box(arrow.to);
  const start = from ? centreOf(from) : arrow.from;
  const end = to ? centreOf(to) : arrow.to;
  return [from ? edgePoint(from, end) : { x: start.x, y: start.y }, to ? edgePoint(to, start) : { x: end.x, y: end.y }];
}

export function boundsOf(board: Board, item: BoardItem): Rect {
  if (item.type === 'arrow') {
    const [a, b] = arrowLine(board, item);
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  }
  if (item.type === 'stroke') {
    const half = strokeWidth(item) / 2;
    const line = union(decodePoints(item.points).map((p) => ({ ...p, w: 0, h: 0 }))) ?? { x: 0, y: 0, w: 0, h: 0 };
    return { x: item.x + line.x - half, y: item.y + line.y - half, w: line.w + 2 * half, h: line.h + 2 * half };
  }
  return { x: item.x, y: item.y, w: item.w, h: item.h };
}

export const boardBounds = (board: Board, ids: Iterable<string> = board.keys()): Rect | null =>
  union([...ids].flatMap((id) => (board.has(id) ? [boundsOf(board, board.get(id)!)] : [])));

/** Back to front. */
export const inOrder = (board: Board): [string, BoardItem][] => [...board].sort((a, b) => a[1].z - b[1].z || (a[0] < b[0] ? -1 : 1));

function touches(board: Board, item: BoardItem, p: Point, margin: number): boolean {
  if (item.type === 'arrow') {
    const [a, b] = arrowLine(board, item);
    return distanceToSegment(p, a, b) <= margin + 4;
  }
  if (item.type === 'stroke') {
    if (!contains(boundsOf(board, item), p, margin)) return false;
    const reach = strokeWidth(item) / 2 + margin;
    const points = decodePoints(item.points);
    const at = { x: p.x - item.x, y: p.y - item.y };
    if (points.length === 1) return Math.hypot(at.x - points[0]!.x, at.y - points[0]!.y) <= reach;
    return points.some((q, i) => i > 0 && distanceToSegment(at, points[i - 1]!, q) <= reach);
  }
  return contains(item, p, margin / 2);
}

/** The front item at a point; `only` narrows what counts (the eraser, an arrow's end). */
export function itemAt(board: Board, p: Point, margin: number, only: (item: BoardItem) => boolean = () => true): string | null {
  for (const [id, item] of inOrder(board).reverse()) if (only(item) && touches(board, item, p, margin)) return id;
  return null;
}

export const itemsIn = (board: Board, area: Rect): string[] => [...board].filter(([, item]) => intersects(boundsOf(board, item), area)).map(([id]) => id);

export const frontZ = (board: Board): number => Math.max(0, ...[...board.values()].map((i) => i.z)) + 1;

// ── Changes ──

export function moveItems(board: Board, ids: Iterable<string>, dx: number, dy: number): Map<string, BoardItem> {
  const patch = new Map<string, BoardItem>();
  const moved = new Set(ids);
  const by = <P extends Point>(p: P): P => ({ ...p, x: rounded(p.x + dx), y: rounded(p.y + dy) });
  for (const id of moved) {
    const item = board.get(id);
    if (!item) continue;
    // A held end goes with what holds it, not with the arrow.
    if (item.type === 'arrow') patch.set(id, { ...item, from: item.from.on ? item.from : by(item.from), to: item.to.on ? item.to : by(item.to) });
    else patch.set(id, by(item));
  }
  return patch;
}

export const BOX_MIN = 40;

/** Dragging the lower right corner; an image keeps its proportions. */
export function resizeItem(item: BoxItem, corner: Point): BoxItem {
  const w = Math.max(BOX_MIN, corner.x - item.x);
  const h = Math.max(BOX_MIN, corner.y - item.y);
  if (item.type !== 'image') return { ...item, w: rounded(w), h: rounded(h) };
  const scale = Math.max(w / item.w, h / item.h, BOX_MIN / Math.min(item.w, item.h));
  return { ...item, w: rounded(item.w * scale), h: rounded(item.h * scale) };
}

/** The items and the arrows that would be left holding on to nothing. */
export function deleteItems(board: Board, ids: Iterable<string>): Map<string, null> {
  const gone = new Set(ids);
  for (const [id, item] of board) {
    if (item.type === 'arrow' && ((item.from.on && gone.has(item.from.on)) || (item.to.on && gone.has(item.to.on)))) gone.add(id);
  }
  return new Map([...gone].map((id) => [id, null]));
}

/** Copies a little lower right, in front; an arrow holds on to the copies of what it held. */
export function duplicateItems(board: Board, ids: Iterable<string>, newId: () => string, offset = 24): Map<string, BoardItem> {
  const chosen = inOrder(board).filter(([id]) => new Set(ids).has(id));
  const copies = new Map(chosen.map(([id]) => [id, newId()]));
  let z = frontZ(board);
  const end = (e: ArrowEnd): ArrowEnd => {
    const on = e.on === undefined ? undefined : (copies.get(e.on) ?? e.on);
    return { x: e.x + offset, y: e.y + offset, ...(on === undefined ? {} : { on }) };
  };
  return new Map(
    chosen.map(([id, item]) => {
      const copy: BoardItem = item.type === 'arrow' ? { ...item, from: end(item.from), to: end(item.to) } : { ...item, x: item.x + offset, y: item.y + offset };
      if (isTexted(copy)) delete copy.task;
      return [copies.get(id)!, { ...copy, z: z++ }];
    }),
  );
}

export function toFront(board: Board, ids: Iterable<string>): Map<string, BoardItem> {
  let z = frontZ(board);
  const chosen = new Set(ids);
  return new Map(inOrder(board).filter(([id]) => chosen.has(id)).map(([id, item]) => [id, { ...item, z: z++ }]));
}

export function recolour(board: Board, ids: Iterable<string>, color: CanvasColor): Patch<BoardItem> {
  return new Map([...ids].flatMap((id) => (board.has(id) ? [[id, { ...board.get(id)!, color }] as const] : [])));
}

// ── Storage: one JSON text per item ──

export const boardItemJson = (item: BoardItem): string => JSON.stringify(item);

/** null for anything this version does not understand: it is left out, not lost. */
export function boardItemFrom(json: string): BoardItem | null {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const base: Base = { z: finite(raw.z) ?? 0, color: canvasColor(raw.color) };
  if (raw.type === 'arrow') {
    const from = endFrom(raw.from);
    const to = endFrom(raw.to);
    return from && to ? { type: 'arrow', from, to, ...base } : null;
  }
  const [x, y] = [finite(raw.x), finite(raw.y)];
  if (x === null || y === null) return null;
  if (raw.type === 'stroke') {
    if (typeof raw.points !== 'string' || decodePoints(raw.points).length === 0) return null;
    return { type: 'stroke', x, y, points: raw.points, width: finite(raw.width) ?? 4, highlighter: raw.highlighter === true, ...base };
  }
  const [w, h] = [finite(raw.w), finite(raw.h)];
  if (w === null || h === null || w <= 0 || h <= 0) return null;
  const box = { x, y, w, h, ...base };
  if (raw.type === 'image') return typeof raw.image === 'string' && raw.image ? { type: 'image', image: raw.image, ...box } : null;
  const texted: Texted = {
    text: typeof raw.text === 'string' ? raw.text.slice(0, BOARD_TEXT_MAX) : '',
    ...(typeof raw.task === 'string' ? { task: raw.task } : {}),
  };
  switch (raw.type) {
    case 'sticky':
      return { type: 'sticky', ...box, ...texted };
    case 'text':
      return { type: 'text', size: finite(raw.size) ?? 20, ...box, ...texted };
    case 'shape':
      return { type: 'shape', shape: SHAPE_KINDS.find((k) => k === raw.shape) ?? 'rect', ...box, ...texted };
    default:
      return null;
  }
}

function endFrom(value: unknown): ArrowEnd | null {
  const raw = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const [x, y] = [finite(raw.x), finite(raw.y)];
  if (x === null || y === null) return null;
  return { x, y, ...(typeof raw.on === 'string' && raw.on ? { on: raw.on } : {}) };
}
