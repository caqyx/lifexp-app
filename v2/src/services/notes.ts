// Note use cases (docs/v2/PLAN.md 9, stage 3a): the rules of domain/notes, then one
// write. A note is a single document, so every change is one atomic write; there
// is nothing to keep consistent across documents, hence no transaction.
//
// Results are returned at once, with `saved` settling when the server has the
// write: offline it stays pending (Firestore queues it and the list already shows
// it), so screens move on without waiting and only report a rejected `saved`.
import { addCanvasNote, addNote, editNote, newNoteId, removeNote, setNoteArchived, setNoteKind } from '@/data/repos/notes';
import {
  canAddNote,
  normalizedDraft,
  noteProblem,
  NOTES_MAX,
  type CanvasKind,
  type Note,
  type NoteDraft,
  type NoteKind,
  type NoteProblem,
} from '@/domain/notes';

import { IDEA_TEXT_MAX, ideaJson, newRoot, ROOT_ID } from '@/domain/mindmap';

export type NoteRejection = NoteProblem | { kind: 'limit'; max: number };

export type NoteSaveResult = { ok: true; id: string; saved: Promise<void> } | { ok: false; problem: NoteRejection };

/** v1 openNoteEditor() + saveNote(): the active limit first, then the note itself. */
export function createNote(uid: string, draft: NoteDraft, notes: readonly Note[], now = new Date()): NoteSaveResult {
  if (!canAddNote(notes)) return { ok: false, problem: { kind: 'limit', max: NOTES_MAX } };
  const problem = noteProblem(draft);
  if (problem) return { ok: false, problem };
  const id = newNoteId(uid);
  return { ok: true, id, saved: addNote(uid, id, normalizedDraft(draft), now) };
}

export function updateNote(uid: string, id: string, draft: NoteDraft): NoteSaveResult {
  const problem = noteProblem(draft);
  if (problem) return { ok: false, problem };
  return { ok: true, id, saved: editNote(uid, id, normalizedDraft(draft)) };
}

/** What a kind starts with: a mind map has its root, named like the note. */
function firstItems(kind: NoteKind, title: string): Map<string, string> {
  return new Map(kind === 'mindmap' ? [[ROOT_ID, ideaJson(newRoot(title.slice(0, IDEA_TEXT_MAX)))]] : []);
}

/** A mind map or whiteboard straight from the "new note" form (nb-1). */
export function createCanvasNote(uid: string, draft: NoteDraft, kind: CanvasKind, notes: readonly Note[], now = new Date()): NoteSaveResult {
  if (!canAddNote(notes)) return { ok: false, problem: { kind: 'limit', max: NOTES_MAX } };
  const problem = noteProblem({ ...draft, content: '' });
  if (problem) return { ok: false, problem };
  const id = newNoteId(uid);
  const clean = normalizedDraft(draft);
  return { ok: true, id, saved: addCanvasNote(uid, id, clean, kind, firstItems(kind, clean.title), now) };
}

/** The note becomes another kind and loses what was in it: the screen has asked first. */
export function changeNoteKind(uid: string, note: Pick<Note, 'id' | 'title'>, kind: NoteKind): Promise<void> {
  return setNoteKind(uid, note.id, kind, firstItems(kind, note.title));
}

/** v1 noteMenuArchive(): one flag, the same action restores. */
export function archiveNote(uid: string, id: string, archived: boolean): Promise<void> {
  return setNoteArchived(uid, id, archived);
}

/** v1 noteMenuDelete(): the document is gone (after the screen's confirmation). */
export function deleteNote(uid: string, id: string): Promise<void> {
  return removeNote(uid, id);
}
