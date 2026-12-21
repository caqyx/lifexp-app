// The theme preference as app state: read once from storage (v2 key, else the v1
// choice), changed from settings, persisted per device. Applying it to the page
// is app/theme.ts's job.
import { computed, signal } from '@preact/signals';
import {
  parseStoredPreference,
  resolveTheme,
  serializePreference,
  THEME_STORAGE_KEY,
  V1_THEME_STORAGE_KEY,
  type ThemePreference,
} from '@/lib/theme';
import { appliedTheme, CUSTOM_THEME_STORAGE_KEY, parseApplied, type AppliedTheme, type CustomTheme } from '@/lib/custom-theme';

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked (private mode, policies)
  }
}

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const systemPrefersDark = signal(darkQuery.matches);
darkQuery.addEventListener('change', (e) => {
  systemPrefersDark.value = e.matches;
});

export const themePreference = signal<ThemePreference>(
  parseStoredPreference(readStorage(THEME_STORAGE_KEY), readStorage(V1_THEME_STORAGE_KEY)),
);

/** A theme of the person's own in use on this device (rw-1); it stands on LifeXP's and wins over the preference. */
export const customTheme = signal<AppliedTheme | null>(parseApplied(readStorage(CUSTOM_THEME_STORAGE_KEY)));

/** Uses the theme here, or (null) goes back to the preference. */
export function applyCustomTheme(theme: CustomTheme | null): void {
  customTheme.value = theme ? appliedTheme(theme) : null;
  try {
    if (customTheme.value) localStorage.setItem(CUSTOM_THEME_STORAGE_KEY, JSON.stringify(customTheme.value));
    else localStorage.removeItem(CUSTOM_THEME_STORAGE_KEY);
  } catch {
    // not persisted; the choice still applies for this session
  }
}

/** Family and the concrete light/dark mode currently shown. */
export const resolvedTheme = computed(() =>
  customTheme.value
    ? { family: 'lifexp' as const, mode: customTheme.value.mode }
    : resolveTheme(themePreference.value, systemPrefersDark.value),
);

export function setThemePreference(pref: ThemePreference): void {
  themePreference.value = pref;
  if (customTheme.peek()) applyCustomTheme(null);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, serializePreference(pref));
  } catch {
    // not persisted; the choice still applies for this session
  }
}
