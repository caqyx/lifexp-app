import { describe, expect, test } from 'vitest';
import { applyPatch, canvasBytes, fitTo, NO_HISTORY, remember, inversePatch, step, toScreen, toWorld, zoomAt, union, type History, type Patch } from './canvas';

describe('undo and redo', () => {
  test('back and forward end where they started, deletions and additions included', () => {
    let items = new Map([['a', 1], ['b', 2]]);
    let history: History<number> = NO_HISTORY;
    const states = [items];
    for (const patch of [new Map([['a', 5]]), new Map([['b', null]]), new Map([['c', 9]])] as Patch<number>[]) {
      history = remember(history, inversePatch(items, patch));
      items = applyPatch(items, patch);
      states.push(items);
    }
    const go = (way: 'undo' | 'redo') => {
      const s = step(history, items, way)!;
      items = applyPatch(items, s.patch);
      history = s.history;
      return Object.fromEntries(items);
    };
    for (const state of [states[2], states[1], states[0]]) expect(go('undo')).toEqual(Object.fromEntries(state!));
    expect(step(history, items, 'undo')).toBeNull();
    for (const state of [states[1], states[2], states[3]]) expect(go('redo')).toEqual(Object.fromEntries(state!));
    go('undo');
    // Something new after an undo: there is no way forward any more.
    history = remember(history, new Map());
    expect(step(history, items, 'redo')).toBeNull();
  });
});

describe('the view', () => {
  const view = { x: 100, y: -50, scale: 2 };
  test('what is under the pointer stays under it while zooming, within limits', () => {
    const at = { x: 320, y: 200 };
    const before = toWorld(view, at);
    for (const factor of [1.5, 0.2, 100, 0.0001]) {
      const next = zoomAt(view, at, factor);
      expect(toWorld(next, at).x).toBeCloseTo(before.x);
      expect(toWorld(next, at).y).toBeCloseTo(before.y);
      expect(next.scale).toBeGreaterThanOrEqual(0.1);
      expect(next.scale).toBeLessThanOrEqual(4);
    }
    expect(toScreen(view, before)).toEqual(at);
  });
  test('everything fits, centred, and small things are not blown up', () => {
    const big = fitTo({ x: 0, y: 0, w: 4000, h: 1000 }, { w: 1000, h: 800 });
    expect(big.scale).toBeCloseTo((1000 - 96) / 4000);
    expect(toScreen(big, { x: 2000, y: 500 }).x).toBeCloseTo(500);
    expect(toScreen(big, { x: 2000, y: 500 }).y).toBeCloseTo(400);
    expect(fitTo({ x: 0, y: 0, w: 10, h: 10 }, { w: 1000, h: 800 }).scale).toBe(1);
  });
});

test('the union of nothing is nothing; the size counts UTF-8', () => {
  expect(union([])).toBeNull();
  expect(canvasBytes(new Map([['ab', 'zażółć']]))).toBe(4 + new TextEncoder().encode('zażółć').length);
});
