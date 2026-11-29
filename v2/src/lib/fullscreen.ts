// The Fullscreen API with a graceful fallback (games, docs/v2/PLAN.md 9.1 wt-phone2): where a
// browser has no fullscreen for pages (iPhone Safari), `fullscreenAvailable` is false and the
// caller offers nothing; a refused request (no user gesture, a policy) just stays as it was.

/** The parts of `document` used here, so tests can pass a stand-in. */
export interface FullscreenDocument {
  fullscreenEnabled?: boolean;
  fullscreenElement?: Element | null;
  exitFullscreen?: () => Promise<void>;
  documentElement: { requestFullscreen?: (options?: FullscreenOptions) => Promise<void> };
}

export function fullscreenAvailable(doc: FullscreenDocument): boolean {
  return Boolean(doc.fullscreenEnabled && typeof doc.documentElement.requestFullscreen === 'function');
}

export function isFullscreen(doc: FullscreenDocument): boolean {
  return doc.fullscreenElement != null;
}

/** Asks for the whole page full screen; true when the browser agreed. */
export async function enterFullscreen(doc: FullscreenDocument): Promise<boolean> {
  if (!fullscreenAvailable(doc)) return false;
  try {
    await doc.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    return isFullscreen(doc);
  } catch {
    return false;
  }
}

/** Leaves full screen if the page is in it; never throws. */
export async function exitFullscreen(doc: FullscreenDocument): Promise<void> {
  if (!isFullscreen(doc) || typeof doc.exitFullscreen !== 'function') return;
  try {
    await doc.exitFullscreen();
  } catch {
    // already left (e.g. by the system's back gesture)
  }
}

/** A phone (touch, small on one side): games there start full screen, the tap on "Graj" being the gesture. */
export const PHONE_QUERY = '(pointer: coarse) and (max-height: 520px), (pointer: coarse) and (max-width: 520px)';
