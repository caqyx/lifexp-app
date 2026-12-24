// The endless plane under a mind map and a whiteboard (nb-1): it draws when asked, once a
// frame, and turns the mouse, fingers and the wheel into moving, zooming and gestures in
// the plane's coordinates. Two fingers always move and zoom; what one does is the editor's.
import { signal, type ReadonlySignal } from '@preact/signals';
import { panBy, toWorld, zoomAt, type Point, type Size, type View } from '@/domain/canvas';

export interface Press {
  /** In the plane. */
  at: Point;
  screen: Point;
  touch: boolean;
  shift: boolean;
}

export interface StageHandlers {
  draw: (ctx: CanvasRenderingContext2D, view: View, size: Size) => void;
  /** 'pan' leaves the press to the stage; anything else is the editor's gesture. */
  down: (press: Press) => 'pan' | 'gesture';
  move: (press: Press, all: readonly Point[]) => void;
  up: (press: Press) => void;
  /** A second finger came, or the system took the pointer: the gesture did not happen. */
  cancel: () => void;
  /** A press and release that went nowhere while panning (a tap on nothing). */
  tap?: (press: Press) => void;
  hover?: (press: Press) => string;
}

export interface Stage {
  view: ReadonlySignal<View>;
  size: () => Size;
  setView: (view: View) => void;
  redraw: () => void;
  stop: () => void;
}

const TAP_SLOP = 6;

export function createStage(canvas: HTMLCanvasElement, handlers: () => StageHandlers): Stage {
  const ctx = canvas.getContext('2d')!;
  const view = signal<View>({ x: 0, y: 0, scale: 1 });
  let size: Size = { w: 0, h: 0 };
  let frame = 0;

  const draw = () => {
    frame = 0;
    const ratio = canvas.width / Math.max(1, size.w);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    handlers().draw(ctx, view.peek(), size);
  };
  const redraw = () => {
    frame ||= requestAnimationFrame(draw);
  };
  const setView = (next: View) => {
    view.value = next;
    redraw();
  };
  const measure = () => {
    const box = canvas.getBoundingClientRect();
    const ratio = Math.min(3, devicePixelRatio || 1);
    size = { w: box.width, h: box.height };
    canvas.width = Math.max(1, Math.round(box.width * ratio));
    canvas.height = Math.max(1, Math.round(box.height * ratio));
    // Setting the size clears it: drawn again in the same frame, so it never blinks.
    cancelAnimationFrame(frame);
    draw();
  };
  const resize = new ResizeObserver(measure);
  resize.observe(canvas);

  const local = (e: { clientX: number; clientY: number }): Point => {
    const box = canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const press = (e: PointerEvent): Press => {
    const screen = local(e);
    return { at: toWorld(view.peek(), screen), screen, touch: e.pointerType === 'touch', shift: e.shiftKey };
  };

  const fingers = new Map<number, Point>();
  let mode: 'idle' | 'gesture' | 'pan' | 'pinch' = 'idle';
  let start: Point = { x: 0, y: 0 };
  let moved = false;
  let space = false;

  const cursor = (value: string) => {
    canvas.dataset.cursor = value;
  };
  const down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button === 2) return;
    // A stylus that hovers or a mouse button added to another is not a second finger.
    if (e.pointerType === 'mouse' && fingers.size > 0) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, local(e));
    if (fingers.size === 2) {
      if (mode === 'gesture') handlers().cancel();
      mode = 'pinch';
      return;
    }
    if (fingers.size > 2) return;
    start = local(e);
    moved = false;
    mode = space || e.button === 1 || handlers().down(press(e)) === 'pan' ? 'pan' : 'gesture';
    if (mode === 'pan') cursor('grabbing');
  };
  const move = (e: PointerEvent) => {
    const last = fingers.get(e.pointerId);
    if (!last) {
      if (e.pointerType !== 'touch') cursor(space ? 'grab' : (handlers().hover?.(press(e)) ?? 'default'));
      return;
    }
    const now = local(e);
    if (mode === 'pinch') {
      const [other] = [...fingers].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
      if (other) {
        const before = Math.hypot(last.x - other.x, last.y - other.y);
        const after = Math.hypot(now.x - other.x, now.y - other.y);
        const middle = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 };
        const moving = panBy(view.peek(), (now.x - last.x) / 2, (now.y - last.y) / 2);
        setView(before > 0 ? zoomAt(moving, middle, after / before) : moving);
      }
    } else {
      if (Math.hypot(now.x - start.x, now.y - start.y) > TAP_SLOP) moved = true;
      if (mode === 'pan' && moved) setView(panBy(view.peek(), now.x - last.x, now.y - last.y));
      if (mode === 'gesture') {
        // Every point the pen went through, not just one per frame.
        const all = (e.getCoalescedEvents?.() ?? []).map((c) => toWorld(view.peek(), local(c)));
        handlers().move(press(e), all.length > 0 ? all : [press(e).at]);
      }
    }
    fingers.set(e.pointerId, now);
  };
  const end = (e: PointerEvent, cancelled: boolean) => {
    if (!fingers.delete(e.pointerId)) return;
    if (mode === 'gesture') {
      if (cancelled) handlers().cancel();
      else handlers().up(press(e));
    } else if (mode === 'pan' && !moved && !cancelled) handlers().tap?.(press(e));
    // The finger left after a pinch does not start drawing where it happens to be.
    if (fingers.size === 0) mode = 'idle';
    if (mode === 'idle') cursor(space ? 'grab' : (handlers().hover?.(press(e)) ?? 'default'));
  };
  const up = (e: PointerEvent) => end(e, false);
  const cancel = (e: PointerEvent) => end(e, true);

  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const line = e.deltaMode === 1 ? 32 : 1;
    // A pinch on a trackpad comes as ctrl + wheel. A mouse wheel moves in big whole steps,
    // two fingers on a trackpad in small ones and sideways: the wheel zooms, they pan.
    const mouse = e.deltaX === 0 && (e.deltaMode === 1 || (Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY)));
    if (e.ctrlKey || e.metaKey || (mouse && !e.shiftKey)) {
      const speed = e.ctrlKey && !mouse ? 0.01 : 0.0016;
      setView(zoomAt(view.peek(), local(e), Math.exp(-e.deltaY * line * speed)));
    } else if (e.shiftKey && e.deltaX === 0) setView(panBy(view.peek(), -e.deltaY * line, 0));
    else setView(panBy(view.peek(), -e.deltaX * line, -e.deltaY * line));
  };
  const typing = () => document.activeElement instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(document.activeElement.tagName);
  const key = (e: KeyboardEvent) => {
    if (e.code !== 'Space' || typing()) return;
    space = e.type === 'keydown';
    cursor(space ? 'grab' : 'default');
    e.preventDefault();
  };

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('wheel', wheel, { passive: false });
  addEventListener('keydown', key);
  addEventListener('keyup', key);
  return {
    view,
    size: () => size,
    setView,
    redraw,
    stop() {
      resize.disconnect();
      cancelAnimationFrame(frame);
      removeEventListener('keydown', key);
      removeEventListener('keyup', key);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', cancel);
      canvas.removeEventListener('wheel', wheel);
    },
  };
}
