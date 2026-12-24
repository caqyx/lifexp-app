// Notes (docs/v2/PLAN.md 9, stage 3a): the list at #/notes, one note at #/notes/:id
// (#/notes/new for a new one). The first v2 module that writes; the documents keep
// v1's shape (GOLDEN G15). A note that is a mind map or a whiteboard (nb-1) opens full screen
// at #/notes/:id/open, loaded only then.
import type { FunctionComponent } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Note } from '@/domain/notes';
import { t } from '@/i18n';
import type { Navigate, RouteProps } from '@/lib/route-match';
import { notes as notesState, watchNotes } from '@/stores/notes';
import { account } from '@/stores/session';
import { Skeleton } from '@/ui/components/Display';
import { Card, Page, Stack } from '@/ui/components/Layout';
import { afterModalHistory } from '@/ui/components/useModal';
import { noteHref } from './address';
import { NoteEditor } from './NoteEditor';
import { NotesList } from './NotesList';
import './notes.css';

type CanvasPageView = FunctionComponent<{ uid: string; note: Note; navigate: Navigate }>;
let canvasPage: CanvasPageView | null = null;

/** The editors come with the first mind map or whiteboard opened. */
function LazyCanvas(props: { uid: string; note: Note; navigate: Navigate }) {
  const [View, setView] = useState<CanvasPageView | null>(() => canvasPage);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (View) return;
    import('./canvas/CanvasPage').then(
      (m) => setView(() => (canvasPage = m.default)),
      () => setFailed(true),
    );
  }, []);
  if (View) return <View {...props} />;
  return (
    <Page>
      <Card>
        {failed ? (
          <p class="notes-error" role="alert">
            {t('notes.loadFailed')}
          </p>
        ) : (
          <Skeleton lines={4} />
        )}
      </Card>
    </Page>
  );
}

/** The address follows what the note is, also when it changes on another device. */
function Moved({ to, navigate }: { to: string; navigate: Navigate }) {
  useEffect(() => afterModalHistory(() => navigate(to, { replace: true })), [to]);
  return null;
}

export default function NotesModule({ path, params, navigate }: RouteProps) {
  const current = account.value;
  const uid = current?.user.uid;
  // Started here, not per view: going list → note → list keeps one listener.
  useEffect(() => (uid ? watchNotes(uid) : undefined), [uid]);
  if (!current || !uid) return null;

  const { list, failed } = notesState.value;
  const open = path.endsWith('/open');
  const note = list?.find((n) => n.id === params.id);
  if (note && open !== (note.kind !== 'text')) return <Moved to={noteHref(note)} navigate={navigate} />;
  if (note && open) return <LazyCanvas key={note.id} uid={uid} note={note} navigate={navigate} />;
  return (
    <Page>
      <Stack>
        {failed && (
          <p class="notes-error" role="alert">
            {t('notes.loadFailed')}
          </p>
        )}
        {list === undefined ? (
          <Card>
            <Skeleton lines={4} />
          </Card>
        ) : params.id ? (
          <NoteEditor key={params.id} uid={uid} id={params.id} notes={list} navigate={navigate} />
        ) : (
          <NotesList notes={list} />
        )}
      </Stack>
    </Page>
  );
}
