// The mind map (nb-1): type an idea, Tab for one under it, Enter for the next one beside
// it. The app places them; dragging one onto another moves its branch there, dragging it
// elsewhere leaves it where it was dropped, and "Uporządkuj" puts everything back in order.
import { CornerDownRight, ListChecks, ListPlus, Pencil, Sparkles, Trash2 } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { applyPatch, centreOf, contains, panBy, union, type CanvasColor, type Point, type Rect } from '@/domain/canvas';
import {
  addChild, addSibling, deleteIdea, descendants, healed, IDEA_TEXT_MAX, ideaFrom, ideaJson, IDEAS_MAX, layoutMap, neighbour, placeIdea, reparent, ROOT_ID, swapSibling, tidyUp,
  type Idea, type MindMap, type Placed,
} from '@/domain/mindmap';
import { t } from '@/i18n';
import { Skeleton } from '@/ui/components/Display';
import { cssDurationMs } from '@/ui/motion';
import { showToast } from '@/ui/toast';
import type { EditorProps } from './BoardEditor';
import { Chrome, Colours, ToolButton } from './Chrome';
import { clearPlane, drawMap, enterView, IDEA_MAX_WIDTH, ideaSize } from './draw';
import { savePicture } from './pictures';
import { newItemId, useCanvasDoc } from './useCanvasDoc';
import { useKeys } from './useKeys';
import { useMakeTask } from './useMakeTask';
import { useStage } from './useStage';
import { useTextEditor } from './useTextEditor';

interface Drag {
  id: string;
  from: Point;
  by: Point;
  moved: boolean;
  target: string | null;
}

