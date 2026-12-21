// GENERATED from v2/src/lib/custom-theme.ts by `npm run gen:shared-domain --prefix v2`. Do not edit here:
// change v2/src/lib/custom-theme.ts and regenerate (a v2 test fails while this copy is stale).
// A theme of the person's own (rw-1, unlocked by achievements): two colours, a mode and
// the corners in; a full set of colour tokens out. Whatever is picked, the result stays
// readable: every colour that carries or holds text is moved, in lightness only, to the
// nearest one with WCAG AA contrast. Pure; app/theme.ts puts the variables on <html>,
// index.html repeats that before the first paint from the stored copy.
import type { ThemeMode } from './theme';

export const THEME_CORNERS = ['sharp', 'soft', 'round'] as const;
export type ThemeCorners = (typeof THEME_CORNERS)[number];

export interface CustomTheme {
  id: string;
  name: string;
  mode: ThemeMode;
  /** "#rrggbb" */
  accent: string;
  background: string;
  /** The accent's second colour, for filled surfaces; null = one colour. */
  gradient: string | null;
  corners: ThemeCorners;
}

export const THEME_NAME_MAX = 24;
export const NEW_THEME: Omit<CustomTheme, 'id' | 'name'> = { mode: 'dark', accent: '#7c5cff', background: '#10131c', gradient: null, corners: 'soft' };

/** The theme in use on this device: its id and what index.html needs before the app loads. */
export const CUSTOM_THEME_STORAGE_KEY = 'lifexp-v2-custom-theme';
export interface AppliedTheme {
  id: string;
  mode: ThemeMode;
  vars: Record<string, string>;
}

type Rgb = readonly [number, number, number];
interface Hsl {
  h: number;
  s: number;
  l: number;
}

const HEX = /^#[0-9a-f]{6}$/;
export const isHex = (value: unknown): value is string => typeof value === 'string' && HEX.test(value);

const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
const toHex = (rgb: Rgb): string => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;

function toHsl(hex: string): Hsl {
  const [r, g, b] = toRgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

function fromHsl({ h, s, l }: Hsl): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h / 60) % 6] as [number, number, number];
  return toHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}

function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1–21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** `share` of `over` on `under`, as the browser blends a translucent fill. */
function blend(over: string, under: string, share: number): string {
  const [a, b] = [toRgb(over), toRgb(under)];
  return toHex([0, 1, 2].map((i) => a[i]! * share + b[i]! * (1 - share)) as unknown as Rgb);
}

