// Where a note opens: text in its editor, a mind map or a whiteboard full screen.
import type { Note } from '@/domain/notes';

export const noteHref = (note: Pick<Note, 'id' | 'kind'>): string =>
  `/notes/${encodeURIComponent(note.id)}${note.kind === 'text' ? '' : '/open'}`;
