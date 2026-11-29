// War Time's "island" (vendored game, docs/v2/VENDOR-PATCHES.md): the queue of notifications,
// the end-of-turn summary and decisions, as the plain model in lifexp-island.js (no DOM).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';

/* eslint-disable @typescript-eslint/no-explicit-any -- the game is untyped plain JS */
type Root = Record<string, any>;
let createModel: (clock?: () => number) => Root;
let digest: (lines: Root[] | string[], opts?: Root) => Root;
let classify: (text: string, player?: string) => Root;

beforeAll(() => {
  const scope: Root = { WT: {} };
  const code = readFileSync(join(__dirname, '..', 'public', 'games', 'wartime', 'lifexp-island.js'), 'utf8');
  new Function('window', code)(scope);
  createModel = scope.WT.lifexpIsland.createModel;
  digest = scope.WT.lifexpIsland.digest;
  classify = scope.WT.lifexpIsland.classify;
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

describe('the news of a turn (fewer notifications)', () => {
  const routine = Array.from({ length: 10 }, (_, i) => `Ukończono: Fabryka (poz. 1) w Moskiewski ${i}.`);

  test('important: war, peace, rebellions, missions, a lost province; routine: buildings, battles, a province taken', () => {
    expect(classify('Japonia wypowiada wojnę: Rosja!').important).toBe(true);
    expect(classify('Misja wykonana: Posiadaj 6 prowincji. Nagroda: 5 mld $.').important).toBe(true);
    expect(classify('Bunt! Litwa ogłasza niepodległość (Wileński) i walczy z: Polska.').important).toBe(true);
    expect(classify('Ukraina zajmuje: Kurski.', 'Rosja').important).toBe(true);
    expect(classify('Rosja zajmuje: Charkowski.', 'Rosja')).toEqual({ key: 'occupy', important: false });
    expect(classify('Ukończono: Fabryka (poz. 1) w Moskiewski.')).toEqual({ key: 'build', important: false });
    expect(classify('Bitwa: Kurski — Ukraina (20k) atakuje Rosja (40k). Zwycięstwo: Rosja.').key).toBe('battle');
  });

  test('"Ważne" (default): ten finished buildings make no banner, they are grouped; at most two banners', () => {
    const d = digest(routine, { playerName: 'Rosja' });
    expect(d.level).toBe('important');
    expect(d.banners).toEqual([]);
    expect(d.groups).toEqual([{ key: 'build', items: expect.any(Array) }]);
    expect(d.groups[0].items).toHaveLength(10);
    expect(d.routine).toBe(10);
    const wars = ['Japonia wypowiada wojnę: Rosja!', 'Litwa wypowiada wojnę: Rosja!', 'Łotwa wypowiada wojnę: Rosja!'];
    const w = digest([...routine, ...wars], { playerName: 'Rosja', turn: 3 });
    expect(w.banners).toHaveLength(2);
    expect(w.banners[1]).toMatchObject({ more: 2 });
    expect(w.important).toHaveLength(3);
  });

  test('"Wszystkie": one banner per group, still at most two; "Tylko decyzje": none', () => {
    const lines = [...routine, 'Bitwa: Kurski — Ukraina (20k) atakuje Rosja (40k).', 'Chiny przekazuje 2 mld $ wsparcia dla: Rosja.'];
    const all = digest(lines, { level: 'all', playerName: 'Rosja' });
    expect(all.banners).toHaveLength(2);
    expect(all.banners[0]).toMatchObject({ group: 'build', count: 10 });
    expect(all.banners[1].more).toBe(2);
    expect(digest(lines, { level: 'decisions' }).banners).toEqual([]);
  });

  test('the same important message again within ten turns (bankruptcy every turn) is not a banner again', () => {
    const shown = {};
    const line = 'Bankructwo! Skarb pusty — demobilizacja 10% wojska.';
    expect(digest([line], { turn: 1, shown }).banners).toHaveLength(1);
    expect(digest(['Bankructwo! Skarb pusty — demobilizacja 12% wojska.'], { turn: 2, shown }).banners).toHaveLength(0);
    expect(digest([line], { turn: 12, shown }).banners).toHaveLength(1);
  });
});
