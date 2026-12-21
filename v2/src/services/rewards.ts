// Choosing among what achievements unlocked (rw-1; domain/rewards): one update of the
// profile, queued offline like any setting.
import { updateRewards } from '@/data/repos/profile';
import { themeSlots, type Rewards } from '@/domain/rewards';
import type { CustomTheme } from '@/lib/custom-theme';

export function saveRewards(uid: string, patch: Partial<Omit<Rewards, 'themes'>>): Promise<void> {
  return updateRewards(uid, patch);
}

/** Adds the theme, or replaces the one with its id; null when there is no slot left for a new one. */
export function saveTheme(uid: string, themes: readonly CustomTheme[], theme: CustomTheme, held: readonly string[]): Promise<void> | null {
  const known = themes.some((t) => t.id === theme.id);
  if (!known && themes.length >= themeSlots(held)) return null;
  return updateRewards(uid, { themes: known ? themes.map((t) => (t.id === theme.id ? theme : t)) : [...themes, theme] });
}

export function deleteTheme(uid: string, themes: readonly CustomTheme[], id: string): Promise<void> {
  return updateRewards(uid, { themes: themes.filter((t) => t.id !== id) });
}
