// Typing on a canvas (nb-1): one text area laid over the item, moving and growing with it.
// It is always on the page, so a tap can focus it at once and the phone's keyboard opens.
import { useEffect, useRef, useState } from 'preact/hooks';
import { toScreen, type Rect } from '@/domain/canvas';
import type { StageHandle } from './useStage';
import { fittedText, fontOf, textBlock } from './text';

export interface TextEdit {
  id: string;
  text: string;
  /** Where the text goes, in the plane; asked again as the text grows. */
  box: (text: string) => Rect;
  size: number;
  weight: number;
  /** Smaller letters when it does not fit, as the item draws it. */
  shrink?: boolean;
  align: 'left' | 'center';
  color: string;
  max: number;
  label: string;
  /** The person finished (Escape, a tap elsewhere, a key taken by onKey). */
  done: (text: string) => void;
  /** Returns true when it took the key. */
  onKey?: (e: KeyboardEvent, finish: () => void) => boolean;
}

export function useTextEditor(handle: StageHandle, family: () => string) {
  const { stage } = handle;
  const area = useRef<HTMLTextAreaElement>(null);
  const edit = useRef<TextEdit | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  const place = () => {
    const el = area.current;
    const now = edit.current;
    if (!el || !now || !stage) return;
    const view = stage.view.peek();
    const box = now.box(el.value);
    const { block, size } = now.shrink
      ? fittedText(el.value || ' ', now.weight, family(), now.size, box)
      : { block: textBlock(el.value || ' ', fontOf(now.size, now.weight, family()), now.size, box.w), size: now.size };
    const at = toScreen(view, box);
    const top = now.align === 'center' ? Math.max(0, (box.h - block.h) / 2) : 0;
    // Letters under 16 px make an iPhone zoom the whole page: they are 16 and drawn smaller.
    const scale = Math.min(1, (size * view.scale) / 16);
    const k = view.scale / scale;
    const vars = { x: at.x, y: at.y + top * view.scale, w: box.w * k + 2, h: Math.max(block.h, size * 1.35) * k + 4, size: size * k };
    for (const [name, value] of Object.entries(vars)) el.style.setProperty(`--text-${name}`, `${value}px`);
    el.style.setProperty('--text-scale', String(scale));
    el.style.setProperty('--text-color', now.color);
    el.style.setProperty('--text-weight', String(now.weight));
    el.dataset.align = now.align;
  };
  // It moves with the plane.
  const follow = useRef(place);
  follow.current = place;
  useEffect(() => stage?.view.subscribe(() => follow.current()), [stage]);

  const show = useRef(handle.show);
  show.current = handle.show;
  // The phone's keyboard took part of the screen: what is typed stays in sight.
  useEffect(() => {
    if (editing === null || !window.visualViewport) return;
    const viewport = window.visualViewport;
    let frame = 0;
    const resized = () => {
      cancelAnimationFrame(frame);
      // After the page has taken its new height (Chrome).
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => edit.current && area.current && show.current(edit.current.box(area.current.value)));
      });
    };
    viewport.addEventListener('resize', resized);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', resized);
    };
  }, [editing]);

  const finish = () => {
    const now = edit.current;
    const el = area.current;
    if (!now || !el) return;
    edit.current = null;
    setEditing(null);
    const text = el.value.replace(/\s+$/, '');
    el.blur();
    now.done(text);
  };

  return {
    editing,
    active: () => edit.current !== null,
    finish,
    start(next: TextEdit) {
      finish();
      const el = area.current;
      if (!el) return;
      edit.current = next;
      setEditing(next.id);
      el.value = next.text;
      el.maxLength = next.max;
      el.setAttribute('aria-label', next.label);
      // Before the render that shows it: focus only counts inside the tap itself.
      el.dataset.open = 'true';
      place();
      el.focus({ preventScroll: true });
      el.select();
      // Close enough to read what is being typed.
      show.current(next.box(next.text), 14 / next.size);
    },
    /** To be placed over the canvas. */
    element: (
      <textarea
        ref={area}
        class="canvas-text"
        data-open={editing !== null}
        tabIndex={-1}
        rows={1}
        onInput={() => {
          place();
          // The item grows, and may move, as it is typed.
          if (edit.current && area.current) show.current(edit.current.box(area.current.value));
        }}
        onBlur={finish}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.isComposing) return;
          if (edit.current?.onKey?.(e, finish)) e.preventDefault();
          else if (e.key === 'Escape') {
            e.preventDefault();
            finish();
          }
        }}
      />
    ),
  };
}

export type TextEditor = ReturnType<typeof useTextEditor>;
