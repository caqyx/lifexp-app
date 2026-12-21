import { expect, test } from 'vitest';
import { isLater, sessionFiles, startFiles, type StartChunk } from './start-files';

const chunk = (fileName: string, module: string, rest: Partial<StartChunk> = {}): StartChunk => ({
  fileName: `assets/${fileName}`,
  isEntry: false,
  imports: [],
  dynamicImports: [],
  moduleIds: [`/repo/v2/src/${module}`],
  css: [],
  ...rest,
});

const CHUNKS = [
  chunk('index.js', 'main.tsx', {
    isEntry: true,
    imports: ['assets/preact.js'],
    dynamicImports: ['assets/auth.js', 'assets/profile.js', 'assets/TodayPage.js', 'assets/ReaderModule.js'],
    css: ['assets/index.css'],
  }),
  chunk('preact.js', 'x.ts'),
  chunk('firebase.js', 'data/firebase.ts', { imports: ['assets/preact.js'] }),
  chunk('auth.js', 'data/auth.ts', { imports: ['assets/firebase.js'] }),
  chunk('profile.js', 'data/repos/profile.ts', { imports: ['assets/firebase.js'] }),
  chunk('TodayPage.js', 'features/today/TodayPage.tsx', { imports: ['assets/shared.js'], css: ['assets/today.css'] }),
  chunk('shared.js', 'features/shared/activity.tsx'),
  // A screen's chunk that also carries its own storage code is still a screen.
  chunk('ReaderModule.js', '', {
    moduleIds: ['/repo/v2/src/features/reader/ReaderModule.tsx', '/repo/v2/src/offline/readerLibrary.ts'],
    css: ['assets/reader.css'],
  }),
];

test('the start: the entry, the data it loads, Today with its styles; not a screen nobody opened', () => {
  const start = startFiles(CHUNKS);
  for (const file of ['index.js', 'index.css', 'preact.js', 'firebase.js', 'auth.js', 'profile.js', 'TodayPage.js', 'today.css', 'shared.js']) {
    expect(start.has(`assets/${file}`), file).toBe(true);
  }
  expect(start.has('assets/ReaderModule.js')).toBe(false);
  expect(start.has('assets/reader.css')).toBe(false);
});

test('the page hints at the sign-in code the entry does not already bring', () => {
  expect(sessionFiles(CHUNKS)).toEqual(['assets/auth.js', 'assets/firebase.js', 'assets/profile.js']);
});

test('only hashed files can wait; the page, the icons and the Latin font cannot', () => {
  const start = startFiles(CHUNKS);
  expect(isLater('assets/ReaderModule.js', start)).toBe(true);
  expect(isLater('assets/TodayPage.js', start)).toBe(false);
  expect(isLater('index.html', start)).toBe(false);
  expect(isLater('assets/manrope-latin-ext-wght-normal-A.woff2', start)).toBe(false);
});
