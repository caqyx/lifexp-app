import { describe, expect, test } from 'vitest';
import { applyPatch, intersects, type Patch } from './canvas';
import {
  addChild, addSibling, childrenOf, deleteIdea, healed, ideaFrom, ideaJson, layoutMap, neighbour, newRoot, placeIdea, reparent, ROOT_ID, swapSibling, tidyUp,
  type Idea, type MindMap,
} from './mindmap';

const size = () => ({ w: 120, h: 36 });
const run = (map: MindMap, ...steps: ((m: MindMap) => Patch<Idea>)[]): MindMap => steps.reduce((m, s) => applyPatch(m, s(m)), map);
const start = (): MindMap => new Map([[ROOT_ID, newRoot('Pomysł')]]);
/** Four branches, the first with three children. */
const sample = () =>
  run(
    start(),
    ...['a', 'b', 'c', 'd'].map((id) => (m: MindMap) => addChild(m, ROOT_ID, id)),
    ...['a1', 'a2', 'a3'].map((id) => (m: MindMap) => addChild(m, 'a', id)),
  );

describe('layout', () => {
  test('branches take both sides, and nothing overlaps, in a big map too', () => {
    let map = sample();
    for (let i = 0; i < 120; i++) map = run(map, (m) => addChild(m, [...m.keys()][(i * 7) % m.size]!, `n${i}`));
    const placed = layoutMap(map, size);
    expect(placed.size).toBe(map.size);
    const boxes = [...placed.values()];
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(intersects(a, b)).toBe(false);
    expect(new Set(boxes.map((b) => b.side))).toEqual(new Set(['root', 'left', 'right']));
  });
  test('a branch has one colour, unless a child has its own', () => {
    const map = run(sample(), (m) => new Map([['a2', { ...m.get('a2')!, color: 'red' as const }]]));
    const placed = layoutMap(map, size);
    expect(placed.get('a1')!.color).toBe(placed.get('a')!.color);
    expect(placed.get('a2')!.color).toBe('red');
    expect(placed.get('b')!.color).not.toBe(placed.get('a')!.color);
  });
  test('moved by hand: it stays there with its branch, moves with its parent, and tidying puts it back', () => {
    const map = sample();
    const before = layoutMap(map, size);
    const free = run(map, (m) => placeIdea(m, 'a', { x: -500, y: 200 }));
    const placed = layoutMap(free, size);
    expect(placed.get('a')).toMatchObject({ x: -560, y: 182, side: 'left' });
    expect(placed.get('a1')!.x).toBeLessThan(-560);
    const tidy = run(free, tidyUp);
    expect([...tidy.values()].some((i) => i.at)).toBe(false);
    expect(layoutMap(tidy, size).size).toBe(before.size);
  });
});

describe('changes', () => {
  test('a sibling comes right after, on the same side; the root gets a child instead', () => {
    const map = run(sample(), (m) => addSibling(m, 'a1', 'new'));
    expect(childrenOf(map, 'a').map(([id]) => id)).toEqual(['a1', 'new', 'a2', 'a3']);
    expect(run(sample(), (m) => addSibling(m, 'a', 'x')).get('x')!.side).toBe(sample().get('a')!.side);
    expect(run(start(), (m) => addSibling(m, ROOT_ID, 'x')).get('x')!.parent).toBe(ROOT_ID);
  });
  test('deleting takes the branch, never the root', () => {
    expect([...run(sample(), (m) => deleteIdea(m, 'a')).keys()].sort()).toEqual(['b', 'c', 'd', 'root']);
    expect(deleteIdea(sample(), ROOT_ID).size).toBe(0);
  });
  test('under another idea, but not under its own branch', () => {
    const map = run(sample(), (m) => reparent(m, 'b', 'a1'));
    expect(map.get('b')).toMatchObject({ parent: 'a1' });
    expect(map.get('b')).not.toHaveProperty('side');
    expect(reparent(map, 'a', 'b').size).toBe(0);
    expect(reparent(map, 'a', 'a').size).toBe(0);
    expect(reparent(map, ROOT_ID, 'a').size).toBe(0);
  });
  test('changing places with a neighbour', () => {
    expect(childrenOf(run(sample(), (m) => swapSibling(m, 'a2', -1)), 'a').map(([id]) => id)).toEqual(['a2', 'a1', 'a3']);
    expect(swapSibling(sample(), 'a1', -1).size).toBe(0);
  });
  test('arrow keys go to the nearest idea that way', () => {
    const placed = layoutMap(sample(), size);
    expect(neighbour(placed, 'a1', 'down')).toBe('a2');
    expect(neighbour(placed, 'a2', 'left')).toBe('a');
    expect(neighbour(placed, 'a', 'left')).toBe(ROOT_ID);
  });
});

test('two devices at once: an idea without its parent, or in a circle, hangs on the root', () => {
  const map: MindMap = new Map([
    [ROOT_ID, newRoot('x')],
    ['lost', { parent: 'gone', text: 'a', order: 0 }],
    ['p', { parent: 'q', text: 'p', order: 0 }],
    ['q', { parent: 'p', text: 'q', order: 0 }],
  ]);
  expect(healed(map).get('lost')!.parent).toBe(ROOT_ID);
  expect(layoutMap(map, size).size).toBe(4);
  expect(layoutMap(new Map(), size).size).toBe(1);
});

test('storage: an idea comes back as it was; nonsense is left out', () => {
  const idea: Idea = { parent: 'a', text: 'Zażółć', order: 1.5, side: 'left', color: 'teal', at: { x: 1, y: -2 }, task: 't' };
  expect(ideaFrom(ideaJson(idea))).toEqual(idea);
  for (const json of ['', 'null', '{}', '{"parent":3}']) expect(ideaFrom(json)).toBeNull();
});
