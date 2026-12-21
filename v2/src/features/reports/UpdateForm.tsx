// The admin's form for the history of updates: an icon from the app's set (each with
// its name, D9) and the text in both languages. The same form changes an entry.
import { useId, useState } from 'preact/hooks';
import {
  UPDATE_ICON_DEFAULT,
  UPDATE_ICONS,
  UPDATE_TEXT_MAX,
  type UpdateDraft,
  type UpdateItem,
  type UpdateProblems,
} from '@/domain/updates';
import { t } from '@/i18n';
import { saveUpdate } from '@/services/updates';
import { showToast } from '@/ui/toast';
import { Button } from '@/ui/components/Button';
import { TextAreaField } from '@/ui/components/Fields';
import { Card, Section } from '@/ui/components/Layout';
import { UPDATE_ICON_IMAGES } from './updateIcons';

const EMPTY: UpdateDraft = { icon: UPDATE_ICON_DEFAULT, pl: '', en: '' };

/** `editing` null = a new entry. Give it a key per entry: the draft starts from it. */
export function UpdateForm({ editing, onClose }: { editing: UpdateItem | null; onClose: () => void }) {
  const name = useId();
  const [draft, setDraft] = useState<UpdateDraft>(
    editing ? { icon: editing.icon, pl: editing.pl, en: editing.en } : EMPTY,
  );
  const [problems, setProblems] = useState<UpdateProblems | null>(null);

  const text = (lang: 'pl' | 'en') => (
    <TextAreaField
      label={t(`updates.${lang}`)}
      value={draft[lang]}
      onInput={(value) => {
        setDraft((d) => ({ ...d, [lang]: value }));
        setProblems((p) => p && { ...p, [lang]: false });
      }}
      maxLength={UPDATE_TEXT_MAX}
      rows={3}
      hint={t('reports.charCount', { cur: draft[lang].length, max: UPDATE_TEXT_MAX })}
      error={problems?.[lang] ? t('updates.needText') : null}
    />
  );

  const save = () => {
    const result = saveUpdate(editing?.id ?? null, draft);
    if (!result.ok) {
      setProblems(result.problems);
      return;
    }
    result.saved.catch(() => {
      showToast({ message: t('reports.saveFailed'), tone: 'negative' });
      // Refused by the server: a new entry's words come back, unless new ones are typed.
      if (!editing) setDraft((now) => (now.pl || now.en ? now : draft));
    });
    showToast({ message: t(editing ? 'updates.changed' : 'updates.added'), tone: 'positive' });
    // A new one leaves the form open: a version often has several entries.
    if (editing) onClose();
    else setDraft(EMPTY);
  };

  return (
    <Section title={t(editing ? 'updates.editTitle' : 'updates.newTitle')}>
      <Card>
        <form
          class="stack"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          {text('pl')}
          {text('en')}
          <fieldset class="updates-icons">
            <legend class="updates-icons__legend">{t('updates.icon')}</legend>
            <div class="updates-icons__options">
              {UPDATE_ICONS.map((icon) => {
                const Icon = UPDATE_ICON_IMAGES[icon];
                return (
                  <label key={icon} class="updates-icons__option">
                    <input
                      class="updates-icons__input"
                      type="radio"
                      name={name}
                      value={icon}
                      checked={draft.icon === icon}
                      onChange={() => setDraft((d) => ({ ...d, icon }))}
                    />
                    <span class="updates-icons__tile">
                      <Icon aria-hidden="true" />
                      {t(`updates.icons.${icon}`)}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div class="updates-buttons">
            <Button type="submit" variant="primary">
              {t(editing ? 'updates.save' : 'updates.publish')}
            </Button>
            <Button variant="quiet" onClick={onClose}>
              {t(editing ? 'updates.cancel' : 'updates.close')}
            </Button>
          </div>
        </form>
      </Card>
    </Section>
  );
}
