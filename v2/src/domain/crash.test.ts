import { describe, expect, test } from 'vitest';
import { crashFrom, CRASHES_PER_DAY, describeDevice, EMPTY_CRASH_LOG, groupCrashes, isNoise, scrub, withCrash, type CrashLog, type CrashReport } from './crash';

const context = { screen: '/reader/:id', version: 'v2-abc1234', device: 'Android · Chrome 131' };
const crash = (message: string, patch: Partial<CrashReport> = {}): CrashReport => ({ kind: 'screen', message, stack: 'at a (x.js:1:1)', ...context, ...patch });

describe('nothing personal is in a report', () => {
  test.each([
    ['No user ola.kot@example.com here', 'No user <email> here'],
    ['Unexpected token \'M\', "Moja notatka" is not valid JSON', "Unexpected token '…', \"…\" is not valid JSON"],
    ['Unexpected token \'M\', "Sekret" is not valid JSON', "Unexpected token '…', \"…\" is not valid JSON"],
    ['Bad note "kup prezent dla Oli"', 'Bad note "…"'],
    ['No document users/AbCdEf0123456789AbCdEf0123', 'No document users/<id>'],
    ['GET https://example.com/a/b/file.js?token=1 failed', 'GET file.js failed'],
  ])('%s', (text, expected) => {
    expect(scrub(text)).toBe(expected);
  });

  test('what a programmer needs stays', () => {
    expect(scrub("Cannot read properties of undefined (reading 'name')")).toBe("Cannot read properties of undefined (reading 'name')");
  });

  test('the stack keeps frames with file names only, never the message', () => {
    const chrome = 'TypeError: "moja notatka"\n    at f (https://x.example/app/assets/index-a1.js:1:20)\n    at https://x.example/assets/b.js?v=2:3:4';
    expect(crashFrom('screen', { name: 'TypeError', message: 'x', stack: chrome }, context)?.stack).toBe('at f (index-a1.js:1:20)\nat b.js:3:4');
    const safari = 'f@https://x.example/assets/index-a1.js:1:20\ng@https://x.example/assets/b.js:3:4';
    expect(crashFrom('screen', { message: 'x', stack: safari }, context)?.stack).toBe('f@index-a1.js:1:20\ng@b.js:3:4');
  });
});

describe('what counts', () => {
  test.each([
    { message: 'Failed to fetch dynamically imported module: x' },
    { message: 'Importing a module script failed.' },
    { message: 'ResizeObserver loop completed with undelivered notifications.' },
    { name: 'AbortError', message: 'The user stopped it' },
    { name: 'FirebaseError', message: 'x', code: 'unavailable' },
  ])('noise: $message', (error) => {
    expect(isNoise(error)).toBe(true);
    expect(crashFrom('background', error, context)).toBeNull();
    // The person saw a crash screen: that is reported whatever the cause.
    expect(crashFrom('screen', error, context)).not.toBeNull();
  });

  test('a bug is no noise; its code is in the message', () => {
    expect(crashFrom('background', { name: 'FirebaseError', message: 'Missing index', code: 'failed-precondition' }, context)?.message).toBe(
      'FirebaseError [failed-precondition]: Missing index',
    );
  });

  test('the same crash once a day, a few at most; the next day again', () => {
    let log: CrashLog = EMPTY_CRASH_LOG;
    log = withCrash(log, crash('a'), '2026-12-24')!;
    expect(withCrash(log, crash('a'), '2026-12-24')).toBeNull();
    for (let i = 1; i < CRASHES_PER_DAY; i++) log = withCrash(log, crash(`b${i}`), '2026-12-24')!;
    expect(withCrash(log, crash('c'), '2026-12-24')).toBeNull();
    expect(withCrash(log, crash('a'), '2026-12-25')?.queue).toHaveLength(CRASHES_PER_DAY);
  });
});

test.each([
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', 5, true, 'iPhone · Safari 17 · app'],
  ['Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', 5, false, 'Android · Chrome 131'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', 5, false, 'iPad · Safari 18'],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0', 0, false, 'Windows · Edge 131'],
])('device: %s', (ua, touch, installed, expected) => {
  expect(describeDevice(ua, touch, installed)).toBe(expected);
});

test('one group per bug and version, the one seen last first', () => {
  const at = new Date();
  const list = [crash('b'), crash('a'), crash('b'), crash('b', { version: 'v2-old' })].map((c, i) => ({ ...c, id: String(i), at }));
  expect(groupCrashes(list).map((g) => g.crashes.map((c) => c.id))).toEqual([['0', '2'], ['1'], ['3']]);
});
