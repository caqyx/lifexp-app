// "Pobierz moje dane" (rel-1): reads the account from the server and makes the file.
import { readAccount, readActivities, readNotes, readTransactions } from '@/data/repos/export';
import { activityRows, exportFileName, moneyRows, toCsv, withoutSecrets, type ExportKind } from '@/domain/export';
import type { Language } from '@/domain/profile';
import { clockValue, localDayKey } from '@/lib/dates';

/** The columns' names in the person's language. */
export interface ExportHeaders {
  money: readonly string[];
  activities: readonly string[];
  notes: readonly string[];
}

const stamp = (at: Date | null): string => (at ? `${localDayKey(at)} ${clockValue(at.getHours() * 60 + at.getMinutes())}` : '');

async function content(uid: string, kind: ExportKind, lang: Language, headers: ExportHeaders, now: Date): Promise<string> {
  switch (kind) {
    case 'all': {
      const { profile, collections } = await readAccount(uid);
      return JSON.stringify({ exportedAt: now.toISOString(), profile: withoutSecrets(profile), ...collections }, null, 2);
    }
    case 'money':
      return toCsv(headers.money, moneyRows(await readTransactions(uid)), lang);
    case 'activities': {
      const { activities, names } = await readActivities(uid);
      return toCsv(headers.activities, activityRows(activities, names, stamp), lang);
    }
    case 'notes':
      return toCsv(headers.notes, (await readNotes(uid)).map((n) => [stamp(n.createdAt), n.title, n.content]), lang);
  }
}

export async function exportFile(uid: string, kind: ExportKind, lang: Language, headers: ExportHeaders, now = new Date()): Promise<File> {
  const type = kind === 'all' ? 'application/json' : 'text/csv;charset=utf-8';
  return new File([await content(uid, kind, lang, headers, now)], exportFileName(kind, localDayKey(now)), { type });
}
