// Migrations run from the app (PLAN.md 5.4): explicit, idempotent, marker in the same write.
import { switchToLocalDays } from '@/data/repos/profile';
import type { Profile } from '@/domain/profile';
import { needsLocalDays } from '@/domain/migrations';

const started = new Set<string>();

/** M4 at the start of a signed-in session; once per account and page, again next start if it failed (offline). */
export function runStartupMigrations(uid: string, profile: Profile, now = new Date()): void {
  if (!needsLocalDays(profile) || started.has(uid)) return;
  started.add(uid);
  switchToLocalDays(uid, now).catch(() => started.delete(uid));
}
