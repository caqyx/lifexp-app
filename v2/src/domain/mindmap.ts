// The mind map (nb-1): one tree of ideas. The app places them (layoutMap); an idea moved
// by hand keeps its place relative to its parent, so it travels with it, and "tidy up"
// takes all such places away.
import { canvasColor, finite, rounded, type CanvasColor, type Items, type Patch, type Point, type Rect, type Size } from './canvas';

export const ROOT_ID = 'root';
export const IDEA_TEXT_MAX = 300;
export const IDEAS_MAX = 500;

export interface Idea {
  /** null = the root. */
  parent: string | null;
  text: string;
  /** Among siblings. */
  order: number;
  /** Which side of the root its branch grows on (children of the root only). */
  side?: 'left' | 'right';
  /** Of the whole branch, unless a child has its own. */
  color?: CanvasColor;
  /** Moved by hand: its centre from the parent's centre. */
  at?: Point;
  /** The task made of it (Plan). */
  task?: string;
}

export type MindMap = Items<Idea>;

export const newRoot = (text: string): Idea => ({ parent: null, text, order: 0 });

/** Branches take turns when nobody chose a colour. */
const BRANCH_COLORS: readonly CanvasColor[] = ['violet', 'teal', 'orange', 'pink', 'green', 'red', 'yellow'];

/** The map as drawn: every idea hangs on the root, even one whose parent another device deleted. */
export function healed(map: MindMap): MindMap {
  const root: Idea = { ...(map.get(ROOT_ID) ?? newRoot('')), parent: null };
  const out = new Map<string, Idea>([[ROOT_ID, root]]);
  for (const [id, idea] of map) {
    if (id === ROOT_ID) continue;
    const seen = new Set([id]);
    let up = idea.parent;
    while (up !== null && up !== ROOT_ID && map.has(up) && !seen.has(up)) {
      seen.add(up);
      up = map.get(up)!.parent;
    }
    out.set(id, up === ROOT_ID ? idea : { ...idea, parent: ROOT_ID });
  }
  return out;
}

export function childrenOf(map: MindMap, parent: string): [string, Idea][] {
  return [...map].filter(([, idea]) => idea.parent === parent).sort((a, b) => a[1].order - b[1].order || (a[0] < b[0] ? -1 : 1));
}

export function descendants(map: MindMap, id: string): string[] {
  const out: string[] = [];
  const queue = [id];
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    for (const [child] of childrenOf(map, next)) {
      out.push(child);
      queue.push(child);
    }
  }
  return out;
}

// ── Layout ──

export interface Placed extends Rect {
  side: 'left' | 'right' | 'root';
  depth: number;
  color: CanvasColor;
}

const GAP_X = 56;
const GAP_Y = 14;
/** Between branches of the root, which are easier to tell apart with more air. */
const GAP_BRANCH = 28;

/** Places every idea; `sizeOf` measures its text (the font is the screen's business). */
export function layoutMap(source: MindMap, sizeOf: (id: string, idea: Idea, depth: number) => Size): Map<string, Placed> {
  const map = healed(source);
  const kids = new Map<string, [string, Idea][]>();
  for (const [id] of map) kids.set(id, []);
  for (const entry of [...map].sort((a, b) => a[1].order - b[1].order || (a[0] < b[0] ? -1 : 1))) {
    if (entry[1].parent !== null) kids.get(entry[1].parent)!.push(entry);
  }
  const out = new Map<string, Placed>();
  const sizes = new Map<string, Size>();
  const heights = new Map<string, number>();
  const measure = (id: string, depth: number): number => {
    const size = sizeOf(id, map.get(id)!, depth);
    sizes.set(id, size);
    let sum = 0;
    let count = 0;
    for (const [child, idea] of kids.get(id)!) {
      const h = measure(child, depth + 1);
      // One moved by hand takes no room in the column.
      if (idea.at) continue;
      sum += h;
      count += 1;
    }
    const height = Math.max(size.h, sum + Math.max(0, count - 1) * GAP_Y);
    heights.set(id, height);
    return height;
  };
  measure(ROOT_ID, 0);

  const place = (id: string, centre: Point, side: 'left' | 'right' | 'root', depth: number, color: CanvasColor) => {
    const size = sizes.get(id)!;
    const box = { x: centre.x - size.w / 2, y: centre.y - size.h / 2, w: size.w, h: size.h };
    out.set(id, { ...box, side, depth, color });
    const all = kids.get(id)!;
    for (const way of ['right', 'left'] as const) {
      const own = all.filter(([, idea]) => !idea.at && (id === ROOT_ID ? (idea.side ?? 'right') : side) === way);
      const gap = id === ROOT_ID ? GAP_BRANCH : GAP_Y;
      const total = own.reduce((sum, [child]) => sum + heights.get(child)!, 0) + Math.max(0, own.length - 1) * gap;
      let y = centre.y - total / 2;
      for (const [child, idea] of own) {
        const h = heights.get(child)!;
        const w = sizes.get(child)!.w;
        const x = way === 'right' ? box.x + box.w + GAP_X + w / 2 : box.x - GAP_X - w / 2;
        place(child, { x, y: y + h / 2 }, way, depth + 1, colourOf(id, child, idea, color));
        y += h + gap;
      }
    }
    for (const [child, idea] of all) {
      if (idea.at) place(child, { x: centre.x + idea.at.x, y: centre.y + idea.at.y }, idea.at.x < 0 ? 'left' : 'right', depth + 1, colourOf(id, child, idea, color));
    }
  };
  const branches = kids.get(ROOT_ID)!.map(([id]) => id);
  const colourOf = (parent: string, id: string, idea: Idea, inherited: CanvasColor): CanvasColor =>
    idea.color ?? (parent === ROOT_ID ? BRANCH_COLORS[branches.indexOf(id) % BRANCH_COLORS.length]! : inherited);
  place(ROOT_ID, { x: 0, y: 0 }, 'root', 0, map.get(ROOT_ID)!.color ?? 'ink');
  return out;
}

