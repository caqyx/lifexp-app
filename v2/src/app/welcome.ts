// "Co nowego" after the cutover (PLAN.md 9.1, C3; owner's decision 2026-12-03): shown
// once per account on each device, the first time v2 opens there for it, then never
// again — skipped or finished alike. Kept on the device only (localStorage), like v1's
// "what's new", so another device shows it once too.

/** One key per account: `lifexp-v2-welcome:<uid>` = "1" once seen here. */
export const WELCOME_KEY_PREFIX = 'lifexp-v2-welcome:';

export function welcomeSeen(uid: string): boolean {
  try {
    return localStorage.getItem(WELCOME_KEY_PREFIX + uid) === '1';
  } catch {
    // Storage blocked: never trap the person in front of the app.
    return true;
  }
}

export function markWelcomeSeen(uid: string): void {
  try {
    localStorage.setItem(WELCOME_KEY_PREFIX + uid, '1');
  } catch {
    // Blocked: shown again on the next start, which is harmless.
  }
}
