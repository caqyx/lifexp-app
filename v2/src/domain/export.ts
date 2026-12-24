// "Pobierz moje dane" (rel-1): the account's history as files a person can open. The
// tables are CSV for a spreadsheet; everything together is JSON, as the server keeps it.
import type { Language } from './profile';
import { activityName, type Activity } from './activity';
import type { MoneyTx } from './money';

export type ExportKind = 'all' | 'money' | 'activities' | 'notes';

type Cell = string | number | null;

/**
 * A text cell that starts like a formula would run in a spreadsheet: an apostrophe in
 * front makes it text. Numbers are ours and stay numbers.
 */
function cell(value: Cell, separator: string, decimal: string): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value).replace('.', decimal);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return safe.includes(separator) || /["\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/**
 * CSV as the language's spreadsheets open it with a double tap: Polish ones expect ";"
 * and a decimal comma, English ones "," and a point. The mark at the start says UTF-8.
 */
export function toCsv(header: readonly string[], rows: readonly (readonly Cell[])[], lang: Language): string {
  const [separator, decimal] = lang === 'pl' ? [';', ','] : [',', '.'];
  const line = (cells: readonly Cell[]) => cells.map((c) => cell(c, separator, decimal)).join(separator);
  return `\uFEFF${[header, ...rows].map(line).join('\r\n')}\r\n`;
}

/** Oldest first; an expense is negative, so a column adds up. */
export function moneyRows(txs: readonly MoneyTx[]): Cell[][] {
  return [...txs]
    .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0))
    .map((tx) => [tx.date, (tx.type === 'expense' ? -tx.grosze : tx.grosze) / 100, tx.category, tx.note, tx.pointsCost]);
}

/** `stamp`: the time as the person's clock shows it, "YYYY-MM-DD HH:MM". */
export function activityRows(activities: readonly Activity[], names: ReadonlyMap<string, string>, stamp: (at: Date) => string): Cell[][] {
  return [...activities].sort((a, b) => a.at.getTime() - b.at.getTime()).map((a) => [stamp(a.at), activityName(a, names), a.duration, a.points, a.desc]);
}

/** Fields of users/{uid} that are keys, not data: a file may be passed on. */
const SECRET_FIELDS = new Set(['parentEmailCode', 'parentEmailCodeExpiry']);

export function withoutSecrets(profile: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(profile).filter(([key]) => !SECRET_FIELDS.has(key)));
}

export const exportFileName = (kind: ExportKind, day: string): string => `lifexp-${kind}-${day}.${kind === 'all' ? 'json' : 'csv'}`;
