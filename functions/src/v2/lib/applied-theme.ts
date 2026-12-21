// GENERATED from v2/src/lib/applied-theme.ts by `npm run gen:shared-domain --prefix v2`. Do not edit here:
// change v2/src/lib/applied-theme.ts and regenerate (a v2 test fails while this copy is stale).
// The theme of one's own in use on this device, as it is stored: what the start needs.
// Working one out of two colours is lib/custom-theme, loaded with the editor.
import type { ThemeMode } from './theme';

/** The theme in use on this device: its id and what index.html needs before the app loads. */
export const CUSTOM_THEME_STORAGE_KEY = 'lifexp-v2-custom-theme';
export interface AppliedTheme {
  id: string;
  mode: ThemeMode;
  vars: Record<string, string>;
}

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

/**
 * Another account takes this device over: the theme one made stays with them, and theirs
 * comes back when they do (a theme of one's own is a reward of their achievements).
 */
export function handThemeOver(from: string, to: string): void {
  const kept = (uid: string) => `${CUSTOM_THEME_STORAGE_KEY}:${uid}`;
  try {
    const mine = localStorage.getItem(CUSTOM_THEME_STORAGE_KEY);
    if (mine) localStorage.setItem(kept(from), mine);
    else localStorage.removeItem(kept(from));
    const theirs = localStorage.getItem(kept(to));
    if (theirs) localStorage.setItem(CUSTOM_THEME_STORAGE_KEY, theirs);
    else localStorage.removeItem(CUSTOM_THEME_STORAGE_KEY);
  } catch {
    // Storage blocked: nothing was kept to hand over.
  }
}
