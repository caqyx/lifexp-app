// What a note is (nb-1): text, a mind map or a whiteboard, one at a time.
import { NOTE_KINDS, type NoteKind } from '@/domain/notes';
import { t } from '@/i18n';
import { ConfirmDialog } from '@/ui/components/ConfirmDialog';
import { SegmentedControl } from '@/ui/components/Fields';

export function KindPicker({ value, onChange }: { value: NoteKind; onChange: (kind: NoteKind) => void }) {
  return (
    <SegmentedControl<NoteKind>
      label={t('notes.kind')}
      value={value}
      options={NOTE_KINDS.map((kind) => ({ value: kind, label: t(`notes.kinds.${kind}`) }))}
      onChange={(kind) => {
        if (kind !== value) onChange(kind);
      }}
    />
  );
}

interface KindWarningProps {
  /** What it is now: the warning says what would be lost. */
  from: NoteKind;
  /** null = closed. */
  to: NoteKind | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function KindWarning({ from, to, onConfirm, onCancel }: KindWarningProps) {
  return (
    <ConfirmDialog
      open={to !== null}
      title={to ? t(`notes.kindAsk.${to}`) : ''}
      body={t(`notes.kindLoses.${from}`)}
      confirmLabel={t('notes.kindConfirm')}
      danger
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