// ── Changes ──

/** A copy without these fields (a missing one is not stored at all). */
function without(idea: Idea, ...fields: ('at' | 'side')[]): Idea {
  const copy = { ...idea };
  for (const field of fields) delete copy[field];
  return copy;
}

const lastOrder = (map: MindMap, parent: string): number => Math.max(-1, ...childrenOf(map, parent).map(([, i]) => i.order));

/** A new branch goes to the side with fewer of them. */
function sideFor(map: MindMap): 'left' | 'right' {
  const own = childrenOf(map, ROOT_ID);
  const left = own.filter(([, i]) => i.side === 'left').length;
  return left < own.length - left ? 'left' : 'right';
}

export function addChild(map: MindMap, parent: string, id: string): Patch<Idea> {
  return new Map([[id, { parent, text: '', order: lastOrder(map, parent) + 1, ...(parent === ROOT_ID ? { side: sideFor(map) } : {}) }]]);
}

/** Right after `id`, on its side; the root has no sibling and gets a child. */
export function addSibling(map: MindMap, sibling: string, id: string): Patch<Idea> {
  const idea = map.get(sibling);
  if (!idea || idea.parent === null) return addChild(map, ROOT_ID, id);
  const next = childrenOf(map, idea.parent).find(([, i]) => i.order > idea.order);
  return new Map([[id, { parent: idea.parent, text: '', order: next ? (idea.order + next[1].order) / 2 : idea.order + 1, ...(idea.side ? { side: idea.side } : {}) }]]);
}

export function deleteIdea(map: MindMap, id: string): Patch<Idea> {
  if (id === ROOT_ID) return new Map();
  return new Map([id, ...descendants(map, id)].map((gone) => [gone, null]));
}

/** Under another idea, in a place the app chooses. Under itself or its own branch: nothing. */
export function reparent(map: MindMap, id: string, parent: string, side?: 'left' | 'right'): Patch<Idea> {
  const idea = map.get(id);
  if (!idea || id === ROOT_ID || id === parent || !map.has(parent) || descendants(map, id).includes(parent)) return new Map();
  return new Map([[id, { ...without(idea, 'at', 'side'), parent, order: lastOrder(map, parent) + 1, ...(parent === ROOT_ID ? { side: side ?? sideFor(map) } : {}) }]]);
}

/** Where a hand put it, from its parent's centre. */
export function placeIdea(map: MindMap, id: string, at: Point): Patch<Idea> {
  const idea = map.get(id);
  if (!idea || id === ROOT_ID) return new Map();
  const side = idea.parent === ROOT_ID ? { side: at.x < 0 ? ('left' as const) : ('right' as const) } : {};
  return new Map([[id, { ...idea, ...side, at: { x: rounded(at.x), y: rounded(at.y) } }]]);
}

export function tidyUp(map: MindMap): Patch<Idea> {
  return new Map([...map].flatMap(([id, idea]) => (idea.at ? [[id, without(idea, 'at')] as const] : [])));
}

/** Changes places with the sibling above or below, on the same side. */
export function swapSibling(map: MindMap, id: string, way: -1 | 1): Patch<Idea> {
  const idea = map.get(id);
  if (!idea || idea.parent === null) return new Map();
  const own = childrenOf(map, idea.parent).filter(([, i]) => i.side === idea.side);
  const other = own[own.findIndex(([o]) => o === id) + way];
  if (!other) return new Map();
  return new Map([
    [id, { ...idea, order: other[1].order }],
    [other[0], { ...other[1], order: idea.order }],
  ]);
}

/** The nearest idea in the direction of an arrow key. */
export function neighbour(placed: ReadonlyMap<string, Rect>, id: string, way: 'left' | 'right' | 'up' | 'down'): string | null {
  const from = placed.get(id);
  if (!from) return null;
  const across = way === 'left' || way === 'right';
  const sign = way === 'left' || way === 'up' ? -1 : 1;
  let best: string | null = null;
  let least = Infinity;
  for (const [other, box] of placed) {
    if (other === id) continue;
    const dx = box.x + box.w / 2 - (from.x + from.w / 2);
    const dy = box.y + box.h / 2 - (from.y + from.h / 2);
    const [along, aside] = across ? [dx * sign, Math.abs(dy)] : [dy * sign, Math.abs(dx)];
    if (along <= 1) continue;
    const cost = along + 2 * aside;
    if (cost < least) [best, least] = [other, cost];
  }
  return best;
}

// ── Storage ──

export const ideaJson = (idea: Idea): string => JSON.stringify(idea);

export function ideaFrom(json: string): Idea | null {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null || (raw.parent !== null && typeof raw.parent !== 'string')) return null;
  const at = (typeof raw.at === 'object' && raw.at !== null ? raw.at : {}) as Record<string, unknown>;
  const [x, y] = [finite(at.x), finite(at.y)];
  return {
    parent: raw.parent,
    text: typeof raw.text === 'string' ? raw.text.slice(0, IDEA_TEXT_MAX) : '',
    order: finite(raw.order) ?? 0,
    ...(raw.side === 'left' || raw.side === 'right' ? { side: raw.side } : {}),
    ...(typeof raw.color === 'string' ? { color: canvasColor(raw.color) } : {}),
    ...(x !== null && y !== null ? { at: { x, y } } : {}),
    ...(typeof raw.task === 'string' ? { task: raw.task } : {}),
  };
}
