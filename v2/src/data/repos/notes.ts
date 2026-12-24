// users/{uid}/notes (docs/v2/PLAN.md 9, stage 3a). Writes resolve when the server
// has them; offline, Firestore keeps them queued and the listener already shows
// them, so callers do not wait for the promise to update the screen.
import { collection, doc, onSnapshot, orderBy, query, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import type { CanvasKind, Note, NoteDraft, NoteKind } from '@/domain/notes';
import { newNoteData, noteEditData, noteFromData } from '../converters/notes';
import { db } from '../firebase';
import { canvasData, canvasOf, removeImagesOf } from './canvas';

type OnError = (error: unknown) => void;

const notesOf = (uid: string) => collection(db, 'users', uid, 'notes');

/** Every note, newest first — v1's query (a note without createdAt is not listed there either). */
export function watchNotes(uid: string, onChange: (notes: Note[]) => void, onError: OnError) {
  return onSnapshot(
    query(notesOf(uid), orderBy('createdAt', 'desc')),
    (snap) => onChange(snap.docs.map((d) => noteFromData(d.id, d.data()))),
    onError,
  );
}

/** A new document id, known before the write, so the screen can open the note at once. */
export function newNoteId(uid: string): string {
  return doc(notesOf(uid)).id;
}

export function addNote(uid: string, id: string, draft: NoteDraft, now: Date): Promise<void> {
  return setDoc(doc(notesOf(uid), id), newNoteData(draft, now));
}

export function editNote(uid: string, id: string, draft: NoteDraft): Promise<void> {
  return updateDoc(doc(notesOf(uid), id), noteEditData(draft));
}

export function setNoteArchived(uid: string, id: string, archived: boolean): Promise<void> {
  return updateDoc(doc(notesOf(uid), id), { archived });
}

/** A new mind map or whiteboard: the note and its canvas together. */
export function addCanvasNote(uid: string, id: string, draft: NoteDraft, kind: CanvasKind, items: ReadonlyMap<string, string>, now: Date): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(notesOf(uid), id), newNoteData({ ...draft, content: '' }, now, kind));
  batch.set(canvasOf(uid, id), canvasData(items));
  return batch.commit();
}

/** The note becomes another kind, empty but for `items`; its look stays. */
export async function setNoteKind(uid: string, id: string, kind: NoteKind, items: ReadonlyMap<string, string>): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(notesOf(uid), id), { kind, content: '' });
  if (kind === 'text') batch.delete(canvasOf(uid, id));
  else batch.set(canvasOf(uid, id), canvasData(items));
  const saved = batch.commit();
  await Promise.all([saved, removeImagesOf(uid, id)]);
}

export async function removeNote(uid: string, id: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(notesOf(uid), id));
  batch.delete(canvasOf(uid, id));
  const saved = batch.commit();
  await Promise.all([saved, removeImagesOf(uid, id)]);
}
