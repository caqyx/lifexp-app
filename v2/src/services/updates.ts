// The admin's entries in the history of updates. Only the admin may write them; the
// rules refuse anyone else.
import { addUpdate, changeUpdate, removeUpdate } from '@/data/repos/updates';
import { cleanUpdate, updateProblems, type UpdateDraft, type UpdateProblems } from '@/domain/updates';
import { localDayKey } from '@/lib/dates';

/** Adds an entry under today's version, or changes the one with this id. */
export function saveUpdate(
  id: string | null,
  draft: UpdateDraft,
  now = new Date(),
): { ok: true; saved: Promise<void> } | { ok: false; problems: UpdateProblems } {
  const problems = updateProblems(draft);
  if (problems) return { ok: false, problems };
  const clean = cleanUpdate(draft);
  return { ok: true, saved: id ? changeUpdate(id, clean) : addUpdate(clean, localDayKey(now), now) };
}

/** After asking. */
export function deleteUpdate(id: string): Promise<void> {
  return removeUpdate(id);
}
