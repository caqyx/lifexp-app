// Making or changing a theme of one's own (rw-1): name, mode, two colours, corners and,
// after a month's streak, a second accent colour. The preview wears the theme as it is
// being made; lib/custom-theme keeps whatever is picked readable.
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { NEW_THEME, THEME_CORNERS, THEME_NAME_MAX, themeVars, type CustomTheme, type ThemeCorners } from '@/lib/custom-theme';
import type { ThemeMode } from '@/lib/theme';
import { t } from '@/i18n';
import { Button } from '@/ui/components/Button';
import { SegmentedControl, Switch, TextField } from '@/ui/components/Fields';
import { Sheet } from '@/ui/components/Sheet';

const FORM_ID = 'theme-form';

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  const id = useId();
  return (
    <div class="style-color">
      <label for={id}>{label}</label>
      <input id={id} type="color" value={value} onInput={(e) => onChange(e.currentTarget.value.toLowerCase())} />
    </div>
  );
}

/** A small screen in the theme: background, card, text, a button. */
export function ThemePreview({ theme }: { theme: Omit<CustomTheme, 'id' | 'name'> }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    for (const [name, value] of Object.entries(themeVars(theme))) ref.current?.style.setProperty(name, value);
  });
  return (
    <div ref={ref} class="style-preview" aria-hidden="true">
      <div class="style-preview__hero">1 240</div>
      <div class="style-preview__card">
        <span class="style-preview__title">{t('style.previewTitle')}</span>
        <span class="style-preview__text">{t('style.previewText')}</span>
        <span class="style-preview__row">
          <span class="style-preview__button">{t('style.previewButton')}</span>
          <span class="style-preview__link">{t('style.previewLink')}</span>
        </span>
      </div>
    </div>
  );
}

interface ThemeSheetProps {
  open: boolean;
  /** null = a new theme. */
  theme: CustomTheme | null;
  /** The second colour is unlocked. */
  extras: boolean;
  onClose: () => void;
  onSave: (theme: CustomTheme) => void;
  onDelete: (theme: CustomTheme) => void;
}

export function ThemeSheet({ open, theme, extras, onClose, onSave, onDelete }: ThemeSheetProps) {
  const [draft, setDraft] = useState<CustomTheme>(() => theme ?? { ...NEW_THEME, id: crypto.randomUUID(), name: '' });
  const [nameMissing, setNameMissing] = useState(false);
  const set = (patch: Partial<CustomTheme>) => setDraft((d) => ({ ...d, ...patch }));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t(theme ? 'style.editTheme' : 'style.newTheme')}
      footer={
        <div class="stack">
          <Button type="submit" form={FORM_ID} variant="primary" size="lg" block>
            {t('style.saveTheme')}
          </Button>
          {theme && (
            <Button variant="danger" block onClick={() => onDelete(theme)}>
              {t('style.deleteTheme')}
            </Button>
          )}
        </div>
      }
    >
      <form
        id={FORM_ID}
        class="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const name = draft.name.trim();
          if (!name) return setNameMissing(true);
          onSave({ ...draft, name });
        }}
      >
        <ThemePreview theme={draft} />
        <TextField
          label={t('style.themeName')}
          value={draft.name}
          maxLength={THEME_NAME_MAX}
          onInput={(name) => {
            set({ name });
            setNameMissing(false);
          }}
          error={nameMissing ? t('style.nameRequired') : null}
        />
        <SegmentedControl<ThemeMode>
          label={t('settings.mode')}
          value={draft.mode}
          options={(['dark', 'light'] as const).map((m) => ({ value: m, label: t(`settings.modes.${m}`) }))}
          onChange={(mode) => set({ mode })}
        />
        <div class="style-colors">
          <ColorField label={t('style.accent')} value={draft.accent} onChange={(accent) => set({ accent })} />
          <ColorField label={t('style.background')} value={draft.background} onChange={(background) => set({ background })} />
          {draft.gradient !== null && <ColorField label={t('style.second')} value={draft.gradient} onChange={(gradient) => set({ gradient })} />}
        </div>
        {extras && (
          <Switch
            label={t('style.gradient')}
            checked={draft.gradient !== null}
            onChange={(on) => set({ gradient: on ? draft.accent : null })}
          />
        )}
        <SegmentedControl<ThemeCorners>
          label={t('style.corners')}
          value={draft.corners}
          options={THEME_CORNERS.map((c) => ({ value: c, label: t(`style.cornerNames.${c}`) }))}
          onChange={(corners) => set({ corners })}
        />
        <p class="settings-note">{t('style.contrastNote')}</p>
      </form>
    </Sheet>
  );
}
