import { describe, expect, test } from 'vitest';
import { parseApplied } from './applied-theme';
import { appliedTheme, contrast, THEME_CORNERS, themeCode, themeFrom, themeFromCode, themeVars, type CustomTheme } from './custom-theme';

const theme = (patch: Partial<CustomTheme> = {}): CustomTheme => ({
  id: 'a',
  name: 'Zachód słońca',
  mode: 'dark',
  accent: '#ff7a18',
  background: '#1a1024',
  gradient: null,
  corners: 'soft',
  ...patch,
});

const COLORS = ['#000000', '#ffffff', '#ffff00', '#ff0000', '#00ff00', '#0000ff', '#ff00ff', '#00ffff', '#808080', '#7c5cff', '#123456', '#ffd1dc', '#3b2f00'];

describe('themeVars', () => {
  test('stays readable whatever two colours are picked (WCAG AA)', () => {
    for (const mode of ['dark', 'light'] as const) {
      for (const accent of COLORS) {
        for (const background of COLORS) {
          for (const gradient of [null, '#ffff00', '#000080']) {
            const v = themeVars({ mode, accent, background, gradient, corners: 'soft' });
            const label = `${mode} ${accent} ${background} ${gradient}`;
            const under = [v['--color-bg']!, v['--color-surface']!, v['--color-surface-raised']!];
            for (const token of ['--color-text', '--color-text-secondary', '--color-accent-text', '--color-positive', '--color-negative', '--color-warning']) {
              for (const on of under) expect(contrast(v[token]!, on), `${label} ${token} on ${on}`).toBeGreaterThanOrEqual(4.5);
            }
            expect(contrast(v['--color-accent']!, v['--color-surface']!), `${label} accent`).toBeGreaterThanOrEqual(3);
            const fills = v['--gradient-accent']!.match(/#[0-9a-f]{6}/g)!;
            for (const fill of fills) expect(contrast(v['--color-on-accent']!, fill), `${label} on ${fill}`).toBeGreaterThanOrEqual(4.5);
            for (const fill of v['--gradient-hero']!.match(/#[0-9a-f]{6}/g)!) expect(contrast('#ffffff', fill), `${label} hero`).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
  });

  test('a colour that is already readable is kept as picked', () => {
    expect(themeVars(theme({ accent: '#5f56f2', background: '#0e0f13' }))['--color-accent']).toBe('#5f56f2');
  });

  test('the corners differ', () => {
    expect(new Set(THEME_CORNERS.map((corners) => themeVars(theme({ corners }))['--card-radius'])).size).toBe(3);
  });
});

describe('storing and sharing', () => {
  test('the applied copy survives the storage; anything broken is no theme', () => {
    const applied = appliedTheme(theme());
    expect(parseApplied(JSON.stringify(applied))).toEqual(applied);
    for (const raw of [null, '', '{', 'null', '{"id":"a"}', '{"id":"a","mode":"dim","vars":{}}']) expect(parseApplied(raw)).toBeNull();
    expect(parseApplied('{"id":"a","mode":"dark","vars":{"color":"red","--x":"1"}}')?.vars).toEqual({ '--x': '1' });
  });

  test('a code carries the looks and the name, under a new id', () => {
    for (const t of [theme(), theme({ mode: 'light', gradient: '#00ffaa', corners: 'round' })]) {
      expect(themeFromCode(` ${themeCode(t)} `, 'b')).toEqual({ ...t, id: 'b' });
    }
    for (const bad of ['', 'LXP1-', 'LXP1-dff7a18zzzzzz-h-X', 'LXP1-dff7a181a1024-h-%E0%A4%A', 'hello']) expect(themeFromCode(bad, 'b')).toBeNull();
  });

  test('a document with a missing or wrong part is dropped', () => {
    expect(themeFrom(theme())).toEqual(theme());
    expect(themeFrom({ ...theme(), accent: 'red' })).toBeNull();
    expect(themeFrom({ ...theme(), name: '  ' })).toBeNull();
    expect(themeFrom(null)).toBeNull();
  });
});
