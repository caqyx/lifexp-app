// How a note looks: its icon and colour, the same choice for text, a mind map and a whiteboard.
import { NOTE_COLORS, NOTE_ICONS, isNoteIcon, type NoteIcon } from '@/domain/notes';
import { t } from '@/i18n';
import { noteIconOf } from './NoteBadge';

type NoteColor = (typeof NOTE_COLORS)[number];
type ColorKey = NoteColor extends `#${infer Hex}` ? Hex : never;

const isNoteColor = (color: string): color is NoteColor => (NOTE_COLORS as readonly string[]).includes(color);

/** The preset's name; a colour v1 allowed that is not a preset shows as its code. */
function colorName(color: string): string {
  return isNoteColor(color) ? t(`notes.colors.${color.slice(1) as ColorKey}`) : color;
}

type IconKey = NoteIcon extends `ti-${infer Name}` ? Name : never;

function iconName(icon: string): string {
  return isNoteIcon(icon) ? t(`notes.icons.${icon.slice(3) as IconKey}`) : t('notes.defaultIcon');
}

export function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const options = ['', ...NOTE_COLORS];
  return (
    <fieldset class="notes-colors">
      <legend class="ui-field__label">
        {t('notes.color')}: <span class="notes-colors__current">{value ? colorName(value) : t('notes.noColor')}</span>
      </legend>
      <div class="notes-colors__options">
        {options.map((color) => (
          <label key={color || 'none'} class="notes-colors__option">
            <input
              class="notes-colors__input"
              type="radio"
              name="note-color"
              value={color}
              checked={color === value}
              onChange={() => onChange(color)}
            />
            <span
              class={color ? 'notes-colors__swatch' : 'notes-colors__swatch notes-colors__swatch--none'}
              style={{ '--note-color': color || 'transparent' }}
              aria-hidden="true"
            />
            <span class="visually-hidden">{color ? colorName(color) : t('notes.noColor')}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** v1's icon grid as radios: the chosen name in the legend, each icon named for screen readers. */
export function IconPicker({ value, color, onChange }: { value: string; color: string; onChange: (icon: string) => void }) {
  return (
    <fieldset class="notes-icons">
      <legend class="ui-field__label">
        {t('notes.icon')}: <span class="notes-icons__current">{iconName(value)}</span>
      </legend>
      <div class="notes-icons__options">
        {NOTE_ICONS.map((icon) => {
          const Icon = noteIconOf(icon);
          return (
            <label key={icon} class="notes-icons__option">
              <input
                class="notes-icons__input"
                type="radio"
                name="note-icon"
                value={icon}
                checked={icon === value}
                onChange={() => onChange(icon)}
              />
              <span
                class={color ? 'notes-icons__tile' : 'notes-icons__tile notes-icons__tile--plain'}
                style={{ '--note-color': color || 'var(--color-text-secondary)' }}
                aria-hidden="true"
              >
                <Icon />
              </span>
              <span class="visually-hidden">{iconName(icon)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