export default function MapEditor({ uid, note, navigate, onDetails, onEmpty }: EditorProps) {
  const doc = useCanvasDoc<Idea>(uid, note.id, ideaFrom, ideaJson);
  const [selected, setSelected] = useState<string>(ROOT_ID);
  /** An idea being typed for the first time: it becomes real once it says something. */
  const [draft, setDraft] = useState<{ id: string; idea: Idea } | null>(null);
  const draftNow = useRef(draft);
  draftNow.current = draft;
  const drag = useRef<Drag | null>(null);
  const lastTap = useRef({ id: '', time: 0 });
  const { make: makeTask, isTask } = useMakeTask(uid, navigate);

  const map = (): MindMap => {
    const d = draftNow.current;
    return healed(d ? applyPatch(doc.now(), new Map([[d.id, d.idea]])) : doc.now());
  };
  const place = (of: MindMap): Map<string, Placed> => layoutMap(of, (_, idea, depth) => ideaSize(idea, depth, stage.palette().font, t('canvas.map.empty')));

  // Where each idea is drawn: on its way from where it was to where it belongs.
  const motion = useRef<{ at: Map<string, Placed>; from: Map<string, Placed>; goal: string; start: number }>({ at: new Map(), from: new Map(), goal: '', start: 0 });
  const positions = (goal: ReadonlyMap<string, Placed>): Map<string, Placed> => {
    const m = motion.current;
    const key = [...goal].map(([id, p]) => `${id}:${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.w)}`).join('|');
    if (key !== m.goal) {
      // The first look is not an arrival.
      m.start = m.goal === '' ? -Infinity : performance.now();
      m.goal = key;
      m.from = m.at;
    }
    const duration = cssDurationMs('--duration-base');
    const k = duration === 0 ? 1 : Math.min(1, (performance.now() - m.start) / duration);
    const e = 1 - (1 - k) ** 3;
    m.at = new Map(
      [...goal].map(([id, p]) => {
        // A new idea grows out of its parent.
        const was = m.from.get(id) ?? m.from.get(map().get(id)?.parent ?? '');
        if (!was || e === 1) return [id, p];
        const from = centreOf(was);
        const to = centreOf(p);
        return [id, { ...p, x: from.x + (to.x - from.x) * e - p.w / 2, y: from.y + (to.y - from.y) * e - p.h / 2 }];
      }),
    );
    if (k < 1) stage.stage?.redraw();
    return m.at;
  };
  /** With the branch that hangs from the pointer. */
  const lifted = (at: ReadonlyMap<string, Placed>, now: MindMap): ReadonlyMap<string, Placed> => {
    const d = drag.current;
    if (!d?.moved) return at;
    const out = new Map(at);
    for (const id of [d.id, ...descendants(now, d.id)]) {
      const p = out.get(id);
      if (p) out.set(id, { ...p, x: p.x + d.by.x, y: p.y + d.by.y });
    }
    return out;
  };
  const ideaAt = (p: Point, not: ReadonlySet<string> = new Set()): string | null => {
    for (const [id, box] of [...motion.current.at].reverse()) if (!not.has(id) && contains(box, p, 4)) return id;
    return null;
  };

  const stage = useStage({
    draw(ctx, view, size) {
      const palette = stage.palette();
      clearPlane(ctx, size, palette, view);
      if (!doc.ready) return;
      enterView(ctx, view);
      const now = map();
      drawMap(ctx, palette, now, lifted(positions(place(now)), now), t('canvas.map.empty'), isTask, { selected, target: drag.current?.target ?? null, editing: text.editing });
    },
    down({ at }) {
      // Nothing can be changed before it is known what is there.
      if (!doc.ready) return 'pan';
      text.finish();
      const id = ideaAt(at);
      if (!id) return 'pan';
      setSelected(id);
      drag.current = { id, from: at, by: { x: 0, y: 0 }, moved: false, target: null };
      return 'gesture';
    },
    move({ at }) {
      const d = drag.current;
      if (!d) return;
      d.by = { x: at.x - d.from.x, y: at.y - d.from.y };
      if (!d.moved && Math.hypot(d.by.x, d.by.y) * (stage.stage?.view.peek().scale ?? 1) < 6) return;
      if (d.id === ROOT_ID) {
        // The middle does not move: the plane does.
        const s = stage.stage;
        if (s) s.setView(panBy(s.view.peek(), d.by.x * s.view.peek().scale, d.by.y * s.view.peek().scale));
        return;
      }
      d.moved = true;
      const now = map();
      const over = ideaAt(at, new Set([d.id, ...descendants(now, d.id)]));
      d.target = over !== null && over !== now.get(d.id)?.parent ? over : null;
      stage.stage?.redraw();
    },
    up({ at }) {
      const d = drag.current;
      if (!d) return;
      if (!d.moved) {
        drag.current = null;
        const twice = lastTap.current.id === d.id && performance.now() - lastTap.current.time < 400;
        lastTap.current = { id: d.id, time: performance.now() };
        if (twice) write(d.id);
        return;
      }
      const now = map();
      const box = motion.current.at.get(d.id);
      const parent = now.get(d.id)?.parent;
      const from = parent ? motion.current.at.get(parent) : undefined;
      // It stays where it was let go; the rest moves from where it is.
      motion.current.at = new Map(lifted(motion.current.at, now));
      drag.current = null;
      if (d.target) {
        const root = motion.current.at.get(ROOT_ID);
        doc.commit(reparent(now, d.id, d.target, root && at.x < centreOf(root).x ? 'left' : 'right'));
      } else if (box && from) {
        const c = centreOf(box);
        const p = centreOf(from);
        doc.commit(placeIdea(now, d.id, { x: c.x + d.by.x - p.x, y: c.y + d.by.y - p.y }));
      }
      stage.stage?.redraw();
    },
    cancel() {
      drag.current = null;
      stage.stage?.redraw();
    },
    tap: () => undefined,
    hover: ({ at }) => (ideaAt(at) ? 'pointer' : 'grab'),
  });
  const text = useTextEditor(stage, () => stage.palette().font);

  const reveal = (id: string, of: MindMap = map()) => {
    const box = place(of).get(id);
    if (box) stage.show(box);
  };
  const select = (id: string) => {
    setSelected(id);
    reveal(id);
  };

  const FONTS = [{ size: 20, weight: 700 }, { size: 16, weight: 600 }] as const;
  /** Opens an idea for typing; Tab and Enter finish it and go on to the next. */
  const write = (id: string, fresh?: Idea, back = ROOT_ID) => {
    const start = fresh ?? map().get(id);
    if (!start) return;
    if (fresh) {
      setDraft((draftNow.current = { id, idea: fresh }));
      reveal(id);
    }
    setSelected(id);
    const depth = place(map()).get(id)?.depth ?? 2;
    const font = FONTS[depth] ?? { size: 15, weight: 500 };
    let next: 'child' | 'sibling' | null = null;
    text.start({
      id,
      text: start.text,
      ...font,
      align: 'center',
      color: stage.palette().text,
      max: IDEA_TEXT_MAX,
      label: t('canvas.map.type'),
      box(value) {
        // The idea grows as it is typed, and the map makes room.
        const now = map();
        const growing = applyPatch(now, new Map([[id, { ...(now.get(id) ?? start), text: value }]]));
        const p = place(growing).get(id)!;
        return { x: p.x + p.w / 2 - Math.max(p.w, 80) / 2, y: p.y, w: Math.min(IDEA_MAX_WIDTH, Math.max(p.w, 80)) + 2, h: p.h };
      },
      onKey(e, finish) {
        if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
          next = e.key === 'Tab' ? 'child' : fresh ? 'sibling' : null;
          finish();
          return true;
        }
        return false;
      },
      done(value) {
        const said = value.trim();
        if (fresh) setDraft((draftNow.current = null));
        if (fresh && !said) {
          setSelected(back);
          return;
        }
        const now = doc.now().get(id) ?? fresh ?? start;
        if (said && (fresh || said !== now.text) && !doc.commit(new Map([[id, { ...now, text: said }]]))) return;
        if (next) add(next, id);
      },
    });
  };
  const add = (what: 'child' | 'sibling', to = selected) => {
    text.finish();
    const now = map();
    if (now.size >= IDEAS_MAX) return void showToast({ message: t('canvas.map.limit', { max: IDEAS_MAX }), tone: 'negative' });
    const id = newItemId();
    const idea = (what === 'child' ? addChild(now, to, id) : addSibling(now, to, id)).get(id);
    if (idea) write(id, idea, to);
  };
  const remove = () => {
    const parent = map().get(selected)?.parent;
    if (parent && doc.commit(deleteIdea(map(), selected))) setSelected(parent);
  };

  const items = map();
  const idea = items.get(selected);
  // What was selected may be gone (undo, another device).
  useEffect(() => {
    if (!idea) setSelected(ROOT_ID);
  }, [!idea]);
  const empty = doc.items.size <= 1;
  useEffect(() => onEmpty(doc.ready && empty), [doc.ready, empty]);

  const bounds = (): Rect | null => union(place(map()).values());
  const fit = () => stage.fit(bounds());
  const opened = useRef(false);
  useEffect(() => {
    if (!doc.ready || !stage.stage || opened.current) return;
    opened.current = true;
    stage.fit(bounds(), true);
  }, [doc.ready, stage.stage]);

  useKeys({ stage, undo: doc.undo, redo: doc.redo, fit }, (_, combo) => {
    if (!doc.ready) return false;
    const way = ({ arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down' } as const)[combo];
    if (way) {
      const next = neighbour(place(map()), selected, way);
      if (next) select(next);
    } else if (combo === 'tab') add('child');
    else if (combo === 'enter') add('sibling');
    else if (combo === 'f2' || combo === ' ') write(selected);
    else if (combo === 'delete' || combo === 'backspace') remove();
    else if (combo === 'alt+arrowup' || combo === 'alt+arrowdown') doc.commit(swapSibling(map(), selected, combo === 'alt+arrowup' ? -1 : 1));
    else return false;
    return true;
  });

  const picture = async () => {
    text.finish();
    const now = map();
    const placed = place(now);
    const palette = stage.palette();
    try {
      if (await savePicture(note.title, union(placed.values())!, palette, (ctx) => drawMap(ctx, palette, now, placed, '', isTask, null))) showToast({ message: t('canvas.pictureSaved'), tone: 'positive' });
    } catch {
      showToast({ message: t('canvas.pictureFailed'), tone: 'negative' });
    }
  };
  const toTask = () => {
    if (!idea) return;
    const task = makeTask(idea.text);
    if (task) doc.commit(new Map([[selected, { ...idea, task }]]));
  };
  const isRoot = selected === ROOT_ID;
  const saved = doc.items.has(selected);

  /** The tree in words, for a screen reader and the keyboard. */
  const branch = (parent: string) => {
    const own = [...items].filter(([, i]) => i.parent === parent).sort((a, b) => a[1].order - b[1].order);
    if (own.length === 0) return null;
    return <ul>{own.map(([id, i]) => line(id, i))}</ul>;
  };
  const line = (id: string, i: Idea) => (
    <li key={id}>
      <button
        type="button"
        aria-pressed={id === selected}
        onFocus={(e) => {
          if (e.currentTarget.matches(':focus-visible')) select(id);
        }}
        onClick={() => write(id)}
      >
        {i.text || t('canvas.map.empty')}
      </button>
      {branch(id)}
    </li>
  );

  return (
    <Chrome
      note={note}
      kind="mindmap"
      stage={stage}
      history={doc}
      onDetails={onDetails}
      onPicture={() => void picture()}
      onFit={fit}
      options={
        doc.ready && saved && text.editing === null ? (
          <Colours value={place(items).get(selected)?.color ?? null} onChange={(color: CanvasColor) => idea && doc.commit(new Map([[selected, { ...idea, color }]]))} />
        ) : undefined
      }
      tools={
        <>
          <ToolButton icon={CornerDownRight} label={t('canvas.map.child')} shortcut="Tab" disabled={!doc.ready} onClick={() => add('child')} />
          <ToolButton icon={ListPlus} label={t('canvas.map.sibling')} shortcut="Enter" disabled={!doc.ready || isRoot} onClick={() => add('sibling')} />
          <ToolButton icon={Pencil} label={t('canvas.edit')} shortcut="F2" disabled={!doc.ready} onClick={() => write(selected)} />
          <ToolButton icon={ListChecks} label={t(isTask(idea) ? 'canvas.isTask' : 'canvas.toTask')} disabled={!saved || !idea?.text || isTask(idea)} onClick={toTask} />
          <ToolButton icon={Trash2} label={t('canvas.delete')} shortcut="Delete" danger disabled={!saved || isRoot} onClick={remove} />
          <ToolButton icon={Sparkles} label={t('canvas.map.tidy')} disabled={![...items.values()].some((i) => i.at)} onClick={() => doc.commit(tidyUp(map()))} />
        </>
      }
    >
      {text.element}
      <div class="visually-hidden" role="group" aria-label={t('canvas.items')}>
        <ul>{line(ROOT_ID, items.get(ROOT_ID)!)}</ul>
      </div>
      {!doc.ready && <div class="canvas-wait">{doc.failed ? <p role="alert">{t('notes.loadFailed')}</p> : <Skeleton lines={3} />}</div>}
    </Chrome>
  );
}
