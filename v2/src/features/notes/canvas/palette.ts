// The colours a canvas is drawn with (nb-1): the theme's own for the plane and its text,
// and the named ones (domain/canvas CANVAS_COLORS) in a tone that reads in this mode.
import type { CanvasColor } from '@/domain/canvas';

export interface Palette {
  bg: string;
  surface: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  onAccent: string;
  font: string;
  /** Lines, text and outlines. */
  line: Record<CanvasColor, string>;
  /** Sticky notes: paper in every theme, always with dark text (paperText). */
  paper: Record<CanvasColor, string>;
  paperText: string;
}

const LINES: Record<'dark' | 'light', Record<Exclude<CanvasColor, 'ink'>, string>> = {
  dark: { violet: '#9a93ff', teal: '#2fd0d0', green: '#4ecca3', yellow: '#f5c84b', orange: '#ff9f43', red: '#ff7b7b', pink: '#ff7ac1' },
  light: { violet: '#5b50e6', teal: '#0b8385', green: '#177f58', yellow: '#946b00', orange: '#b95c08', red: '#cf3636', pink: '#c02f80' },
};

const PAPER: Record<CanvasColor, string> = {
  ink: '#e6e8ee',
  violet: '#d3cfff',
  teal: '#b8ecec',
  green: '#c6f0da',
  yellow: '#ffe99a',
  orange: '#ffd6a8',
  red: '#ffc9c5',
  pink: '#ffcde8',
};

export function readPalette(): Palette {
  const root = document.documentElement;
  const css = getComputedStyle(root);
  const token = (name: string) => css.getPropertyValue(name).trim();
  const text = token('--color-text');
  return {
    bg: token('--color-bg'),
    surface: token('--color-surface'),
    border: token('--color-border'),
    text,
    muted: token('--color-text-secondary'),
    accent: token('--color-accent'),
    onAccent: token('--color-on-accent') || '#ffffff',
    font: getComputedStyle(document.body).fontFamily,
    line: { ink: text, ...LINES[root.dataset.mode === 'light' ? 'light' : 'dark'] },
    paper: PAPER,
    paperText: '#1d1f2b',
  };
}

/** Calls back when the theme changes; returns the stop. */
export function onThemeChange(changed: () => void): () => void {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-mode', 'style'] });
  return () => observer.disconnect();
}
