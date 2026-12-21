// The history of updates ("Aktualizacje"): what the admin adds in the app (top-level
// `appUpdates`) on top of v1's changelog, which stays data in the code. An entry has
// an icon chosen from this list, never an emoji (D9), and both languages.

/** Stored by name; the app draws each with its own icon (features/reports/updateIcons). */
export const UPDATE_ICONS = [
  'new',
  'fix',
  'speed',
  'look',
  'phone',
  'computer',
  'games',
  'calendar',
  'tasks',
  'goals',
  'chores',
  'money',
  'notes',
  'reader',
  'stats',
  'exus',
  'modules',
  'notifications',
  'messages',
  'settings',
  'language',
  'offline',
  'achievement',
  'gift',
] as const;
export type UpdateIcon = (typeof UPDATE_ICONS)[number];
export const UPDATE_ICON_DEFAULT: UpdateIcon = 'new';

export const UPDATE_TEXT_MAX = 500;
/** The newest ones read from the server. */
export const UPDATES_SHOWN = 200;

export interface AppUpdate {
  id: string;
  icon: UpdateIcon;
  pl: string;
  en: string;
  /** The day it was added, "YYYY-MM-DD": the version it is listed under. */
  day: string;
}

export interface UpdateDraft {
  icon: UpdateIcon;
  pl: string;
  en: string;
}

export interface UpdateItem {
  /** The document's id; null for v1's changelog, which cannot be changed. */
  id: string | null;
  icon: UpdateIcon;
  pl: string;
  en: string;
}

export interface UpdateGroup {
  version: string;
  items: UpdateItem[];
}

export function updateIcon(value: unknown): UpdateIcon {
  return UPDATE_ICONS.find((icon) => icon === value) ?? UPDATE_ICON_DEFAULT;
}

export interface UpdateProblems {
  pl: boolean;
  en: boolean;
}

/** Both languages are required (the owner's decision, 2026-12-21). */
export function updateProblems(draft: UpdateDraft): UpdateProblems | null {
  const problems = { pl: !draft.pl.trim(), en: !draft.en.trim() };
  return problems.pl || problems.en ? problems : null;
}

/** The text as stored. */
export function cleanUpdate(draft: UpdateDraft): UpdateDraft {
  const clean = (text: string) => text.trim().slice(0, UPDATE_TEXT_MAX);
  return { icon: draft.icon, pl: clean(draft.pl), en: clean(draft.en) };
}

/** Newest-first entries under their days ("2026.12.21"), like v1's versions. */
export function groupUpdates(newestFirst: readonly AppUpdate[]): UpdateGroup[] {
  const groups = new Map<string, UpdateItem[]>();
  for (const { id, icon, pl, en, day } of newestFirst) {
    const version = day.replaceAll('-', '.');
    groups.set(version, [...(groups.get(version) ?? []), { id, icon, pl, en }]);
  }
  return [...groups].map(([version, items]) => ({ version, items })).sort((a, b) => (a.version < b.version ? 1 : -1));
}

/** v1's changelog marks each entry with an emoji; the app draws an icon instead. */
const EMOJI_ICONS: Record<string, UpdateIcon> = {
  '🔴': 'fix',
  '🔧': 'fix',
  '🐛': 'fix',
  '🤖': 'exus',
  '📱': 'phone',
  '🖥': 'computer',
  '🎮': 'games',
  '🔫': 'games',
  '💣': 'games',
  '🐤': 'games',
  '🎆': 'games',
  '🎯': 'goals',
  '✅': 'chores',
  '💰': 'money',
  '💸': 'money',
  '💵': 'money',
  '🛒': 'money',
  '🚫': 'money',
  '🤝': 'money',
  '⚙': 'settings',
  '🗓': 'calendar',
  '🧩': 'modules',
  '🧭': 'modules',
  '📢': 'notifications',
  '⏱': 'notifications',
  '💬': 'messages',
  '🌐': 'language',
  '📡': 'offline',
  '🏆': 'achievement',
  '🥇': 'look',
  '🎁': 'gift',
};

const LEADING_EMOJI = /^(\p{Extended_Pictographic})\uFE0F?\s*/u;

export function legacyItem(item: { pl: string; en: string }): UpdateItem {
  const emoji = LEADING_EMOJI.exec(item.pl)?.[1] ?? '';
  return {
    id: null,
    icon: EMOJI_ICONS[emoji] ?? UPDATE_ICON_DEFAULT,
    pl: item.pl.replace(LEADING_EMOJI, ''),
    en: item.en.replace(LEADING_EMOJI, ''),
  };
}
