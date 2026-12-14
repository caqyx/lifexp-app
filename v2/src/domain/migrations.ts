// Explicit, idempotent data migrations (PLAN.md 5.1 point 3, 5.4), each with its marker
// users/{uid}.migrations.<id> written together with the change.

/**
 * M4 (cutover): new dailyLog entries go under the device's local day instead of v1's
 * UTC day (`dayKeyMode: 'local'`). The history keeps its keys; the difference is only
 * the hours between local midnight and UTC midnight. Turning this off stops new
 * accounts from moving; an account already moved goes back by setting
 * `dayKeyMode: 'utc'` on its profile (the flag the plan names as the way back).
 */
export const M4_LOCAL_DAYS = true;

/** Whether the account still needs M4. */
export function needsLocalDays(profile: { dayKeyMode: 'utc' | 'local' }, enabled = M4_LOCAL_DAYS): boolean {
  return enabled && profile.dayKeyMode !== 'local';
}
