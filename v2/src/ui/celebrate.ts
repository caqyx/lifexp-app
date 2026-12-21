// A short burst when something is achieved (rw-1): a badge, a goal, a new level. Drawn
// over the page with transform and opacity only, it takes no taps, says nothing to a
// screen reader (the toast does) and is gone in under two seconds. With reduced motion
// there is none (the duration token is 0).
import { cssDurationMs } from './motion';
import './celebrate.css';

export type BurstKind = 'sparks' | 'confetti' | 'coins' | 'stars' | 'none';

const PIECES: Record<Exclude<BurstKind, 'none'>, { count: number; colors: readonly string[]; rain: boolean }> = {
  sparks: { count: 26, colors: ['var(--color-accent-text)', 'var(--color-warning)', 'var(--color-accent)'], rain: false },
  confetti: {
    count: 60,
    colors: ['var(--palette-violet)', 'var(--palette-blue)', 'var(--palette-green)', 'var(--palette-amber)', 'var(--palette-red)', 'var(--palette-pink)'],
    rain: true,
  },
  coins: { count: 28, colors: ['#ffd166'], rain: true },
  stars: { count: 30, colors: ['#ffe08a', '#ffffff', 'var(--palette-violet)'], rain: false },
};

let current: HTMLElement | null = null;

export function celebrate(kind: BurstKind): void {
  const duration = cssDurationMs('--duration-celebrate');
  if (kind === 'none' || duration === 0) return;
  current?.remove();
  const { count, colors, rain } = PIECES[kind];
  const layer = document.createElement('div');
  layer.className = `ui-burst ui-burst--${kind}`;
  layer.setAttribute('aria-hidden', 'true');
  const { innerWidth: w, innerHeight: h } = window;
  const random = (from: number, to: number) => from + Math.random() * (to - from);
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('span');
    piece.className = 'ui-burst__piece';
    piece.style.setProperty('--piece', colors[i % colors.length]!);
    layer.append(piece);
    const turn = `rotate(${random(-540, 540)}deg)`;
    const delay = rain ? random(0, duration * 0.25) : random(0, 90);
    // Rain falls from above the screen; a burst flies out from its middle.
    const angle = (i / count) * Math.PI * 2 + random(-0.2, 0.2);
    const reach = random(0.18, 0.46) * Math.min(w, h * 0.8);
    const start = rain ? [random(0, w), -24] : [w / 2, h * 0.38];
    const end = rain ? [start[0]! + random(-60, 60), random(h * 0.55, h + 24)] : [w / 2 + Math.cos(angle) * reach, h * 0.38 + Math.sin(angle) * reach];
    const at = ([x, y]: number[], scale: number, extra = '') => `translate(${x}px, ${y}px) scale(${scale}) ${extra}`;
    piece.animate(
      [
        { transform: at(start, rain ? 1 : 0.2), opacity: rain ? 1 : 0 },
        { opacity: 1, offset: 0.15 },
        { opacity: 1, offset: 0.7 },
        { transform: at(end, rain ? 1 : 0.6, turn), opacity: 0 },
      ],
      { duration: duration - delay, delay, easing: rain ? 'cubic-bezier(0.3, 0.2, 0.7, 1)' : 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'both' },
    );
  }
  document.body.append(layer);
  current = layer;
  setTimeout(() => {
    layer.remove();
    if (current === layer) current = null;
  }, duration + 50);
}
