// The whole account, read once from the server for "Pobierz moje dane" (rel-1). Reads only.
import { Bytes, collection, doc, DocumentReference, getDocFromServer, getDocsFromServer, Timestamp } from 'firebase/firestore';
import type { Activity } from '@/domain/activity';
import type { MoneyTx } from '@/domain/money';
import type { Note } from '@/domain/notes';
import { activityDefName, activityFromData } from '../converters/activity';
import { moneyTxFromData } from '../converters/money';
import { noteFromData } from '../converters/notes';
import { db } from '../firebase';

/** Everything under users/{uid} (docs/v2/INVENTORY.md) but fcmTokens: a push address is a key to a device, not data. */
const COLLECTIONS = [
  'activities',
  'activityDefs',
  'aiConversations',
  'calendarCategories',
  'calendarEvents',
  'choreDefs',
  'chorePayouts',
  'chores',
  'dailyLog',
  'gamingSessions',
  'money',
  'moneyCategories',
  'moneyLoans',
  'moneyTransactions',
  'noteCanvas',
  'noteImages',
  'notes',
  'plannerTasks',
  'purchases',
  'todos',
] as const;

const all = (uid: string, name: (typeof COLLECTIONS)[number]) => getDocsFromServer(collection(db, 'users', uid, name));

/** Firestore's own types as plain JSON: a time as an ISO string. */
function plain(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof DocumentReference) return value.path;
  if (value instanceof Bytes) return value.toBase64();
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  return value;
}

export interface RawAccount {
  profile: Record<string, unknown>;
  collections: Record<string, Record<string, unknown>[]>;
}

export async function readAccount(uid: string): Promise<RawAccount> {
  const [user, ...lists] = await Promise.all([getDocFromServer(doc(db, 'users', uid)), ...COLLECTIONS.map((name) => all(uid, name))]);
  return {
    profile: plain(user.data() ?? {}) as Record<string, unknown>,
    collections: Object.fromEntries(
      COLLECTIONS.map((name, i) => [name, (lists[i]?.docs ?? []).map((d) => ({ id: d.id, ...(plain(d.data()) as object) }))]),
    ),
  };
}

export async function readTransactions(uid: string): Promise<MoneyTx[]> {
  return (await all(uid, 'moneyTransactions')).docs.map((d) => moneyTxFromData(d.id, d.data()));
}

export async function readActivities(uid: string): Promise<{ activities: Activity[]; names: Map<string, string> }> {
  const [activities, defs] = await Promise.all([all(uid, 'activities'), all(uid, 'activityDefs')]);
  return {
    activities: activities.docs.flatMap((d) => activityFromData(d.id, d.data()) ?? []),
    names: new Map(defs.docs.flatMap((d) => {
      const name = activityDefName(d.data());
      return name ? [[d.id, name] as const] : [];
    })),
  };
}

export async function readNotes(uid: string): Promise<Note[]> {
  return (await all(uid, 'notes')).docs.map((d) => noteFromData(d.id, d.data()));
}
