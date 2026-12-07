import { expect, test } from 'vitest';
import { needsLocalDays } from './migrations';

test('M4 runs once per account, and not at all when turned off', () => {
  expect(needsLocalDays({ dayKeyMode: 'utc' })).toBe(true);
  expect(needsLocalDays({ dayKeyMode: 'local' })).toBe(false);
  expect(needsLocalDays({ dayKeyMode: 'utc' }, false)).toBe(false);
});
