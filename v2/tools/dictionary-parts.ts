// Splits the Polish dictionary by use (rel-2, docs/v2/PERF.md). pl.json stays one file
// for people, types and tests; in the build each of its top-level parts is a module, and
// every source file that names a key of a part ('money.saved', `goals.${x}`) imports it.
// Nothing is listed by hand, so a text cannot be forgotten: whoever has the key has the text.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const PREFIX = 'virtual:polish/';
const DICTIONARY = fileURLToPath(new URL('../src/i18n/pl.json', import.meta.url));

export function dictionary(): Record<string, unknown> {
  return JSON.parse(readFileSync(DICTIONARY, 'utf8')) as Record<string, unknown>;
}

/** The parts whose keys the code names, in the dictionary's order. */
export function partsIn(code: string, parts: readonly string[]): string[] {
  const named = new Set(Array.from(code.matchAll(/['"`]([a-z]\w*)\.[\w$]/gi), (m) => m[1]));
  return parts.filter((part) => named.has(part));
}

const isSource = (id: string): boolean => /\/v2\/src\/.+\.tsx?$/.test(id) && !/\/src\/i18n\/|\.test\.|\.d\.ts$/.test(id);

export function dictionaryParts(): Plugin {
  return {
    name: 'lifexp-dictionary-parts',
    enforce: 'pre',
    resolveId: (id) => (id.startsWith(PREFIX) ? `\0${id}` : null),
    load(id) {
      if (!id.startsWith(`\0${PREFIX}`)) return null;
      this.addWatchFile(DICTIONARY);
      const part = id.slice(PREFIX.length + 1);
      return `import { addPolish } from '@/i18n/polish';\naddPolish(${JSON.stringify(part)}, ${JSON.stringify(dictionary()[part])});`;
    },
    transform(code, id) {
      const file = id.split('?')[0]!.replaceAll('\\', '/');
      if (!isSource(file)) return null;
      const found = partsIn(code, Object.keys(dictionary()));
      if (found.length === 0) return null;
      // At the end: line numbers of the source map stay as they are, and imports run first anyway.
      return { code: `${code}\n${found.map((part) => `import '${PREFIX}${part}';`).join('\n')}\n`, map: null };
    },
  };
}
