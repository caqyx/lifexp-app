// What is on a mind map or a whiteboard (nb-1): users/{uid}/noteCanvas/{noteId}, one map
// of items, each as JSON text under its id. A change touches only its own items, so two
// devices do not overwrite each other, and one text field per item stays far below
// Firestore's index limits. Images are documents of their own (noteImages): they do
// not change, and one document cannot hold more than 1 MiB.
import {
  Bytes,
  collection,
  deleteField,
  doc,
  getDocFromCache,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { db } from '../firebase';

export const canvasOf = (uid: string, noteId: string) => doc(db, 'users', uid, 'noteCanvas', noteId);
const imagesOf = (uid: string) => collection(db, 'users', uid, 'noteImages');

export const canvasData = (items: ReadonlyMap<string, string>): DocumentData => ({ items: Object.fromEntries(items) });

function itemsFrom(data: DocumentData | undefined): Map<string, string> {
  const items: unknown = data?.items;
  if (typeof items !== 'object' || items === null) return new Map();
  return new Map(Object.entries(items).filter((e): e is [string, string] => typeof e[1] === 'string'));
}

export function watchCanvas(uid: string, noteId: string, onChange: (items: Map<string, string>) => void, onError: (error: unknown) => void) {
  return onSnapshot(canvasOf(uid, noteId), (snap) => onChange(itemsFrom(snap.data())), onError);
}

export interface NewImage {
  id: string;
  bytes: Uint8Array;
  type: string;
}

/** The new value of each changed item (null = gone), with the images they show, all or nothing. */
export function writeCanvas(uid: string, noteId: string, changes: ReadonlyMap<string, string | null>, images: readonly NewImage[], now: Date): Promise<void> {
  const batch = writeBatch(db);
  batch.set(
    canvasOf(uid, noteId),
    { items: Object.fromEntries([...changes].map(([id, json]) => [id, json ?? deleteField()])) },
    { merge: true },
  );
  for (const { id, bytes, type } of images) batch.set(doc(imagesOf(uid), id), { note: noteId, type, data: Bytes.fromUint8Array(bytes), createdAt: now });
  return batch.commit();
}

/** An image never changes, so the copy on this device is enough. */
export async function readImage(uid: string, id: string): Promise<Blob | null> {
  const ref = doc(imagesOf(uid), id);
  const snap = await getDocFromCache(ref).catch(() => getDoc(ref));
  const data = snap.data();
  if (!(data?.data instanceof Bytes)) return null;
  return new Blob([data.data.toUint8Array() as BlobPart], { type: typeof data.type === 'string' ? data.type : 'image/jpeg' });
}

/** Deletes the note's images, all or those not in `keep` and older than `before` (an undo may still want a new one). */
export async function removeImagesOf(uid: string, noteId: string, keep: ReadonlySet<string> = new Set(), before?: Date): Promise<void> {
  const snap = await getDocs(query(imagesOf(uid), where('note', '==', noteId)));
  const batch = writeBatch(db);
  let count = 0;
  for (const image of snap.docs) {
    const at: unknown = image.data().createdAt?.toDate?.();
    if (keep.has(image.id) || (before && at instanceof Date && at > before)) continue;
    batch.delete(image.ref);
    count += 1;
  }
  if (count > 0) await batch.commit();
}
