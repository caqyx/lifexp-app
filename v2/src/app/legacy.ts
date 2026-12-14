// One-off clean-up of v1's local data at the cutover (PLAN.md 6.11, 1.7; 9.1 C3):
// Siri-ous, v1's joke assistant, is gone in v2, and its chats stay on the device
// under `lifexp-aichat-*` forever otherwise. Nothing else of v1's is touched: the
// offline drafts, the theme and the language are read by v2 itself.

/** v1 assistants.js: Siri-ous's chats, its pre-chats history and the assistant last open. */
export const SIRI_OUS_KEYS = ['lifexp-aichat-chats', 'lifexp-aichat-history', 'lifexp-aichat-active'] as const;

interface RemovableStorage {
  removeItem(key: string): void;
}

/** Removes Siri-ous's keys; a blocked storage (private mode) is left as it is. */
export function removeSiriOus(storage: RemovableStorage | null): void {
  if (!storage) return;
  for (const key of SIRI_OUS_KEYS) {
    try {
      storage.removeItem(key);
    } catch {
      return;
    }
  }
}

export function localStorageOrNull(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}
