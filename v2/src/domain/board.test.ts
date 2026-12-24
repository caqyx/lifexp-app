import { describe, expect, test } from 'vitest';
import {
  arrowLine, boardItemFrom, boardItemJson, boundsOf, decodePoints, deleteItems, duplicateItems, encodePoints, itemAt, itemsIn, moveItems, resizeItem, simplify, strokeOf, toFront,
  type Arrow, type BoardItem, type ImageItem, type Sticky,
} from './board';

const sticky = (x: number, y: number, z = 1, text = ''): Sticky => ({ type: 'sticky', x, y, w: 100, h: 100, z, color: 'yellow', text });
const arrow = (from: Arrow['from'], to: Arrow['to']): Arrow => ({ type: 'arrow', from, to, z: 5, color: 'ink' });
const board = (items: Record<string, BoardItem>) => new Map(Object.entries(items));
const ids = () => {
  let n = 0;
  return () => `new${++n}`;
};

describe('strokes', () => {
  test('points survive storage to half a pixel, without drifting', () => {
    const points = Array.from({ length: 200 }, (_, i) => ({ x: i * 0.7, y: Math.sin(i) * 30 }));
    decodePoints(encodePoints(points)).forEach((p, i) => {
      expect(Math.abs(p.x - points[i]!.x)).toBeLessThanOrEqual(0.25 + 1e-9);
      expect(Math.abs(p.y - points[i]!.y)).toBeLessThanOrEqual(0.25 + 1e-9);
    });
  });
  test('a straight line needs two points; a corner stays', () => {
    const line = Array.from({ length: 50 }, (_, i) => ({ x: i, y: 0 }));
    expect(simplify(line, 0.5)).toHaveLength(2);
    expect(simplify([...line, { x: 49, y: 40 }], 0.5)).toEqual([{ x: 0, y: 0 }, { x: 49, y: 0 }, { x: 49, y: 40 }]);
  });
  test('a dot can be drawn, hit and measured', () => {
    const dot = strokeOf([{ x: 10, y: 10 }], 0.5, { color: 'ink', width: 4, highlighter: false, z: 1 })!;
    expect(boundsOf(board({}), dot)).toEqual({ x: 8, y: 8, w: 4, h: 4 });
    expect(itemAt(board({ dot }), { x: 11, y: 10 }, 1)).toBe('dot');
    expect(itemAt(board({ dot }), { x: 30, y: 10 }, 1)).toBeNull();
  });
});

describe('arrows hold on to what they connect', () => {
  const items = board({ a: sticky(0, 0), b: sticky(300, 0), ab: arrow({ x: 0, y: 0, on: 'a' }, { x: 0, y: 0, on: 'b' }) });
  test('from edge to edge, also after a move', () => {
    expect(arrowLine(items, items.get('ab') as Arrow)).toEqual([{ x: 100, y: 50 }, { x: 300, y: 50 }]);
    const moved = new Map([...items, ...moveItems(items, ['b'], 0, 300)]);
    const [, end] = arrowLine(moved, moved.get('ab') as Arrow);
    expect(end.y).toBeCloseTo(300);
  });
  test('end at the line of an ellipse and a diamond, not at their box', () => {
    const far = { x: 1050, y: 1050 };
    for (const [shape, edge] of [['ellipse', 50 + 50 * Math.SQRT1_2], ['diamond', 75], ['rect', 100]] as const) {
      const one = board({ s: { type: 'shape', shape, x: 0, y: 0, w: 100, h: 100, text: '', color: 'ink', z: 1 }, a: arrow({ x: 0, y: 0, on: 's' }, far) });
      expect(arrowLine(one, one.get('a') as Arrow)[0].x).toBeCloseTo(edge);
    }
  });
  test('go with what they held, and copies hold copies', () => {
    expect([...deleteItems(items, ['a']).keys()].sort()).toEqual(['a', 'ab']);
    const copies = duplicateItems(items, ['a', 'b', 'ab'], ids());
    const copy = [...copies.values()].find((i): i is Arrow => i.type === 'arrow')!;
    expect(copies.has(copy.from.on!)).toBe(true);
    expect(copies.has(copy.to.on!)).toBe(true);
  });
});

test('the front one is hit; to front changes that; the marquee takes what it touches', () => {
  const items = board({ back: sticky(0, 0, 1), front: sticky(50, 50, 2) });
  expect(itemAt(items, { x: 75, y: 75 }, 0)).toBe('front');
  expect(itemAt(new Map([...items, ...toFront(items, ['back'])]), { x: 75, y: 75 }, 0)).toBe('back');
  expect(itemsIn(items, { x: 120, y: 120, w: 10, h: 10 })).toEqual(['front']);
});

test('resizing: a floor for boxes, proportions for images', () => {
  expect(resizeItem(sticky(0, 0), { x: 5, y: 250 })).toMatchObject({ w: 40, h: 250 });
  const image: ImageItem = { type: 'image', x: 0, y: 0, w: 200, h: 100, z: 1, color: 'ink', image: 'i' };
  expect(resizeItem(image, { x: 400, y: 0 })).toMatchObject({ w: 400, h: 200 });
});

describe('storage', () => {
  test('every kind comes back as it was', () => {
    for (const item of [sticky(1, 2, 3, 'x'), arrow({ x: 1, y: 2, on: 'a' }, { x: 3, y: 4 }), { ...sticky(0, 0), type: 'shape', shape: 'diamond' } as BoardItem, { ...sticky(0, 0), type: 'text', size: 28, task: 't' } as BoardItem]) {
      expect(boardItemFrom(boardItemJson(item))).toEqual(item);
    }
  });
  test.each(['', 'null', '[]', '{"type":"sticky","x":0}', '{"type":"new-kind","x":0,"y":0,"w":1,"h":1}', '{"type":"stroke","x":0,"y":0,"points":"zzz"}'])('%s is left out', (json) => {
    expect(boardItemFrom(json)).toBeNull();
  });
});
