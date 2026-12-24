// The Polish texts loaded so far. Each part of pl.json (its top-level keys) comes with
// the code that uses it (tools/dictionary-parts.ts), so the start carries only what the
// shell says and a screen brings its own texts along, at the same moment as itself.
import i18next from 'i18next';

export const polish: Record<string, unknown> = {};

export function addPolish(part: string, texts: unknown): void {
  polish[part] = texts;
  // Before init the parts wait in `polish`, which init takes whole.
  if (i18next.isInitialized) i18next.addResourceBundle('pl', 'translation', { [part]: texts }, true, true);
}
