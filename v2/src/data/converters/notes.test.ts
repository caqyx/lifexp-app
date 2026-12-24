import { describe, expect, test } from 'vitest';
import { newNoteData, noteFromData } from './notes';

const draft = { title: 'Plan', content: '', icon: '', color: '' };

describe('the kind of a note', () => {
  test('a text note is stored as before, without a kind', () => {
    expect(newNoteData(draft, new Date(0))).toEqual({ ...draft, createdAt: '1970-01-01T00:00:00.000Z', archived: false });
    expect(newNoteData(draft, new Date(0), 'board')).toMatchObject({ kind: 'board' });
  });
  test('missing or unknown reads as text', () => {
    expect([{}, { kind: 'mindmap' }, { kind: 'film' }].map((data) => noteFromData('a', { ...draft, ...data }).kind)).toEqual(['text', 'mindmap', 'text']);
  });
});
