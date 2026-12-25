// The whiteboard (nb-1): pen, highlighter, eraser, sticky notes, text, shapes, arrows and
// images on an endless plane. One tool at a time; after placing something the pointer is
// back, while the pen stays in hand. On a phone two fingers always move and zoom.
import {
  ArrowUpRight, BringToFront, Circle, Copy, Diamond, Eraser, Hand, Highlighter, ImagePlus, ListChecks, MousePointer2, Pencil, PenLine, Square, StickyNote, Trash2, Type,
  type LucideIcon,
} from 'lucide-preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  boardBounds, boardItemFrom, boardItemJson, BOARD_IMAGES_MAX, BOARD_TEXT_MAX, boundsOf, deleteItems, duplicateItems, frontZ, isBox, isTexted, itemAt, itemsIn, moveItems,
  recolour, resizeItem, SHAPE_KINDS, STROKE_WIDTHS, strokeOf, toFront,
  type ArrowEnd, type BoardItem, type ShapeKind, type TextedItem,
} from '@/domain/board';
import { applyPatch, rectOf, toWorld, type CanvasColor, type Patch, type Point, type Rect } from '@/domain/canvas';
import type { Note } from '@/domain/notes';
import { t } from '@/i18n';
import type { Navigate } from '@/lib/route-match';
import { clearLostImages } from '@/services/canvas';
import { Button } from '@/ui/components/Button';
import { Skeleton } from '@/ui/components/Display';
import { showToast } from '@/ui/toast';
import { Chrome, Colours, ToolButton } from './Chrome';
import { clearPlane, drawArrow, drawBoard, drawStroke, enterView, inner, shapePath, TEXT_WEIGHT } from './draw';
import { PictureShelf, savePicture, shrink } from './pictures';
import { TEMPLATES, templateItems, type Template } from './templates';
import { fontOf, textBlock } from './text';
import { newItemId, useCanvasDoc } from './useCanvasDoc';
import { useKeys } from './useKeys';
import { useMakeTask } from './useMakeTask';
import { useStage } from './useStage';
import { useTextEditor } from './useTextEditor';
import type { Press, StageHandlers } from './stage';

const TOOLS = [
  { id: 'select', icon: MousePointer2, key: 'V' },
  { id: 'hand', icon: Hand, key: 'H' },
  { id: 'pen', icon: PenLine, key: 'P' },
  { id: 'marker', icon: Highlighter, key: 'M' },
  { id: 'eraser', icon: Eraser, key: 'E' },
  { id: 'sticky', icon: StickyNote, key: 'N' },
  { id: 'text', icon: Type, key: 'T' },
  { id: 'shape', icon: Square, key: 'R' },
  { id: 'arrow', icon: ArrowUpRight, key: 'A' },
  { id: 'image', icon: ImagePlus, key: 'I' },
] as const satisfies readonly { id: string; icon: LucideIcon; key: string }[];
type Tool = (typeof TOOLS)[number]['id'];

const SHAPE_ICONS: Record<ShapeKind, LucideIcon> = { rect: Square, ellipse: Circle, diamond: Diamond };
const STICKY = 180;
const TEXT_WIDTH = 320;
const TEXT_SIZE = 22;
/** Half the resize handle, in screen pixels; what counts as on it is wider for a finger. */
const HANDLE = 6;

type Gesture =
  | { kind: 'draw'; points: Point[] }
  | { kind: 'erase'; gone: Set<string> }
  | { kind: 'move'; from: Point; ids: string[]; patch: Patch<BoardItem>; hit: string; moved: boolean }
  | { kind: 'resize'; id: string; patch: Patch<BoardItem>; grip: Point }
  | { kind: 'frame'; from: Point; to: Point; base: ReadonlySet<string> }
  | { kind: 'shape'; from: Point; to: Point }
  | { kind: 'arrow'; from: ArrowEnd; to: ArrowEnd }
  | { kind: 'place'; at: Point };

export interface EditorProps {
  uid: string;
  note: Note;
  navigate: Navigate;
  onDetails: () => void;
  /** Tells the page whether there is anything to lose. */
  onEmpty: (empty: boolean) => void;
}

