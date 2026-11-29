import { describe, expect, test } from 'vitest';
import { enterFullscreen, exitFullscreen, fullscreenAvailable, isFullscreen, type FullscreenDocument } from './fullscreen';

function fakeDoc(opts: { enabled?: boolean; refuse?: boolean } = {}) {
  const doc: FullscreenDocument & { calls: string[] } = {
    calls: [],
    fullscreenEnabled: opts.enabled ?? true,
    fullscreenElement: null,
    documentElement: {},
  };
  doc.documentElement.requestFullscreen = async () => {
    doc.calls.push('enter');
    if (opts.refuse) throw new TypeError('Permissions check failed');
    doc.fullscreenElement = {} as Element;
  };
  doc.exitFullscreen = async () => {
    doc.calls.push('exit');
    doc.fullscreenElement = null;
  };
  return doc;
}

describe('fullscreen', () => {
  test('enters and leaves where the browser has it', async () => {
    const doc = fakeDoc();
    expect(fullscreenAvailable(doc)).toBe(true);
    expect(await enterFullscreen(doc)).toBe(true);
    expect(isFullscreen(doc)).toBe(true);
    await exitFullscreen(doc);
    expect(isFullscreen(doc)).toBe(false);
    expect(doc.calls).toEqual(['enter', 'exit']);
  });

  test('not offered where pages cannot go full screen; nothing is asked', async () => {
    const doc = fakeDoc({ enabled: false });
    expect(fullscreenAvailable(doc)).toBe(false);
    expect(await enterFullscreen(doc)).toBe(false);
    expect(doc.calls).toEqual([]);
    expect(fullscreenAvailable({ fullscreenEnabled: true, documentElement: {} })).toBe(false);
  });

  test('a refused request stays as it was and does not throw; leaving when not in it does nothing', async () => {
    const doc = fakeDoc({ refuse: true });
    expect(await enterFullscreen(doc)).toBe(false);
    expect(isFullscreen(doc)).toBe(false);
    await exitFullscreen(doc);
    expect(doc.calls).toEqual(['enter']);
  });
});
