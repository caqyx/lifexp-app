// Motion helpers for what CSS alone cannot trigger (docs/v2/PLAN.md 7.1: 150-250 ms,
// transform and opacity only, so the compositor animates without layout work).
// Durations come from the tokens (tokens.css), which are 0 ms when the system asks
// for reduced motion, so every animation here honours that setting too.

/** A duration token in ms, e.g. cssDurationMs('--duration-exit') → 160. */
export function cssDurationMs(token: string, element: Element = document.documentElement): number {
  const value = getComputedStyle(element).getPropertyValue(token).trim();
  const ms = parseFloat(value);
  if (!Number.isFinite(ms)) return 0;
  return value.endsWith('ms') ? ms : ms * 1000;
}

let enterRuns = 0;

/**
 * A new screen rising into place: the element keeps its content and state, only
 * its frame animates (no remount, so nothing reloads).
 *
 * Chrome works out the style of an element whose only change is a starting
 * animation from the style it kept from that element's last full calculation.
 * After a modal layer (Sheet, ConfirmDialog) opened and closed, that kept style can
 * still say "inert": the screen then came in looking normal but took no taps until
 * a reload (tests/v2/modal.spec.js). Changing a variable on the element in the same
 * frame makes Chrome calculate its style in full.
 */
export function playEnter(element: HTMLElement | null): void {
  if (!element || typeof element.animate !== 'function') return;
  const duration = cssDurationMs('--duration-enter', element);
  if (duration === 0) return;
  const easing = getComputedStyle(element).getPropertyValue('--ease-out').trim() || 'ease-out';
  element.style.setProperty('--enter-run', String(++enterRuns));
  element.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], {
    duration,
    easing,
  });
}

/** Where the elements are now (their top edge on the screen), for playMoves after a change. */
export function topsOf(root: Element | null, selector: string): Map<Element, number> {
  return new Map([...(root?.querySelectorAll(selector) ?? [])].map((el) => [el, el.getBoundingClientRect().top]));
}

/**
 * After a change of layout: what has a new place slides there from the old one. An element
 * inside another one that moves only makes up the difference. New elements bring their
 * own entrance (CSS).
 */
export function playMoves(root: Element | null, selector: string, before: ReadonlyMap<Element, number>): void {
  const duration = root ? cssDurationMs('--duration-enter', root) : 0;
  if (!root || duration === 0) return;
  const easing = getComputedStyle(root).getPropertyValue('--ease-out').trim() || 'ease-out';
  const shifts = new Map<Element, number>();
  for (const [el, top] of topsOf(root, selector)) {
    const was = before.get(el);
    if (was !== undefined) shifts.set(el, was - top);
  }
  for (const [el, shift] of shifts) {
    let around = el.parentElement;
    while (around && !shifts.has(around)) around = around.parentElement;
    const own = shift - (around ? shifts.get(around)! : 0);
    if (Math.abs(own) < 0.5) continue;
    el.animate([{ transform: `translateY(${own}px)` }, { transform: 'none' }], { duration, easing });
  }
}

/** Fades out and stays invisible until the caller removes it. */
export async function playLeave(element: Element | null): Promise<void> {
  if (!element) return;
  const easing = getComputedStyle(element).getPropertyValue('--ease-in').trim() || 'ease-in';
  await element
    .animate([{ opacity: 1 }, { opacity: 0 }], { duration: cssDurationMs('--duration-exit', element), easing, fill: 'forwards' })
    .finished.catch(() => undefined);
}
