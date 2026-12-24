import { describe, expect, test } from 'vitest';
import type { MoneyTx } from '@/domain/money';
import { watchHistory, type HistoryState } from './moneyHistory';

const tx = (date: string) => ({ id: date, date }) as MoneyTx;
const ALL = ['2024-02-10', '2026-01-05', '2026-10-01', '2026-12-20'].map(tx);

function setup(first: string | null, atOnce = true) {
  const state: Partial<HistoryState>[] = [];
  let now: Partial<HistoryState> = {};
  const live = new Set<string>();
  const waiting: (() => void)[] = [];
  let failNext = false;
  const answer = (job: () => void) => (atOnce ? job() : waiting.push(job));
  const history = watchHistory(
    {
      txs(from, onChange, onError) {
        const key = `txs ${from}`;
        live.add(key);
        const fails = failNext;
        answer(() => (fails ? onError(new Error('x')) : onChange(ALL.filter((t) => from === null || t.date >= from))));
        return () => live.delete(key);
      },
      older(from, onChange) {
        const key = `older ${from}`;
        live.add(key);
        answer(() => onChange(ALL.filter((t) => t.date < from).at(-1)?.date ?? null));
        return () => live.delete(key);
      },
    },
    first,
    (patch) => {
      now = { ...now, ...patch };
      state.push(patch);
    },
    () => (now = { ...now, txs: undefined, from: 'failed' }),
  );
  return { history, now: () => now, live, flush: () => waiting.splice(0).forEach((job) => job()), fail: () => (failNext = true) };
}
const dates = (s: Partial<HistoryState>) => s.txs?.map((t) => t.date);

describe.each([true, false])('money history (answers at once: %s)', (atOnce) => {
  test('opens with the recent part and knows there is more', () => {
    const h = setup('2026-09-01', atOnce);
    h.flush();
    expect(dates(h.now())).toEqual(['2026-10-01', '2026-12-20']);
    expect(h.now()).toMatchObject({ from: '2026-09-01', older: '2026-01-05', loadingOlder: false });
  });

  test('older ones join the list; the short one stays until they are here, then its listeners go', () => {
    const h = setup('2026-09-01', atOnce);
    h.flush();
    h.history.extend('2025-02-01');
    if (!atOnce) {
      expect(h.now().loadingOlder).toBe(true);
      expect(dates(h.now())).toHaveLength(2);
      expect(h.live.size).toBe(4);
      h.flush();
    }
    expect(dates(h.now())).toHaveLength(3);
    expect(h.now()).toMatchObject({ older: '2024-02-10', loadingOlder: false });
    expect([...h.live].sort()).toEqual(['older 2025-02-01', 'txs 2025-02-01']);
    // Less than there is already: nothing happens.
    h.history.extend('2026-09-01');
    expect(h.live.size).toBe(2);
    h.history.extend(null);
    h.flush();
    expect(dates(h.now())).toHaveLength(4);
    expect(h.now()).toMatchObject({ from: null, older: null });
    h.history.stop();
    expect(h.live.size).toBe(0);
  });

  test('older ones that cannot be read leave what is on screen', () => {
    const h = setup('2026-09-01', atOnce);
    h.flush();
    h.fail();
    h.history.extend(null);
    h.flush();
    expect(dates(h.now())).toHaveLength(2);
    expect(h.now().loadingOlder).toBe(false);
  });
});

test('until it is known what is older still, nothing is offered: a second tap would ask for the same months', () => {
  let answerOlder: ((day: string | null) => void) | undefined;
  let now: Partial<HistoryState> = {};
  const history = watchHistory(
    {
      txs: (_from, onChange) => (onChange([tx('2026-12-20')]), () => undefined),
      older: (_from, onChange) => ((answerOlder = onChange), () => undefined),
    },
    '2026-09-01',
    (patch) => (now = { ...now, ...patch }),
    () => undefined,
  );
  answerOlder!('2026-01-05');
  expect(now.older).toBe('2026-01-05');
  history.extend('2025-02-01');
  expect(now).toMatchObject({ from: '2025-02-01', older: null });
  answerOlder!('2024-02-10');
  expect(now.older).toBe('2024-02-10');
});

test('asked for everything while the first part is on its way: only the last request counts', () => {
  const h = setup('2026-09-01', false);
  h.history.extend(null);
  expect([...h.live]).toEqual(['txs null']);
  h.flush();
  expect(dates(h.now())).toHaveLength(4);
  expect(h.now().from).toBeNull();
});
