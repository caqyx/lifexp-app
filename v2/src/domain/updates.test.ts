import { describe, expect, it } from 'vitest';
import { cleanUpdate, groupUpdates, legacyItem, UPDATE_TEXT_MAX, updateIcon, updateProblems } from './updates';

describe('a new update', () => {
  it('needs both languages', () => {
    expect(updateProblems({ icon: 'new', pl: 'Tak', en: 'Yes' })).toBeNull();
    expect(updateProblems({ icon: 'new', pl: 'Tak', en: '  ' })).toEqual({ pl: false, en: true });
    expect(updateProblems({ icon: 'new', pl: '', en: '' })).toEqual({ pl: true, en: true });
  });

  it('is stored trimmed and within the limit', () => {
    const clean = cleanUpdate({ icon: 'fix', pl: ' a ', en: 'x'.repeat(UPDATE_TEXT_MAX + 5) });
    expect(clean.pl).toBe('a');
    expect(clean.en).toHaveLength(UPDATE_TEXT_MAX);
  });

  it('has a known icon even when the document does not', () => {
    expect(updateIcon('games')).toBe('games');
    expect(updateIcon('🎮')).toBe('new');
    expect(updateIcon(undefined)).toBe('new');
  });
});

it('groups by day, the newest day and entry first', () => {
  const entry = (id: string, day: string) => ({ id, day, icon: 'new' as const, pl: id, en: id });
  const groups = groupUpdates([entry('c', '2026-12-21'), entry('b', '2026-12-21'), entry('a', '2026-12-20')]);
  expect(groups.map((g) => [g.version, g.items.map((i) => i.id)])).toEqual([
    ['2026.12.21', ['c', 'b']],
    ['2026.12.20', ['a']],
  ]);
});

it("turns a leading emoji of v1's changelog into an icon and keeps the words", () => {
  expect(legacyItem({ pl: '🖥️ Pełny ekran', en: '🖥️ Fullscreen' })).toEqual({
    id: null,
    icon: 'computer',
    pl: 'Pełny ekran',
    en: 'Fullscreen',
  });
});
