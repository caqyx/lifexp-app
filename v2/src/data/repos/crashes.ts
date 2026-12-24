// Top-level crashReports (rel-1): anyone signed in adds, only the admin reads and
// deletes (firestore.rules). No field says whose the report is.
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import type { CrashReport, StoredCrash } from '@/domain/crash';
import { dateOrNull, stringOr } from '../converters/fields';
import { db } from '../firebase';

const crashes = () => collection(db, 'crashReports');

function crashFromData(id: string, data: DocumentData): StoredCrash {
  return {
    id,
    kind: data.kind === 'screen' ? 'screen' : 'background',
    message: stringOr(data.message),
    stack: stringOr(data.stack),
    screen: stringOr(data.screen),
    version: stringOr(data.version),
    device: stringOr(data.device),
    at: dateOrNull(data.createdAt),
  };
}

/** A transaction, so it fails without the server instead of waiting in Firestore's queue: the caller keeps the report. */
export function addCrash(crash: CrashReport): Promise<void> {
  const { kind, message, stack, screen, version, device } = crash;
  return runTransaction(db, (tx) => {
    tx.set(doc(crashes()), { kind, message, stack, screen, version, device, createdAt: serverTimestamp() });
    return Promise.resolve();
  });
}

/** The newest `count`, newest first, live. */
export function watchCrashes(count: number, onChange: (list: StoredCrash[]) => void, onError: (error: unknown) => void): () => void {
  return onSnapshot(
    query(crashes(), orderBy('createdAt', 'desc'), limit(count)),
    (snap) => onChange(snap.docs.map((d) => crashFromData(d.id, d.data({ serverTimestamps: 'estimate' })))),
    onError,
  );
}

export function removeCrashes(ids: readonly string[]): Promise<void> {
  const batch = writeBatch(db);
  for (const id of ids) batch.delete(doc(crashes(), id));
  return batch.commit();
}
