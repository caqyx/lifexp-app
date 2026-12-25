// A note that is a mind map or a whiteboard, full screen at #/notes/:id/open (nb-1). Its
// title, look, kind and removal are in "Szczegóły"; what is on it saves itself.
import '../notes.css';
import './canvas.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import { NOTE_TITLE_MAX, type Note, type NoteDraft, type NoteKind } from '@/domain/notes';
import { t } from '@/i18n';
import type { Navigate } from '@/lib/route-match';
import { archiveNote, changeNoteKind, deleteNote, updateNote } from '@/services/notes';
import { Button } from '@/ui/components/Button';
import { ConfirmDialog } from '@/ui/components/ConfirmDialog';
import { TextField } from '@/ui/components/Fields';
import { Sheet } from '@/ui/components/Sheet';
import { afterModalHistory } from '@/ui/components/useModal';
import { showToast } from '@/ui/toast';
import { KindPicker, KindWarning } from '../KindPicker';
import { ColorPicker, IconPicker } from '../NoteLook';
import BoardEditor from './BoardEditor';
import MapEditor from './MapEditor';

const FORM_ID = 'canvas-details';

interface DetailsProps {
  uid: string;
  note: Note;
  open: boolean;
  onClose: () => void;
  onKind: (kind: NoteKind) => void;
  onDelete: () => void;
}

function Details({ uid, note, open, onClose, onKind, onDelete }: DetailsProps) {
  const [draft, setDraft] = useState<NoteDraft>({ title: note.title, content: '', icon: note.icon, color: note.color });
  const [untitled, setUntitled] = useState(false);
  const failed = () => showToast({ message: t('notes.saveFailed'), tone: 'negative' });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('canvas.details')}
      footer={
        <Button type="submit" form={FORM_ID} variant="primary" size="lg" block>
          {t('notes.save')}
        </Button>
      }
    >
      <form
        id={FORM_ID}
        class="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const result = updateNote(uid, note.id, draft);
          if (!result.ok) {
            setUntitled(true);
            return;
          }
          result.saved.catch(failed);
          onClose();
        }}
      >
        <TextField
          label={t('notes.titleLabel')}
          value={draft.title}
          onInput={(title) => {
            setDraft({ ...draft, title });
            setUntitled(false);
          }}
          maxLength={NOTE_TITLE_MAX}
          error={untitled ? t('notes.needTitle') : null}
        />
        <KindPicker value={note.kind} onChange={onKind} />
        <IconPicker value={draft.icon} color={draft.color} onChange={(icon) => setDraft({ ...draft, icon })} />
        <ColorPicker value={draft.color} onChange={(color) => setDraft({ ...draft, color })} />
        <div class="notes-editor__actions">
          <Button
            onClick={() => {
              archiveNote(uid, note.id, !note.archived).catch(failed);
              showToast({ message: t(note.archived ? 'notes.restoredToast' : 'notes.archivedToast') });
              onClose();
            }}
          >
            {t(note.archived ? 'notes.restore' : 'notes.archive')}
          </Button>
          <Button variant="danger" onClick={onDelete}>
            {t(note.archived ? 'notes.deleteForever' : 'notes.delete')}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

export default function CanvasPage({ uid, note, navigate }: { uid: string; note: Note; navigate: Navigate }) {
  const [details, setDetails] = useState({ open: false, key: 0 });
  /** A question that waits for the sheet to go first: one layer at a time. */
  const [asking, setAsking] = useState<{ kind: NoteKind } | 'delete' | null>(null);
  const [leaving, setLeaving] = useState(false);
  /** Until it is known, there may be something to lose. */
  const empty = useRef(false);
  // First to the list, then the note goes: without its note this page would be gone before it left.
  useEffect(
    () =>
      leaving
        ? afterModalHistory(() => {
            navigate('/notes', { replace: true });
            deleteNote(uid, note.id).catch(() => showToast({ message: t('notes.saveFailed'), tone: 'negative' }));
            showToast({ message: t('notes.deletedToast') });
          })
        : undefined,
    [leaving],
  );

  const closeThen = (then: () => void) => {
    setDetails((d) => ({ ...d, open: false }));
    afterModalHistory(then);
  };
  // The page itself follows the note's kind (NotesModule), here and on other devices.
  const change = (kind: NoteKind) => {
    changeNoteKind(uid, note, kind).catch(() => showToast({ message: t('notes.saveFailed'), tone: 'negative' }));
    setAsking(null);
  };
  if (leaving) return null;
  const Editor = note.kind === 'mindmap' ? MapEditor : BoardEditor;
  return (
    <>
      <Editor
        key={`${note.id}-${note.kind}`}
        uid={uid}
        note={note}
        navigate={navigate}
        onDetails={() => setDetails((d) => ({ open: true, key: d.key + 1 }))}
        onEmpty={(is) => (empty.current = is)}
      />
      {details.key > 0 && (
        <Details
          key={details.key}
          uid={uid}
          note={note}
          open={details.open}
          onClose={() => setDetails((d) => ({ ...d, open: false }))}
          onKind={(kind) => closeThen(() => (empty.current ? change(kind) : setAsking({ kind })))}
          onDelete={() => closeThen(() => setAsking('delete'))}
        />
      )}
      <KindWarning
        from={note.kind}
        to={asking !== null && asking !== 'delete' ? asking.kind : null}
        onConfirm={() => asking !== null && asking !== 'delete' && change(asking.kind)}
        onCancel={() => setAsking(null)}
      />
      <ConfirmDialog
        open={asking === 'delete'}
        title={t(note.archived ? 'notes.confirmDeleteForever' : 'notes.confirmDelete')}
        body={t('notes.confirmBody')}
        confirmLabel={t(note.archived ? 'notes.deleteForever' : 'notes.delete')}
        danger
        onConfirm={() => {
          setAsking(null);
          setLeaving(true);
        }}
        onCancel={() => setAsking(null)}
      />
    </>
  );
}
