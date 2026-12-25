// Draws the items of a whiteboard and a mind map (nb-1), the same for the screen and the
// saved picture.
import { arrowLine, decodePoints, inOrder, strokeWidth, type Board, type BoardItem, type Shape, type Stroke } from '@/domain/board';
import { intersects, type Point, type Rect, type Size, type View } from '@/domain/canvas';
import type { Idea, MindMap, Placed } from '@/domain/mindmap';
import type { Palette } from './palette';
import { drawLines, fittedText, fontOf, textBlock, LINE_HEIGHT } from './text';

type Ctx = CanvasRenderingContext2D;

export const STICKY_PAD = 14;
export const TEXT_WEIGHT = 500;

export function clearPlane(ctx: Ctx, size: Size, palette: Palette, view?: View): void {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, size.w, size.h);
  if (!view) return;
  // Dots that say how far one has moved; coarser when zoomed out.
  let gap = 32 * view.scale;
  while (gap < 20) gap *= 4;
  ctx.fillStyle = palette.border;
  const r = 1;
  const from = (origin: number) => (((-origin * view.scale) % gap) + gap) % gap;
  ctx.beginPath();
  for (let x = from(view.x); x < size.w; x += gap) for (let y = from(view.y); y < size.h; y += gap) ctx.rect(x - r / 2, y - r / 2, r, r);
  ctx.fill();
}

/** From here on the numbers are the plane's. */
export function enterView(ctx: Ctx, view: View): void {
  ctx.scale(view.scale, view.scale);
  ctx.translate(-view.x, -view.y);
}

function strokePath(ctx: Ctx, points: readonly Point[], at: Point): void {
  ctx.beginPath();
  const [first] = points;
  if (!first) return;
  ctx.moveTo(at.x + first.x, at.y + first.y);
  if (points.length === 1) ctx.lineTo(at.x + first.x + 0.01, at.y + first.y);
  // Through the middles of the segments: corners from the pen's sampling are rounded off.
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const q = points[i + 1]!;
    ctx.quadraticCurveTo(at.x + p.x, at.y + p.y, at.x + (p.x + q.x) / 2, at.y + (p.y + q.y) / 2);
  }
  const last = points.at(-1)!;
  if (points.length > 1) ctx.lineTo(at.x + last.x, at.y + last.y);
}

export function drawStroke(ctx: Ctx, palette: Palette, look: Pick<Stroke, 'color' | 'width' | 'highlighter'>, points: readonly Point[], at: Point): void {
  ctx.save();
  ctx.strokeStyle = palette.line[look.color];
  ctx.lineWidth = strokeWidth(look);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (look.highlighter) ctx.globalAlpha = 0.35;
  strokePath(ctx, points, at);
  ctx.stroke();
  ctx.restore();
}

export function shapePath(ctx: Ctx, shape: Shape['shape'], box: Rect): void {
  const { x, y, w, h } = box;
  ctx.beginPath();
  if (shape === 'ellipse') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (shape === 'diamond') {
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w / 2, y + h);
    ctx.lineTo(x, y + h / 2);
    ctx.closePath();
  } else ctx.roundRect(x, y, w, h, Math.min(12, w / 4, h / 4));
}

export function drawArrow(ctx: Ctx, color: string, [a, b]: readonly [Point, Point]): void {
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const head = Math.min(16, Math.hypot(b.x - a.x, b.y - a.y) / 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  for (const turn of [-0.45, 0.45]) {
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - head * Math.cos(angle + turn), b.y - head * Math.sin(angle + turn));
  }
  ctx.stroke();
}

