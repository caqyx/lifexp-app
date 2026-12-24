import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { dictionary, partsIn } from './dictionary-parts';

const SRC = join(__dirname, '../src');
const sources = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.|\.d\.ts$|^i18n/.test(f))
  .map((f) => ({ file: f, code: readFileSync(join(SRC, f), 'utf8') }));

describe('parts of the Polish dictionary', () => {
  test('a named key brings its part, in any quotes and inside templates', () => {
    const code = "t('money.saved'); t(`goals.${x}`); const k = \"nav.today\"; t(on ? 'ui.close' : 'x'); 'other.thing'; money.balance";
    expect(partsIn(code, ['nav', 'ui', 'money', 'goals', 'today'])).toEqual(['nav', 'ui', 'money', 'goals']);
  });

  test('every key names its part in the source: none is put together from its first piece', () => {
    const hidden = sources.filter(({ code }) => /\bt\(\s*`\$\{/.test(code)).map((s) => s.file);
    expect(hidden).toEqual([]);
  });

  test('every part is used by somebody', () => {
    const parts = Object.keys(dictionary());
    const used = new Set(sources.flatMap(({ code }) => partsIn(code, parts)));
    expect(parts.filter((p) => !used.has(p))).toEqual([]);
  });
});
