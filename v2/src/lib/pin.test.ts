import { expect, test } from 'vitest';
import { isPin, pinMatches, storePin, waitAfter } from './pin';

test('four digits, nothing else', () => {
  for (const good of ['0000', '1234']) expect(isPin(good)).toBe(true);
  for (const bad of ['', '123', '12345', '12a4', ' 1234', '１２３４']) expect(isPin(bad)).toBe(false);
});

test('the right PIN matches, another does not; the same PIN is stored differently each time', async () => {
  const stored = await storePin('4071');
  expect(JSON.stringify(stored)).not.toContain('4071');
  expect(await pinMatches('4071', stored)).toBe(true);
  expect(await pinMatches('4072', stored)).toBe(false);
  expect((await storePin('4071')).hash).not.toBe(stored.hash);
});

test('five tries, then a growing wait with a ceiling', () => {
  expect([0, 4, 5, 6, 7].map(waitAfter)).toEqual([0, 0, 30_000, 60_000, 120_000]);
  expect(waitAfter(40)).toBe(15 * 60_000);
});
