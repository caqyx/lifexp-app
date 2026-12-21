import { expect, test } from 'vitest';
import { buildVerdict } from './update';

const html = (entry: string) => `<!doctype html><head><script type="module" crossorigin src="${entry}"></script></head>`;

test('the same entry script is the same build; another one is newer', () => {
  expect(buildVerdict('./assets/index-AAA.js', html('./assets/index-AAA.js'))).toBe('same');
  expect(buildVerdict('./assets/index-AAA.js', html('./assets/index-BBB.js'))).toBe('newer');
});

test('the copy of the shell under v2/ names the same script from its own folder', () => {
  expect(buildVerdict('../assets/index-AAA.js', html('./assets/index-AAA.js'))).toBe('same');
  expect(buildVerdict('../assets/index-AAA.js', html('./assets/index-BBB.js'))).toBe('newer');
});

test('without an answer or an entry script nothing is known', () => {
  expect(buildVerdict('./assets/index-AAA.js', null)).toBe('unknown');
  expect(buildVerdict('./assets/index-AAA.js', '<!doctype html><p>Not found</p>')).toBe('unknown');
  expect(buildVerdict(null, html('./assets/index-AAA.js'))).toBe('unknown');
});
