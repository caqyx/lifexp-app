import { expect, test } from 'vitest';
import { rootFrom } from './app-root';

test('the page folder is the root unless the page names another', () => {
  expect(rootFrom('https://x.github.io/lifexp-app/', null)).toBe('https://x.github.io/lifexp-app/');
  expect(rootFrom('https://x.github.io/lifexp-app/app.html', './')).toBe('https://x.github.io/lifexp-app/');
  expect(rootFrom('https://x.github.io/lifexp-app/v2/', '../')).toBe('https://x.github.io/lifexp-app/');
  expect(rootFrom('https://x.github.io/lifexp-app/v2/index.html?a=1#/money', '../')).toBe('https://x.github.io/lifexp-app/');
});
