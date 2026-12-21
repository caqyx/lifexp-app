// Applies the theme (stores/theme.ts) to <html> and the browser UI color. The same
// rules run once before first paint in index.html.
import { effect } from '@preact/signals';
import { FAMILY_GLASS } from '@/lib/theme';
import { customTheme, resolvedTheme } from '@/stores/theme';
import { setThemeGlass } from '@/ui/glass/registry';

/** Keeps data-theme/data-mode/data-glass and <meta name="theme-color"> up to date. Returns a stop function. */
export function startThemeSync(root: HTMLElement = document.documentElement): () => void {
  let set: string[] = [];
  return effect(() => {
    const { family, mode } = resolvedTheme.value;
    root.dataset.theme = family;
    root.dataset.mode = mode;
    // A theme of one's own: its variables on <html>, over the family's (index.html did the same before the first paint).
    const vars = customTheme.value?.vars ?? {};
    for (const name of set.length ? set : [...root.style]) if (name.startsWith('--') && !(name in vars)) root.style.removeProperty(name);
    for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
    set = Object.keys(vars);
    setThemeGlass(FAMILY_GLASS[family], root);
    const background = getComputedStyle(root).getPropertyValue('--color-bg').trim();
    if (background) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
  });
}
