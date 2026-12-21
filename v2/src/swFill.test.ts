import { expect, test } from 'vitest';
import { fill, isSlow, isWeak, type Connection } from './swFill';

const FILES = Array.from({ length: 30 }, (_, i) => `assets/${i}.js`);

function setup({ msPerFile, connection, failAt }: { msPerFile: number; connection?: Connection; failAt?: number }) {
  let clock = 0;
  const got: string[] = [];
  const run = fill({
    missing: async () => [...FILES],
    download: async (url) => {
      if (got.length === failAt) throw new Error('network');
      clock += msPerFile;
      got.push(url);
      return 50 * 1024;
    },
    connection: () => connection,
    now: () => clock,
  });
  return { run, got };
}

test('a good line gets every file', async () => {
  const { run, got } = setup({ msPerFile: 20 });
  expect(await run).toBe(true);
  expect(got.sort()).toEqual([...FILES].sort());
});

test('a slow line stops after a few files', async () => {
  const { run, got } = setup({ msPerFile: 800 });
  expect(await run).toBe(false);
  expect(got.length).toBeLessThan(10);
});

test('data saver or a 3G line: nothing is fetched ahead', async () => {
  for (const connection of [{ saveData: true }, { effectiveType: '3g' }]) {
    const { run, got } = setup({ msPerFile: 1, connection });
    expect(await run).toBe(false);
    expect(got).toEqual([]);
  }
});

test('a failed file ends the round without an error', async () => {
  const { run, got } = setup({ msPerFile: 1, failAt: 3 });
  expect(await run).toBe(false);
  expect(got.length).toBeLessThan(FILES.length);
});

test('an unknown connection is judged by its speed alone', () => {
  expect(isWeak(undefined)).toBe(false);
  expect(isWeak({ effectiveType: '4g' })).toBe(false);
  expect(isSlow(10 * 1024, 200)).toBe(false);
  expect(isSlow(10 * 1024, 2000)).toBe(true);
  expect(isSlow(1024 * 1024, 1000)).toBe(false);
});
