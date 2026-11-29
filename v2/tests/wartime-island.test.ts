// War Time's "island" (vendored game, docs/v2/VENDOR-PATCHES.md): the queue of notifications,
// the end-of-turn summary and decisions, as the plain model in lifexp-island.js (no DOM).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';

/* eslint-disable @typescript-eslint/no-explicit-any -- the game is untyped plain JS */
type Root = Record<string, any>;
let createModel: (clock?: () => number) => Root;

beforeAll(() => {
  const scope: Root = { WT: {} };
  const code = readFileSync(join(__dirname, '..', 'public', 'games', 'wartime', 'lifexp-island.js'), 'utf8');
  new Function('window', code)(scope);
  createModel = scope.WT.lifexpIsland.createModel;
});

function clock() {
  let t = 1000;
  const now = () => t;
  now.add = (ms: number) => {
    t += ms;
  };
  return now;
}

const decision = (key: string) => ({ key, title: key, titleHtml: key, bodyHtml: '', options: [{ label: 'A' }, { label: 'B' }] });

describe('notifications', () => {
  test('one at a time, in order, each for its time; the same text twice in a row shows once', () => {
    const m = createModel(clock());
    expect(m.view().mode).toBe('hidden');
    m.note('Zdobyto Lwów', 'ok', 3000);
    m.note('Zdobyto Lwów', 'ok', 3000);
    m.note('Bitwa pod Kijowem', 'battle');
    let v = m.view();
    expect(v).toMatchObject({ mode: 'note', item: { text: 'Zdobyto Lwów', tone: 'ok' }, more: 1, timeout: 3000 });
    m.expire();
    v = m.view();
    expect(v).toMatchObject({ mode: 'note', item: { text: 'Bitwa pod Kijowem' }, more: 0 });
    m.expire();
    expect(m.view().mode).toBe('hidden');
  });

  test('a tap opens every waiting note as a list (no timeout), another tap closes it', () => {
    const m = createModel(clock());
    m.note('a');
    m.note('b');
    m.note('c');
    m.tap();
    const v = m.view();
    expect(v.mode).toBe('notes');
    expect(v.timeout).toBeNull();
    expect(v.list.map((n: Root) => n.text)).toEqual(['a', 'b', 'c']);
    m.expire(); // an open list does not time out
    expect(m.view().mode).toBe('notes');
    m.tap();
    expect(m.view().mode).toBe('note'); // the next one
  });

  test('times are kept between 2.2 and 6 s', () => {
    const m = createModel(clock());
    m.note('short', '', 100);
    expect(m.view().timeout).toBe(2200);
    m.expire();
    m.note('long', '', 60000);
    expect(m.view().timeout).toBe(6000);
  });
});

describe('end-of-turn summary', () => {
  test('takes the turn’s notes (also one that has just appeared) into its card; a tap opens it fully, another closes it', () => {
    const now = clock();
    const m = createModel(now);
    m.note('Zdobyto Lwów');
    m.note('Bitwa wygrana');
    m.summary({ turn: 5 });
    let v = m.view();
    expect(v.mode).toBe('summary');
    expect(v.item.notes.map((n: Root) => n.text)).toEqual(['Zdobyto Lwów', 'Bitwa wygrana']);
    expect(v.timeout).toBeGreaterThan(0);
    m.tap();
    v = m.view();
    expect(v.mode).toBe('summary-full');
    expect(v.timeout).toBeNull();
    m.tap();
    expect(m.view().mode).toBe('hidden');
  });

  test('a note already on screen for a while stays a note; the summary waits for it', () => {
    const now = clock();
    const m = createModel(now);
    m.note('earlier');
    now.add(2000);
    m.summary({ turn: 6 });
    expect(m.view()).toMatchObject({ mode: 'note', item: { text: 'earlier' }, more: 1 });
    m.expire();
    expect(m.view().mode).toBe('summary');
  });

  test('closed by the game (✕): gone', () => {
    const m = createModel(clock());
    m.summary({ turn: 1 });
    m.dropSummary();
    expect(m.view().mode).toBe('hidden');
  });
});

describe('decisions', () => {
  test('come first and stay (no timeout); several together; notes wait behind them', () => {
    const m = createModel(clock());
    m.note('news');
    m.setDecisions([decision('e:1'), decision('p:2')]);
    const v = m.view();
    expect(v.mode).toBe('decisions');
    expect(v.decisions.map((d: Root) => d.key)).toEqual(['e:1', 'p:2']);
    expect(v.timeout).toBeNull();
    expect(v.waiting).toBe(1);
    m.expire();
    expect(m.view().mode).toBe('decisions');
  });

  test('a tap folds them to a pill and back; a new decision unfolds the island', () => {
    const m = createModel(clock());
    m.setDecisions([decision('e:1')]);
    m.tap();
    expect(m.view().mode).toBe('decisions-pill');
    m.setDecisions([decision('e:1')]); // the same one again: stays folded
    expect(m.view().mode).toBe('decisions-pill');
    m.setDecisions([decision('e:1'), decision('p:3')]);
    expect(m.view().mode).toBe('decisions');
  });

  test('answered one by one; when none is left the waiting notes come', () => {
    const m = createModel(clock());
    m.note('news');
    m.setDecisions([decision('e:1'), decision('p:2')]);
    m.setDecisions([decision('p:2')]);
    expect(m.view().decisions).toHaveLength(1);
    m.setDecisions([]);
    expect(m.view()).toMatchObject({ mode: 'note', item: { text: 'news' } });
  });
});
