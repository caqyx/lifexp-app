// A canvas element with its stage and palette (nb-1), for both editors.
import type { RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { centreOf, fitTo, toScreen, zoomAt, type Rect, type View } from '@/domain/canvas';
import { cssDurationMs } from '@/ui/motion';
import { onThemeChange, readPalette, type Palette } from './palette';
import { createStage, type Stage, type StageHandlers } from './stage';
import { forgetText } from './text';

export interface StageHandle {
  ref: RefObject<HTMLCanvasElement>;
  /** null until the element is there. */
  stage: Stage | null;
  palette: () => Palette;
  /** Moves there smoothly. */
  glide: (to: View) => void;
  /** All of it on the screen; `at once` when it opens. */
  fit: (bounds: Rect | null, atOnce?: boolean) => void;
  /** Pans just enough to show it, and comes at least this close. */
  show: (box: Rect, closest?: number) => void;
}

/** `handlers` may close over the render's values: the stage always asks for the latest. */
export function useStage(handlers: StageHandlers): StageHandle {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef(handlers);
  latest.current = handlers;
  const palette = useRef<Palette | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const gliding = useRef(0);

  const colours = () => (palette.current ??= readPalette());
  useEffect(() => {
    if (!ref.current) return;
    const made = createStage(ref.current, () => latest.current);
    setStage(made);
    const again = () => {
      palette.current = null;
      made.redraw();
    };
    const stopTheme = onThemeChange(again);
    // Text measured with the stand-in font is measured again with the real one.
    void document.fonts.load(`500 16px ${colours().font}`).then(() => {
      forgetText();
      made.redraw();
    }, () => undefined);
    return () => {
      cancelAnimationFrame(gliding.current);
      stopTheme();
      made.stop();
    };
  }, []);
  // What the editor shows may have changed with this render.
  useEffect(() => stage?.redraw());

  const glide = (to: View) => {
    if (!stage) return;
    cancelAnimationFrame(gliding.current);
    const from = stage.view.peek();
    const duration = cssDurationMs('--duration-base');
    if (duration === 0) return stage.setView(to);
    const start = performance.now();
    const tick = () => {
      const k = Math.min(1, (performance.now() - start) / duration);
      const e = 1 - (1 - k) ** 3;
      // Between two scales by ratio: every step looks as big as the last.
      const scale = from.scale * (to.scale / from.scale) ** e;
      stage.setView({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, scale: k === 1 ? to.scale : scale });
      if (k < 1) gliding.current = requestAnimationFrame(tick);
    };
    tick();
  };
  return {
    ref,
    stage,
    palette: colours,
    glide,
    fit(bounds, atOnce = false) {
      if (!stage) return;
      const size = stage.size();
      const to = bounds ? fitTo(bounds, size, { x: Math.min(150, size.w / 9), y: Math.min(80, size.h / 8) }) : { x: -size.w / 2, y: -size.h / 2, scale: 1 };
      if (atOnce) stage.setView(to);
      else glide(to);
    },
    show(box, closest = 0) {
      if (!stage) return;
      const { w, h } = stage.size();
      const was = stage.view.peek();
      const view = was.scale < closest ? zoomAt(was, toScreen(was, centreOf(box)), closest / was.scale) : was;
      const pad = { x: Math.min(110, w / 6), y: Math.min(96, h / 6) };
      const near = (start: number, length: number, origin: number, room: number, margin: number) => {
        const low = (start - origin) * view.scale;
        const high = low + length * view.scale;
        if (low < margin) return (low - margin) / view.scale;
        if (high > room - margin) return Math.min((high - room + margin) / view.scale, (low - margin) / view.scale);
        return 0;
      };
      const dx = near(box.x, box.w, view.x, w, pad.x);
      const dy = near(box.y, box.h, view.y, h, pad.y);
      if (dx || dy || view !== was) glide({ ...view, x: view.x + dx, y: view.y + dy });
    },
  };
}