/** The same hue at the nearest lightness that passes; the start itself when it does. */
function nearest(hex: string, passes: (candidate: string) => boolean): string {
  if (passes(hex)) return hex;
  const base = toHsl(hex);
  for (let step = 1; step <= 100; step++) {
    for (const l of [base.l + step / 100, base.l - step / 100]) {
      if (l < 0 || l > 1) continue;
      const candidate = fromHsl({ ...base, l });
      if (passes(candidate)) return candidate;
    }
  }
  return hex;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const rgba = (hex: string, alpha: number) => `rgb(${toRgb(hex).join(' ')} / ${alpha}%)`;

const INK = '#0b0c10';
const WHITE = '#ffffff';
/** Text, and marks that are not text. */
const TEXT = 4.5;
const MARK = 3;

const CORNERS: Record<ThemeCorners, Record<string, string>> = {
  sharp: { '--card-radius': '8px', '--button-radius': '8px', '--field-radius': '6px', '--radius-sm': '4px', '--radius-md': '6px' },
  soft: { '--card-radius': '16px', '--button-radius': '999px', '--field-radius': '12px', '--radius-sm': '8px', '--radius-md': '12px' },
  round: { '--card-radius': '26px', '--button-radius': '999px', '--field-radius': '18px', '--radius-sm': '12px', '--radius-md': '18px' },
};

/** The theme as CSS variables (tokens.css names). */
export function themeVars(theme: Pick<CustomTheme, 'mode' | 'accent' | 'background' | 'gradient' | 'corners'>): Record<string, string> {
  const dark = theme.mode === 'dark';
  const picked = toHsl(theme.background);
  // The background keeps its hue; how dark or light it may be is the mode's.
  const h = picked.h;
  const s = Math.min(picked.s, dark ? 0.55 : 0.7);
  const shade = (l: number, sat = s) => fromHsl({ h, s: sat, l });
  const baseL = dark ? clamp(picked.l, 0.02, 0.12) : clamp(picked.l, 0.93, 0.985);
  const bg = shade(baseL);
  const surface = dark ? shade(baseL + 0.04) : WHITE;
  const raised = dark ? shade(baseL + 0.075) : shade(baseL - 0.035);
  const border = dark ? shade(baseL + 0.13) : shade(baseL - 0.08);
  const under = [bg, surface, raised];
  const readable = (candidate: string, on: readonly string[]) => on.every((c) => contrast(candidate, c) >= TEXT);

  const text = dark ? shade(0.93, Math.min(s, 0.25)) : shade(0.11, Math.min(s, 0.4));
  const secondary = nearest(shade(dark ? 0.62 : 0.42, Math.min(s, 0.18)), (c) => readable(c, under));

  const onOf = (fill: string) => (contrast(WHITE, fill) >= TEXT || contrast(WHITE, fill) >= contrast(INK, fill) ? WHITE : INK);
  const accent = nearest(theme.accent, (c) => contrast(c, surface) >= MARK && contrast(c, bg) >= MARK && contrast(onOf(c), c) >= TEXT);
  const onAccent = onOf(accent);
  const softShare = dark ? 0.18 : 0.1;
  const accentText = nearest(theme.accent, (c) => readable(c, [...under, blend(accent, surface, softShare), blend(accent, bg, softShare)]));
  const second = theme.gradient ? nearest(theme.gradient, (c) => contrast(onAccent, c) >= TEXT) : accent;
  // The points card: always dark with white text on it, some of it at 75 %.
  const deep = (hex: string) => {
    const c = toHsl(hex);
    return nearest(fromHsl({ ...c, s: Math.min(c.s, 0.75), l: Math.min(c.l, 0.3) }), (x) => contrast(blend(WHITE, x, 0.75), x) >= TEXT);
  };

  const status = (hex: string) => nearest(hex, (c) => readable(c, under));
  return {
    '--color-bg': bg,
    '--color-nav-bg': surface,
    '--color-surface': surface,
    '--color-surface-raised': raised,
    '--color-thumb': surface,
    '--color-border': border,
    '--color-separator': border,
    '--color-text': text,
    '--color-text-secondary': secondary,
    '--color-text-tertiary': shade(dark ? 0.42 : 0.62, Math.min(s, 0.18)),
    '--color-accent': accent,
    '--color-accent-text': accentText,
    '--color-on-accent': onAccent,
    '--color-accent-soft': rgba(accent, softShare * 100),
    '--color-focus': accentText,
    '--color-positive': status(dark ? '#4ecca3' : '#15803d'),
    '--color-negative': status(dark ? '#ff6b6b' : '#c8291e'),
    '--color-warning': status(dark ? '#ffd166' : '#b45309'),
    '--color-topbar': rgba(bg, 80),
    '--gradient-accent': `linear-gradient(135deg, ${accent} 0%, ${second} 100%)`,
    '--gradient-hero': `linear-gradient(135deg, ${deep(bg)} 0%, ${deep(theme.gradient ?? theme.accent)} 100%)`,
    ...CORNERS[theme.corners],
  };
}

export const appliedTheme = (theme: CustomTheme): AppliedTheme => ({ id: theme.id, mode: theme.mode, vars: themeVars(theme) });

/** The stored copy, or null when there is none or it is broken. */
export function parseApplied(raw: string | null): AppliedTheme | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<AppliedTheme> | null;
    if (!value || typeof value.id !== 'string' || (value.mode !== 'dark' && value.mode !== 'light') || typeof value.vars !== 'object' || !value.vars) return null;
    const vars = Object.fromEntries(Object.entries(value.vars).filter(([k, v]) => k.startsWith('--') && typeof v === 'string'));
    return { id: value.id, mode: value.mode, vars };
  } catch {
    return null;
  }
}

/** A theme from a document or a shared code; null when a part is missing or wrong. */
export function themeFrom(value: unknown): CustomTheme | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const name = typeof v.name === 'string' ? v.name.trim().slice(0, THEME_NAME_MAX) : '';
  if (typeof v.id !== 'string' || !v.id || !name || (v.mode !== 'dark' && v.mode !== 'light')) return null;
  if (!isHex(v.accent) || !isHex(v.background) || !(v.gradient === null || v.gradient === undefined || isHex(v.gradient))) return null;
  const corners = THEME_CORNERS.find((c) => c === v.corners) ?? 'soft';
  return { id: v.id, name, mode: v.mode, accent: v.accent, background: v.background, gradient: v.gradient ?? null, corners };
}

const CODE = /^LXP1-([dl])([0-9a-f]{6})([0-9a-f]{6})([0-9a-f]{6}|-)([shr])-(.+)$/;
const CORNER_CODE: Record<ThemeCorners, string> = { sharp: 's', soft: 'h', round: 'r' };

/** A theme as text to send to someone: only its looks and its name. */
export function themeCode(theme: CustomTheme): string {
  const hex = (c: string) => c.slice(1);
  return `LXP1-${theme.mode[0]}${hex(theme.accent)}${hex(theme.background)}${theme.gradient ? hex(theme.gradient) : '-'}${CORNER_CODE[theme.corners]}-${encodeURIComponent(theme.name)}`;
}

export function themeFromCode(code: string, id: string): CustomTheme | null {
  const m = CODE.exec(code.trim());
  if (!m) return null;
  let name: string;
  try {
    name = decodeURIComponent(m[6]!);
  } catch {
    return null;
  }
  return themeFrom({
    id,
    name,
    mode: m[1] === 'd' ? 'dark' : 'light',
    accent: `#${m[2]}`,
    background: `#${m[3]}`,
    gradient: m[4] === '-' ? null : `#${m[4]}`,
    corners: THEME_CORNERS.find((c) => CORNER_CODE[c] === m[5]),
  });
}
