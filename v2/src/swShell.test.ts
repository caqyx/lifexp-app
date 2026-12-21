import { expect, test } from 'vitest';
import { shellPath } from './swShell';

const SCOPE = 'https://x.github.io/lifexp-app/';

test("a navigation's precached page, relative to the scope", () => {
  expect(shellPath('https://x.github.io/lifexp-app/', SCOPE)).toBe('index.html');
  expect(shellPath('https://x.github.io/lifexp-app/?a=1#/money', SCOPE)).toBe('index.html');
  expect(shellPath('https://x.github.io/lifexp-app/app.html', SCOPE)).toBe('app.html');
  expect(shellPath('https://x.github.io/lifexp-app/v2/', SCOPE)).toBe('v2/index.html');
  expect(shellPath('https://x.github.io/lifexp-app/v2/index.html#/today', SCOPE)).toBe('v2/index.html');
  expect(shellPath('https://x.github.io/other/', SCOPE)).toBeNull();
  expect(shellPath('https://evil.example/lifexp-app/', SCOPE)).toBeNull();
});