/** A small tick on what has become a task. */
function drawTaskMark(ctx: Ctx, palette: Palette, corner: Point): void {
  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.arc(corner.x, corner.y, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = palette.onAccent;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(corner.x - 4.5, corner.y);
  ctx.lineTo(corner.x - 1.2, corner.y + 3.5);
  ctx.lineTo(corner.x + 4.8, corner.y - 3.5);
  ctx.stroke();
}

function centredText(ctx: Ctx, text: string, palette: Palette, box: Rect, most: number): void {
  const { block, size } = fittedText(text, TEXT_WEIGHT, palette.font, most, box);
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  ctx.font = fontOf(size, TEXT_WEIGHT, palette.font);
  drawLines(ctx, block, box.x + box.w / 2, box.y + Math.max(0, (box.h - block.h) / 2), size, 'center');
  ctx.restore();
}

export const inner = (item: Rect, shape?: Shape['shape']): Rect => {
  // What fits inside a circle or a diamond is narrower than its box.
  const pad = shape === 'diamond' ? { x: item.w / 4, y: item.h / 4 } : shape === 'ellipse' ? { x: item.w * 0.15, y: item.h * 0.15 } : { x: STICKY_PAD, y: STICKY_PAD };
  return { x: item.x + pad.x, y: item.y + pad.y, w: Math.max(8, item.w - 2 * pad.x), h: Math.max(8, item.h - 2 * pad.y) };
};

export interface BoardPictures {
  /** undefined = on its way; null = it is not there. */
  image: (id: string) => ImageBitmap | null | undefined;
}

/** Which items carry the mark of a task. */
export type IsTask = (item: { task?: string }) => boolean;

export function drawBoardItem(ctx: Ctx, palette: Palette, board: Board, item: BoardItem, pictures: BoardPictures, isTask: IsTask, hideText = false): void {
  switch (item.type) {
    case 'stroke':
      return drawStroke(ctx, palette, item, decodePoints(item.points), item);
    case 'arrow':
      return drawArrow(ctx, palette.line[item.color], arrowLine(board, item));
    case 'image': {
      const picture = pictures.image(item.image);
      if (picture) ctx.drawImage(picture, item.x, item.y, item.w, item.h);
      else {
        ctx.fillStyle = palette.surface;
        ctx.fillRect(item.x, item.y, item.w, item.h);
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 1;
        ctx.strokeRect(item.x, item.y, item.w, item.h);
      }
      return;
    }
    case 'sticky':
      ctx.save();
      ctx.fillStyle = palette.paper[item.color];
      ctx.shadowColor = 'rgb(0 0 0 / 0.28)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      ctx.beginPath();
      ctx.roundRect(item.x, item.y, item.w, item.h, 6);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = palette.paperText;
      if (!hideText) centredText(ctx, item.text, palette, inner(item), 20);
      break;
    case 'shape':
      shapePath(ctx, item.shape, item);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.strokeStyle = palette.line[item.color];
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = palette.text;
      if (!hideText) centredText(ctx, item.text, palette, inner(item, item.shape), 18);
      break;
    case 'text': {
      if (hideText) return;
      const font = fontOf(item.size, TEXT_WEIGHT, palette.font);
      ctx.font = font;
      ctx.fillStyle = palette.line[item.color];
      drawLines(ctx, textBlock(item.text, font, item.size, item.w), item.x, item.y, item.size);
    }
  }
  if (isTask(item)) drawTaskMark(ctx, palette, { x: item.x + item.w, y: item.y });
}

export function drawBoard(ctx: Ctx, palette: Palette, board: Board, pictures: BoardPictures, seen: Rect | null, bounds: (item: BoardItem) => Rect, isTask: IsTask, hidden: string | null = null): void {
  for (const [id, item] of inOrder(board)) if (!seen || intersects(bounds(item), seen)) drawBoardItem(ctx, palette, board, item, pictures, isTask, id === hidden);
}

// ── The mind map ──

export const IDEA_MAX_WIDTH = 240;
const ideaFont = (depth: number) => (depth === 0 ? { size: 20, weight: 700 } : depth === 1 ? { size: 16, weight: 600 } : { size: 15, weight: 500 });
const ideaPad = (depth: number) => (depth === 0 ? { x: 24, y: 14 } : depth === 1 ? { x: 16, y: 9 } : { x: 10, y: 6 });

const ideaText = (idea: Idea, depth: number, family: string, empty: string) => {
  const { size, weight } = ideaFont(depth);
  const font = fontOf(size, weight, family);
  return { size, font, block: textBlock(idea.text || empty, font, size, IDEA_MAX_WIDTH) };
};

export function ideaSize(idea: Idea, depth: number, family: string, empty: string): Size {
  const { block } = ideaText(idea, depth, family, empty);
  const pad = ideaPad(depth);
  return { w: Math.max(depth === 0 ? 120 : 56, Math.ceil(block.w) + 2 * pad.x), h: Math.max(depth === 0 ? 52 : 32, Math.ceil(block.h) + 2 * pad.y) };
}

export interface MapMarks {
  selected: string | null;
  /** Where a dragged idea would go. */
  target: string | null;
  editing: string | null;
}

export function drawMap(ctx: Ctx, palette: Palette, map: MindMap, placed: ReadonlyMap<string, Placed>, empty: string, isTask: IsTask, marks: MapMarks | null): void {
  ctx.lineCap = 'round';
  // The branches first, thinner with every level.
  for (const [id, idea] of map) {
    const box = placed.get(id);
    const from = idea.parent === null ? undefined : placed.get(placed.has(idea.parent) ? idea.parent : 'root');
    if (!box || !from) continue;
    const right = box.x + box.w / 2 >= from.x + from.w / 2;
    const a = { x: from.side === 'root' ? from.x + from.w / 2 : right ? from.x + from.w : from.x, y: from.y + from.h / 2 };
    const b = { x: right ? box.x : box.x + box.w, y: box.y + box.h / 2 };
    const bend = (b.x - a.x) / 2;
    ctx.strokeStyle = palette.line[box.color];
    ctx.lineWidth = Math.max(1.5, 5 - box.depth);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.bezierCurveTo(a.x + bend, a.y, b.x - bend, b.y, b.x, b.y);
    ctx.stroke();
  }
  for (const [id, idea] of map) {
    const box = placed.get(id);
    if (!box) continue;
    const { block, size, font } = ideaText(idea, box.depth, palette.font, empty);
    const line = palette.line[box.color];
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, box.depth === 0 ? box.h / 2 : 10);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.lineWidth = box.depth <= 1 ? 2 : 1;
    ctx.strokeStyle = line;
    ctx.stroke();
    if (marks && (marks.selected === id || marks.target === id)) {
      ctx.lineWidth = marks.target === id ? 4 : 3;
      ctx.strokeStyle = palette.accent;
      ctx.beginPath();
      ctx.roundRect(box.x - 4, box.y - 4, box.w + 8, box.h + 8, box.depth === 0 ? box.h / 2 + 4 : 13);
      ctx.stroke();
    }
    if (marks?.editing !== id) {
      ctx.font = font;
      ctx.fillStyle = idea.text ? palette.text : palette.muted;
      drawLines(ctx, block, box.x + box.w / 2, box.y + (box.h - block.lines.length * size * LINE_HEIGHT) / 2, size, 'center');
    }
    if (isTask(idea)) drawTaskMark(ctx, palette, { x: box.x + box.w, y: box.y });
  }
}