export default function BoardEditor({ uid, note, navigate, onDetails, onEmpty }: EditorProps) {
  const doc = useCanvasDoc<BoardItem>(uid, note.id, boardItemFrom, boardItemJson);
  const [tool, setTool] = useState<Tool>('select');
  const [ink, setInk] = useState<{ pen: CanvasColor; marker: CanvasColor; sticky: CanvasColor; other: CanvasColor }>({ pen: 'ink', marker: 'yellow', sticky: 'yellow', other: 'violet' });
  const [width, setWidth] = useState<number>(STROKE_WIDTHS[1]);
  const [shape, setShape] = useState<ShapeKind>('rect');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [started, setStarted] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef<{ id: string | null; time: number }>({ id: null, time: 0 });
  const files = useRef<HTMLInputElement>(null);
  const { make: makeTask, isTask } = useMakeTask(uid, navigate);

  const live = [...selected].filter((id) => doc.items.has(id));
  const margin = (touch: boolean) => (touch ? 14 : 6) / (stage.stage?.view.peek().scale ?? 1);
  /** The items with what the hand is doing right now. */
  const shown = () => {
    const g = gesture.current;
    const items = doc.now();
    if (g?.kind === 'move' || g?.kind === 'resize') return applyPatch(items, g.patch);
    if (g?.kind === 'erase') return applyPatch(items, deleteItems(items, g.gone));
    return items;
  };
  const colourOf = (for_: Tool): CanvasColor => (for_ === 'pen' ? ink.pen : for_ === 'marker' ? ink.marker : for_ === 'sticky' ? ink.sticky : ink.other);
  const handleOf = (box: Rect): Point => ({ x: box.x + box.w, y: box.y + box.h });

  const handlers: StageHandlers = {
    draw(ctx, view, size) {
      const palette = stage.palette();
      const g = gesture.current;
      clearPlane(ctx, size, palette, view);
      enterView(ctx, view);
      const board = shown();
      const seen = { ...toWorld(view, { x: 0, y: 0 }), w: size.w / view.scale, h: size.h / view.scale };
      drawBoard(ctx, palette, board, shelf, seen, (item) => boundsOf(board, item), isTask, text.editing);
      if (g?.kind === 'draw') {
        const [first] = g.points;
        if (first) drawStroke(ctx, palette, { color: colourOf(tool), width, highlighter: tool === 'marker' }, g.points, { x: 0, y: 0 });
      }
      if (g?.kind === 'arrow') drawArrow(ctx, palette.line[colourOf('arrow')], [g.from, g.to]);
      if (g?.kind === 'shape') {
        shapePath(ctx, shape, rectOf(g.from, g.to));
        ctx.strokeStyle = palette.line[colourOf('shape')];
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      // The marks of what is selected keep their size on the screen.
      ctx.lineWidth = 2 / view.scale;
      ctx.strokeStyle = palette.accent;
      ctx.fillStyle = palette.surface;
      for (const id of selected) {
        const item = board.get(id);
        if (!item || id === text.editing) continue;
        const box = boundsOf(board, item);
        const pad = 4 / view.scale;
        ctx.strokeRect(box.x - pad, box.y - pad, box.w + 2 * pad, box.h + 2 * pad);
        if (selected.size === 1 && isBox(item)) {
          const c = handleOf(box);
          const r = HANDLE / view.scale;
          ctx.fillRect(c.x - r + pad, c.y - r + pad, 2 * r, 2 * r);
          ctx.strokeRect(c.x - r + pad, c.y - r + pad, 2 * r, 2 * r);
        }
      }
      if (g?.kind === 'frame') {
        const box = rectOf(g.from, g.to);
        ctx.save();
        ctx.globalAlpha = 0.12;
        ctx.fillStyle = palette.accent;
        ctx.fillRect(box.x, box.y, box.w, box.h);
        ctx.restore();
        ctx.strokeRect(box.x, box.y, box.w, box.h);
      }
    },
    down(press) {
      // Nothing can be changed before it is known what is there.
      if (!doc.ready) return 'pan';
      if (text.active()) {
        text.finish();
        // The tap that ends the typing does nothing else, unless it lands on something.
        if (tool !== 'select') return 'gesture';
      }
      gesture.current = begin(press);
      stage.stage?.redraw();
      return gesture.current ? 'gesture' : 'pan';
    },
    move(press, all) {
      const g = gesture.current;
      if (!g) return;
      const { at } = press;
      switch (g.kind) {
        case 'draw':
          g.points.push(...all);
          break;
        case 'erase':
          for (const p of all) rub(g.gone, p, press.touch);
          break;
        case 'move':
          if (!g.moved && Math.hypot(at.x - g.from.x, at.y - g.from.y) * (stage.stage?.view.peek().scale ?? 1) < 5) return;
          g.moved = true;
          g.patch = moveItems(doc.now(), g.ids, at.x - g.from.x, at.y - g.from.y);
          break;
        case 'resize': {
          const item = doc.now().get(g.id);
          if (item && isBox(item)) g.patch = new Map([[g.id, resizeItem(item, { x: at.x - g.grip.x, y: at.y - g.grip.y })]]);
          break;
        }
        case 'frame': {
          g.to = at;
          setSelected(new Set([...g.base, ...itemsIn(doc.now(), rectOf(g.from, g.to))]));
          break;
        }
        case 'shape':
          g.to = at;
          break;
        case 'arrow':
          g.to = endAt(at, press.touch, g.from.on);
          break;
        case 'place':
          g.at = at;
      }
      stage.stage?.redraw();
    },
    up(press) {
      const g = gesture.current;
      gesture.current = null;
      if (g) finish(g, press);
      stage.stage?.redraw();
    },
    cancel() {
      gesture.current = null;
      stage.stage?.redraw();
    },
    tap: () => setSelected(new Set()),
    hover(press) {
      if (tool === 'hand') return 'grab';
      if (tool !== 'select') return tool === 'text' ? 'text' : 'crosshair';
      if (onHandle(press)) return 'nwse-resize';
      return itemAt(doc.now(), press.at, margin(false)) ? 'move' : 'default';
    },
  };
  const stage = useStage(handlers);
  const text = useTextEditor(stage, () => stage.palette().font);
  const shelf = useMemo(() => new PictureShelf(uid, () => redraw.current?.()), [uid]);
  const redraw = useRef<(() => void) | null>(null);
  redraw.current = () => stage.stage?.redraw();
  useEffect(() => () => shelf.close(), [shelf]);

  const rub = (gone: Set<string>, at: Point, touch: boolean) => {
    const rest = applyPatch(doc.now(), deleteItems(doc.now(), gone));
    const id = itemAt(rest, at, margin(touch), (item) => item.type === 'stroke' || item.type === 'arrow');
    if (id) gone.add(id);
  };
  const endAt = (at: Point, touch: boolean, not?: string): ArrowEnd => {
    const on = itemAt(doc.now(), at, margin(touch), isBox);
    return on && on !== not ? { ...at, on } : { ...at };
  };
  const onHandle = ({ at, touch }: Press): string | null => {
    const [only] = live;
    const item = only === undefined || live.length > 1 ? undefined : doc.now().get(only);
    if (!item || !isBox(item)) return null;
    const c = handleOf(item);
    return Math.hypot(at.x - c.x, at.y - c.y) <= (touch ? 24 : 12) / (stage.stage?.view.peek().scale ?? 1) ? only! : null;
  };

  const begin = (press: Press): Gesture | null => {
    const { at } = press;
    switch (tool) {
      case 'hand':
        return null;
      case 'pen':
      case 'marker':
        return { kind: 'draw', points: [at] };
      case 'eraser': {
        const gone = new Set<string>();
        rub(gone, at, press.touch);
        return { kind: 'erase', gone };
      }
      case 'shape':
        return { kind: 'shape', from: at, to: at };
      case 'arrow': {
        const from = endAt(at, press.touch);
        return { kind: 'arrow', from, to: at };
      }
      case 'sticky':
      case 'text':
        return { kind: 'place', at };
    }
    const handle = onHandle(press);
    if (handle) {
      const c = handleOf(doc.now().get(handle) as Rect & BoardItem);
      return { kind: 'resize', id: handle, patch: new Map(), grip: { x: at.x - c.x, y: at.y - c.y } };
    }
    const hit = itemAt(doc.now(), at, margin(press.touch));
    if (!hit) {
      if (press.touch) return null;
      const base: ReadonlySet<string> = press.shift ? new Set(live) : new Set();
      setSelected(base);
      return { kind: 'frame', from: at, to: at, base };
    }
    let ids = live;
    if (press.shift) ids = live.includes(hit) ? live.filter((id) => id !== hit) : [...live, hit];
    else if (!live.includes(hit)) ids = [hit];
    setSelected(new Set(ids));
    return { kind: 'move', from: at, ids, patch: new Map(), hit, moved: false };
  };

  const finish = (g: Gesture, press: Press) => {
    const items = doc.now();
    const z = frontZ(items);
    const scale = stage.stage?.view.peek().scale ?? 1;
    const add = (item: BoardItem): string | null => {
      const id = newItemId();
      if (!doc.commit(new Map([[id, item]]))) return null;
      setTool('select');
      setSelected(new Set([id]));
      return id;
    };
    switch (g.kind) {
      case 'draw': {
        const stroke = strokeOf(g.points, 0.6 / scale, { color: colourOf(tool), width, highlighter: tool === 'marker', z });
        if (stroke) doc.commit(new Map([[newItemId(), stroke]]));
        break;
      }
      case 'erase':
        doc.commit(deleteItems(items, g.gone));
        break;
      case 'resize':
        doc.commit(g.patch);
        break;
      case 'move': {
        if (g.moved) {
          doc.commit(g.patch);
          break;
        }
        // A second tap on the same item opens its text.
        const twice = lastTap.current.id === g.hit && performance.now() - lastTap.current.time < 400;
        lastTap.current = { id: g.hit, time: performance.now() };
        if (twice) write(g.hit);
        else if (!press.shift) setSelected(new Set([g.hit]));
        break;
      }
      case 'frame': {
        const still = Math.hypot(g.to.x - g.from.x, g.to.y - g.from.y) * scale < 5;
        const twice = still && lastTap.current.id === null && performance.now() - lastTap.current.time < 400;
        lastTap.current = { id: null, time: still ? performance.now() : 0 };
        // Two clicks on nothing: write there.
        if (twice) place('text', g.from);
        break;
      }
      case 'shape': {
        const drawn = rectOf(g.from, g.to);
        const box = drawn.w * scale < 12 && drawn.h * scale < 12 ? { x: g.from.x - 80, y: g.from.y - 50, w: 160, h: 100 } : { ...drawn, w: Math.max(40, drawn.w), h: Math.max(40, drawn.h) };
        const id = add({ type: 'shape', shape, ...box, text: '', color: colourOf('shape'), z });
        if (id) write(id);
        break;
      }
      case 'arrow':
        if (Math.hypot(g.to.x - g.from.x, g.to.y - g.from.y) * scale >= 12) add({ type: 'arrow', from: g.from, to: g.to, color: colourOf('arrow'), z });
        break;
      case 'place':
        place(tool === 'sticky' ? 'sticky' : 'text', g.at);
    }
  };

  const textHeight = (value: string, size: number, w: number) => {
    const block = textBlock(value || ' ', fontOf(size, TEXT_WEIGHT, stage.palette().font), size, w);
    return { w: block.w, h: block.h };
  };

  /** A new sticky note or text, open for typing. Text that stays empty never becomes an item. */
  const place = (kind: 'sticky' | 'text', at: Point) => {
    const z = frontZ(doc.now());
    if (kind === 'sticky') {
      const id = newItemId();
      if (!doc.commit(new Map([[id, { type: 'sticky', x: at.x - STICKY / 2, y: at.y - STICKY / 2, w: STICKY, h: STICKY, text: '', color: ink.sticky, z }]]))) return;
      setTool('select');
      setSelected(new Set([id]));
      write(id);
      return;
    }
    const color: CanvasColor = 'ink';
    const top = at.y - TEXT_SIZE * 0.7;
    setTool('select');
    text.start({
      id: 'new', text: '', size: TEXT_SIZE, weight: TEXT_WEIGHT, align: 'left', color: stage.palette().line[color], max: BOARD_TEXT_MAX, label: t('canvas.typeText'),
      box: (value) => ({ x: at.x, y: top, w: TEXT_WIDTH, h: textHeight(value, TEXT_SIZE, TEXT_WIDTH).h }),
      done(value) {
        if (!value.trim()) return;
        const size = textHeight(value, TEXT_SIZE, TEXT_WIDTH);
        const id = newItemId();
        if (doc.commit(new Map([[id, { type: 'text', x: at.x, y: top, w: Math.ceil(size.w) + 4, h: size.h, size: TEXT_SIZE, text: value, color, z }]]))) setSelected(new Set([id]));
      },
    });
  };

  const write = (id: string) => {
    const item = doc.now().get(id);
    if (!item || !isTexted(item)) return;
    const palette = stage.palette();
    const free = item.type === 'text';
    // Text that was one unbroken width may grow again; one made narrower by hand keeps its width.
    const room = free && textHeight(item.text, item.size, TEXT_WIDTH).w <= item.w ? Math.max(TEXT_WIDTH, item.w) : item.w;
    text.start({
      id,
      text: item.text,
      size: free ? item.size : item.type === 'sticky' ? 20 : 18,
      weight: TEXT_WEIGHT,
      shrink: !free,
      align: free ? 'left' : 'center',
      color: item.type === 'sticky' ? palette.paperText : free ? palette.line[item.color] : palette.text,
      max: BOARD_TEXT_MAX,
      label: t('canvas.typeText'),
      box: (value) => (free ? { x: item.x, y: item.y, w: room, h: textHeight(value, item.size, room).h } : inner(item, item.type === 'shape' ? item.shape : undefined)),
      done(value) {
        const now = doc.now().get(id);
        if (!now || !isTexted(now) || value === now.text) return;
        if (now.type === 'text' && !value.trim()) return void doc.commit(deleteItems(doc.now(), [id]));
        const size = now.type === 'text' ? textHeight(value, now.size, room) : null;
        const next: TextedItem = { ...now, text: value, ...(size ? { w: Math.ceil(size.w) + 4, h: size.h } : {}) };
        doc.commit(new Map([[id, next]]));
      },
    });
  };

  const remove = () => {
    if (doc.commit(deleteItems(doc.now(), live))) setSelected(new Set());
  };
  const duplicate = () => {
    const copies = duplicateItems(doc.now(), live, newItemId);
    if (doc.commit(copies)) setSelected(new Set(copies.keys()));
  };
  const paint = (color: CanvasColor) => {
    if (live.length > 0) doc.commit(recolour(doc.now(), live, color));
    else setInk({ ...ink, [tool === 'pen' || tool === 'marker' || tool === 'sticky' ? tool : 'other']: color });
  };
  const only = live.length === 1 ? doc.items.get(live[0]!) : undefined;
  const toTask = () => {
    if (!only || !isTexted(only)) return;
    const task = makeTask(only.text);
    if (task) doc.commit(new Map([[live[0]!, { ...only, task }]]));
  };

  const addImages = async (list: Iterable<Blob>) => {
    const pictures = [...list].filter((f) => f.type.startsWith('image/'));
    if (pictures.length === 0 || !stage.stage || !doc.ready) return;
    setTool('select');
    for (const [i, file] of pictures.entries()) {
      if ([...doc.now().values()].filter((item) => item.type === 'image').length >= BOARD_IMAGES_MAX) {
        showToast({ message: t('canvas.imageLimit', { max: BOARD_IMAGES_MAX }), tone: 'negative' });
        return;
      }
      try {
        const { bytes, type, bitmap } = await shrink(file);
        const { w, h } = stage.stage.size();
        const centre = toWorld(stage.stage.view.peek(), { x: w / 2 + i * 24, y: h / 2 + i * 24 });
        const scale = Math.min(1, 420 / Math.max(bitmap.width, bitmap.height));
        const box = { w: Math.max(40, bitmap.width * scale), h: Math.max(40, bitmap.height * scale) };
        const image = newItemId();
        const id = newItemId();
        shelf.put(image, bitmap);
        const item: BoardItem = { type: 'image', image, x: centre.x - box.w / 2, y: centre.y - box.h / 2, ...box, color: 'ink', z: frontZ(doc.now()) };
        if (doc.commit(new Map([[id, item]]), [{ id: image, bytes, type }])) setSelected(new Set([id]));
      } catch {
        showToast({ message: t('canvas.imageFailed'), tone: 'negative' });
      }
    }
  };
  const choose = (next: Tool) => {
    text.finish();
    if (next === 'image') files.current?.click();
    else {
      setTool(next);
      if (next !== 'select') setSelected(new Set());
    }
  };

  const picture = async () => {
    text.finish();
    const board = doc.now();
    const bounds = boardBounds(board);
    if (!bounds) return void showToast({ message: t('canvas.nothingToSave') });
    try {
      await Promise.all([...board.values()].flatMap((i) => (i.type === 'image' ? [shelf.load(i.image)] : [])));
      const palette = stage.palette();
      if (await savePicture(note.title, bounds, palette, (ctx) => drawBoard(ctx, palette, board, shelf, null, (i) => boundsOf(board, i), isTask))) showToast({ message: t('canvas.pictureSaved'), tone: 'positive' });
    } catch {
      showToast({ message: t('canvas.pictureFailed'), tone: 'negative' });
    }
  };

  const fit = () => stage.fit(boardBounds(doc.now()));
  // The first look: all of it.
  const opened = useRef(false);
  useEffect(() => {
    if (!doc.ready || !stage.stage || opened.current) return;
    opened.current = true;
    stage.fit(boardBounds(doc.now()), true);
    const used = new Set([...doc.now().values()].flatMap((i) => (i.type === 'image' ? [i.image] : [])));
    if (navigator.onLine) void clearLostImages(uid, note.id, used).catch(() => undefined);
  }, [doc.ready, stage.stage]);
  const empty = doc.items.size === 0;
  useEffect(() => onEmpty(doc.ready && empty), [doc.ready, empty]);

  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (text.active() || document.querySelector('dialog[open]')) return;
      const list = [...(e.clipboardData?.files ?? [])];
      if (list.length > 0) {
        e.preventDefault();
        void latestImages.current(list);
      }
    };
    // A picture dragged from a folder or another page, anywhere on the board.
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      void latestImages.current([...(e.dataTransfer?.files ?? [])]);
    };
    addEventListener('paste', paste);
    addEventListener('dragover', over);
    addEventListener('drop', drop);
    return () => {
      removeEventListener('paste', paste);
      removeEventListener('dragover', over);
      removeEventListener('drop', drop);
    };
  }, []);
  const latestImages = useRef(addImages);
  latestImages.current = addImages;

  useKeys({ stage, undo: doc.undo, redo: doc.redo, fit }, (_, combo) => {
    if (!doc.ready) return false;
    const letter = TOOLS.find((one) => one.key.toLowerCase() === combo);
    if (letter) choose(letter.id);
    else if (combo === 'mod+a') setSelected(new Set(doc.now().keys()));
    else if (combo === 'escape') {
      setTool('select');
      setSelected(new Set());
    } else if (live.length === 0) return false;
    else if (combo === 'delete' || combo === 'backspace') remove();
    else if (combo === 'mod+d') duplicate();
    else if (combo === 'enter' && only) write(live[0]!);
    else {
      const far = combo.startsWith('shift+') ? 20 : 2;
      const [dx, dy] = { arrowleft: [-far, 0], arrowright: [far, 0], arrowup: [0, -far], arrowdown: [0, far] }[combo.replace('shift+', '')] ?? [0, 0];
      if (!dx && !dy) return false;
      doc.commit(moveItems(doc.now(), live, dx!, dy!));
    }
    return true;
  });

  const start = (template: Template | null) => {
    setStarted(true);
    if (!template) return;
    const items = templateItems(template);
    if (doc.commit(items)) stage.fit(boardBounds(items));
  };

  const drawing = tool === 'pen' || tool === 'marker';
  const options =
    live.length > 0 ? (
      <>
        {!(only?.type === 'image') && <Colours value={only?.color ?? null} onChange={paint} />}
        {only && isTexted(only) && <ToolButton icon={Pencil} label={t('canvas.edit')} shortcut="Enter" onClick={() => write(live[0]!)} />}
        {only && isTexted(only) && only.text.trim() !== '' && (
          <ToolButton icon={ListChecks} label={t(isTask(only) ? 'canvas.isTask' : 'canvas.toTask')} disabled={isTask(only)} onClick={toTask} />
        )}
        <ToolButton icon={BringToFront} label={t('canvas.toFront')} onClick={() => doc.commit(toFront(doc.now(), live))} />
        <ToolButton icon={Copy} label={t('canvas.duplicate')} shortcut="Ctrl+D" onClick={duplicate} />
        <ToolButton icon={Trash2} label={t('canvas.delete')} shortcut="Delete" danger onClick={remove} />
      </>
    ) : drawing || tool === 'sticky' || tool === 'shape' || tool === 'arrow' ? (
      <>
        <Colours value={colourOf(tool)} onChange={paint} />
        {drawing &&
          STROKE_WIDTHS.map((w, i) => (
            <button key={w} type="button" class="canvas-width" aria-pressed={w === width} aria-label={t(`canvas.widths.${(['thin', 'medium', 'thick'] as const)[i]!}`)} onMouseDown={(e) => e.preventDefault()} onClick={() => setWidth(w)}>
              <span class="canvas-width__dot" data-width={w} aria-hidden="true" />
              {t(`canvas.widths.${(['thin', 'medium', 'thick'] as const)[i]!}`)}
            </button>
          ))}
        {tool === 'shape' && SHAPE_KINDS.map((kind) => <ToolButton key={kind} icon={SHAPE_ICONS[kind]} label={t(`canvas.shapes.${kind}`)} pressed={kind === shape} onClick={() => setShape(kind)} />)}
      </>
    ) : undefined;

  /** What a screen reader and the keyboard can walk through; the drawing itself has no parts. */
  const listed = [...doc.items].filter(([, item]) => item.type !== 'stroke' && item.type !== 'arrow');
  return (
    <Chrome
      note={note}
      kind="board"
      stage={stage}
      history={doc}
      onDetails={onDetails}
      onPicture={() => void picture()}
      onFit={fit}
      options={options}
      tools={TOOLS.map(({ id, icon, key }) => <ToolButton key={id} icon={icon} label={t(`canvas.tool.${id}`)} shortcut={key} pressed={id === tool} onClick={() => choose(id)} />)}
    >
      {text.element}
      <ul class="visually-hidden" aria-label={t('canvas.items')}>
        {listed.map(([id, item]) => (
          <li key={id}>
            <button
              type="button"
              aria-pressed={selected.has(id)}
              onFocus={(e) => {
                // Only when the keyboard brought the focus here.
                if (!e.currentTarget.matches(':focus-visible')) return;
                setSelected(new Set([id]));
                stage.show(boundsOf(doc.now(), item));
              }}
              onClick={() => {
                setSelected(new Set([id]));
                write(id);
              }}
            >
              {t(`canvas.item.${item.type as 'sticky' | 'text' | 'shape' | 'image'}`)}
              {isTexted(item) && item.text ? `: ${item.text}` : ''}
            </button>
          </li>
        ))}
      </ul>
      <input
        ref={files}
        class="visually-hidden"
        type="file"
        accept="image/*"
        multiple
        tabIndex={-1}
        aria-label={t('canvas.tool.image')}
        onChange={(e) => {
          const list = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = '';
          void addImages(list);
        }}
      />
      {!doc.ready && (
        <div class="canvas-wait">
          {doc.failed ? <p role="alert">{t('notes.loadFailed')}</p> : <Skeleton lines={3} />}
        </div>
      )}
      {doc.ready && empty && !started && tool === 'select' && text.editing === null && (
        <section class="canvas-start" aria-label={t('canvas.startTitle')}>
          <h2 class="canvas-start__title">{t('canvas.startTitle')}</h2>
          <p class="canvas-start__lead">{t('canvas.startLead')}</p>
          <div class="canvas-start__choices">
            <Button variant="primary" onClick={() => start(null)}>
              {t('canvas.startEmpty')}
            </Button>
            {TEMPLATES.map((one) => (
              <Button key={one} onClick={() => start(one)}>
                {t(`canvas.templates.${one}`)}
              </Button>
            ))}
          </div>
        </section>
      )}
    </Chrome>
  );
}
