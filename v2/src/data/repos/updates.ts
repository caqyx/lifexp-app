// Top-level appUpdates: everyone signed in reads, only the admin writes (firestore.rules).
import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, updateDoc, type DocumentData } from 'firebase/firestore';
import { updateIcon, type AppUpdate, type UpdateDraft } from '@/domain/updates';
import { stringOr } from '../converters/fields';
import { db } from '../firebase';

const updates = () => collection(db, 'appUpdates');

function updateFromData(id: string, data: DocumentData): AppUpdate {
  const pl = stringOr(data.pl);
  return { id, icon: updateIcon(data.icon), pl, en: stringOr(data.en) || pl, day: stringOr(data.day) };
}

/** The newest `count`, newest first, live. */
export function watchUpdates(
  count: number,
  onChange: (list: AppUpdate[]) => void,
  onError: (error: unknown) => void,
): () => void {
  return onSnapshot(
    query(updates(), orderBy('createdAt', 'desc'), limit(count)),
    (snap) => onChange(snap.docs.map((d) => updateFromData(d.id, d.data()))),
    onError,
  );
}

export async function addUpdate(draft: UpdateDraft, day: string, now: Date): Promise<void> {
  await addDoc(updates(), { ...draft, day, createdAt: now });
}

/** The day and the place in the list stay. */
export function changeUpdate(id: string, draft: UpdateDraft): Promise<void> {
  return updateDoc(doc(updates(), id), { ...draft });
}

export function removeUpdate(id: string): Promise<void> {
  return deleteDoc(doc(updates(), id));
}
