// Form fields (docs/v2/PLAN.md 7.5, U13). Each field owns its label, hint and
// error, so forms stay a single column of these with no extra markup. All inputs
// are ≥ 16 px (base.css), so iOS never zooms into them.
import type { ComponentChildren, Ref } from 'preact';
import { useEffect, useId, useState } from 'preact/hooks';
import { t } from '@/i18n';
import { formatMoneyInput, parseMoneyInput } from '@/lib/money';
import './Fields.css';

interface FieldFrameProps {
  id: string;
  label: string;
  hint?: ComponentChildren;
  error?: string | null;
  /** Read out, not shown (the field's value says what it is, e.g. a period filter). */
  hideLabel?: boolean;
  children: ComponentChildren;
}

function FieldFrame({ id, label, hint, error, hideLabel = false, children }: FieldFrameProps) {
  return (
    <div class={`ui-field${error ? ' ui-field--error' : ''}`}>
      <label class={hideLabel ? 'visually-hidden' : 'ui-field__label'} for={id}>
        {label}
      </label>
      {children}
      {error ? (
        <p class="ui-field__error" id={`${id}-message`} role="alert">
          {error}
        </p>
      ) : (
        hint && (
          <p class="ui-field__hint" id={`${id}-message`}>
            {hint}
          </p>
        )
      )}
    </div>
  );
}

const described = (id: string, hint: unknown, error: unknown) => (hint || error ? `${id}-message` : undefined);

interface TextFieldProps {
  label: string;
  value: string;
  onInput: (value: string) => void;
  type?: 'text' | 'email' | 'password' | 'search';
  hint?: string;
  error?: string | null;
  placeholder?: string;
  autoComplete?: string;
  /** The on-screen keyboard, e.g. digits for a code. */
  inputMode?: 'text' | 'numeric' | 'email';
  maxLength?: number;
  required?: boolean;
  disabled?: boolean;
}

export function TextField({ label, value, onInput, type = 'text', hint, error, ...rest }: TextFieldProps) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <input
        {...rest}
        id={id}
        class="ui-field__input"
        type={type}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={described(id, hint, error)}
        onInput={(e) => onInput(e.currentTarget.value)}
      />
    </FieldFrame>
  );
}

interface TextAreaFieldProps {
  label: string;
  value: string;
  onInput: (value: string) => void;
  hint?: string;
  error?: string | null;
  placeholder?: string;
  /** Visible lines before it scrolls; it grows with the text up to the screen (CSS). */
  rows?: number;
  maxLength?: number;
  /** Between the label and the field, e.g. a formatting toolbar. */
  toolbar?: ComponentChildren;
  /** For callers that edit the selection (the Markdown toolbar). */
  textareaRef?: Ref<HTMLTextAreaElement>;
}

/** Multi-line text, e.g. a note. */
export function TextAreaField({ label, value, onInput, hint, error, toolbar, textareaRef, rows = 8, ...rest }: TextAreaFieldProps) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      {toolbar}
      <textarea
        {...rest}
        ref={textareaRef}
        id={id}
        class="ui-field__input ui-field__textarea"
        rows={rows}
        style={{ '--rows': String(rows) }}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={described(id, hint, error)}
        onInput={(e) => onInput(e.currentTarget.value)}
      />
    </FieldFrame>
  );
}

interface NumberFieldProps {
  label: string;
  /** Whole numbers only; null = empty. */
  value: number | null;
  onChange: (value: number | null) => void;
  hint?: string;
  error?: string | null;
  suffix?: string;
  disabled?: boolean;
}

export function NumberField({ label, value, onChange, hint, error, suffix, disabled }: NumberFieldProps) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <div class="ui-field__control">
        <input
          id={id}
          class="ui-field__input numeric"
          inputMode="numeric"
          pattern="[0-9]*"
          value={value === null ? '' : String(value)}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={described(id, hint, error)}
          onInput={(e) => {
            const digits = e.currentTarget.value.replace(/\D/g, '');
            e.currentTarget.value = digits;
            onChange(digits === '' ? null : Number(digits));
          }}
        />
        {suffix && <span class="ui-field__suffix">{suffix}</span>}
      </div>
    </FieldFrame>
  );
}

interface MoneyFieldProps {
  label: string;
  /** Grosze; null = empty or not a valid amount yet. */
  value: number | null;
  onChange: (grosze: number | null) => void;
  /** Usually the effect of the amount, e.g. "Saldo po operacji: 262,50 zł". */
  hint?: ComponentChildren;
  error?: string | null;
  disabled?: boolean;
  /** 'lg' (default): the amount is the point of the form; 'md': one field among others, e.g. a rate. */
  size?: 'lg' | 'md';
}

/**
 * Amount input (U13): decimal keypad with a comma, no number spinners, the amount
 * shown large. Keeps the typed text while editing and normalises it on blur.
 */
export function MoneyField({ label, value, onChange, hint, error, disabled, size = 'lg' }: MoneyFieldProps) {
  const id = useId();
  const [text, setText] = useState(value === null ? '' : formatMoneyInput(value));
  const [touched, setTouched] = useState(false);

  // Follow value changes that did not come from typing (e.g. a form reset).
  useEffect(() => {
    if (parseMoneyInput(text) !== value) setText(value === null ? '' : formatMoneyInput(value));
  }, [value]);

  const invalid = text.trim() !== '' && parseMoneyInput(text) === null;
  const shownError = error ?? (touched && invalid ? t('ui.money.invalid') : null);

  return (
    <FieldFrame id={id} label={label} hint={hint} error={shownError}>
      <div class="ui-field__control ui-field__control--money">
        <input
          id={id}
          class={`ui-field__input numeric${size === 'lg' ? ' ui-field__input--money' : ''}`}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          value={text}
          disabled={disabled}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={described(id, hint, shownError)}
          onInput={(e) => {
            const next = e.currentTarget.value;
            setText(next);
            onChange(parseMoneyInput(next));
          }}
          onBlur={() => {
            setTouched(true);
            const grosze = parseMoneyInput(text);
            if (grosze !== null) setText(formatMoneyInput(grosze));
          }}
        />
        <span class="ui-field__suffix">{t('ui.money.currency')}</span>
      </div>
    </FieldFrame>
  );
}

interface DateFieldProps {
  label: string;
  /** "YYYY-MM-DD" or "" */
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string | null;
  min?: string;
  max?: string;
}

export function DateField({ label, value, onChange, hint, error, min, max }: DateFieldProps) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        class="ui-field__input"
        type="date"
        value={value}
        min={min}
        max={max}
        aria-invalid={error ? true : undefined}
        aria-describedby={described(id, hint, error)}
        onInput={(e) => onChange(e.currentTarget.value)}
      />
    </FieldFrame>
  );
}

interface TimeFieldProps {
  label: string;
  /** "HH:mm" or "" */
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string | null;
}

/** A wall-clock time: the platform's time picker (24 h or 12 h as the device shows it). */
export function TimeField({ label, value, onChange, hint, error }: TimeFieldProps) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        class="ui-field__input"
        type="time"
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={described(id, hint, error)}
        onInput={(e) => onChange(e.currentTarget.value)}
      />
    </FieldFrame>
  );
}

interface StepperProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  /** The value as read, e.g. "3 pkt"; the number itself when absent. */
  valueText?: string;
  /** Under the control, e.g. what the value adds up to. */
  hint?: ComponentChildren;
}

/**
 * A small whole number changed by one: "−" and "+" as text buttons around the value.
 * The value is announced (aria-live) after each step.
 */
export function Stepper({ label, value, min, max, onChange, valueText, hint }: StepperProps) {
  const id = useId();
  const text = valueText ?? String(value);
  return (
    <div class="ui-field ui-stepper" role="group" aria-labelledby={`${id}-label`}>
      <span class="ui-field__label" id={`${id}-label`}>
        {label}
      </span>
      <div class="ui-stepper__row">
        <button
          type="button"
          class="ui-stepper__button"
          aria-label={t('ui.stepper.less', { label })}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
        >
          −
        </button>
        <output class="ui-stepper__value numeric" aria-live="polite">
          {text}
        </output>
        <button
          type="button"
          class="ui-stepper__button"
          aria-label={t('ui.stepper.more', { label })}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
        >
          +
        </button>
      </div>
      {hint && <p class="ui-field__hint">{hint}</p>}
    </div>
  );
}

export interface Choice<T extends string> {
  value: T;
  label: string;
}

interface SelectProps<T extends string> {
  label: string;
  value: T;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
  hint?: string;
  error?: string | null;
  /** A filter whose value names itself ("Ostatnie 30 dni"): the label is for screen readers only. */
  hideLabel?: boolean;
}

/** Native select: the platform picker is the best one on phones. */
export function Select<T extends string>({ label, value, options, onChange, hint, error, hideLabel }: SelectProps<T>) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} hideLabel={hideLabel}>
      <select
        id={id}
        class="ui-field__input ui-field__select"
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={described(id, hint, error)}
        onChange={(e) => onChange(e.currentTarget.value as T)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldFrame>
  );
}

interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
  /**
   * The label is read out but not shown: for a filter at the top of a screen whose
   * options say it all ("Aktywne | Zarchiwizowane"). Form fields keep it visible.
   */
  hideLabel?: boolean;
}

/** 2–4 mutually exclusive options. Native radios underneath: arrow keys and screen readers work as usual. */
export function SegmentedControl<T extends string>({ label, value, options, onChange, hideLabel = false }: SegmentedControlProps<T>) {
  const name = useId();
  const active = options.findIndex((o) => o.value === value);
  return (
    <fieldset class="ui-segmented">
      <legend class={hideLabel ? 'visually-hidden' : 'ui-field__label'}>{label}</legend>
      <div class="ui-segmented__track" style={{ '--segments': String(options.length), '--active': String(active) }}>
        {/* One thumb slides under the options instead of each option lighting up on its own. */}
        {active >= 0 && <span class="ui-segmented__thumb" aria-hidden="true" />}
        {options.map((o) => (
          <label key={o.value} class="ui-segmented__option">
            <input
              class="ui-segmented__input"
              type="radio"
              name={name}
              value={o.value}
              checked={o.value === value}
              onChange={() => onChange(o.value)}
            />
            <span class="ui-segmented__label">{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface FilterChipProps {
  label: string;
  selected: boolean;
  onToggle: () => void;
}

export function FilterChip({ label, selected, onToggle }: FilterChipProps) {
  return (
    <button type="button" class="ui-chip" aria-pressed={selected} onClick={onToggle}>
      {label}
    </button>
  );
}

interface CheckboxProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Shown before the label, e.g. the person's emoji (content, not an icon). */
  leading?: ComponentChildren;
  /** Secondary text at the end of the row, e.g. points. */
  meta?: string;
}

/** A native checkbox as a full-width row: the whole row is the target. */
export function Checkbox({ label, checked, onChange, leading, meta }: CheckboxProps) {
  return (
    <label class="ui-check">
      <input
        type="checkbox"
        class="ui-check__input"
        checked={checked}
        onChange={(e) => onChange(e.currentTarget.checked)}
      />
      <span class="ui-check__box" aria-hidden="true" />
      {leading}
      <span class="ui-check__label user-text">{label}</span>
      {meta && <span class="ui-check__meta numeric">{meta}</span>}
    </label>
  );
}

interface SwitchProps {
  label: string;
  /** What turning it on or off means, under the label. */
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Before the text, e.g. an IconTile. */
  leading?: ComponentChildren;
}

/** On/off for a setting that applies at once (no Save). A native checkbox with role="switch"; the whole row is the target. */
export function Switch({ label, description, checked, onChange, leading }: SwitchProps) {
  const id = useId();
  return (
    <label class="ui-switch">
      <input
        type="checkbox"
        role="switch"
        class="ui-switch__input"
        checked={checked}
        aria-describedby={description ? `${id}-desc` : undefined}
        onChange={(e) => onChange(e.currentTarget.checked)}
      />
      {leading}
      <span class="ui-switch__text">
        <span class="ui-switch__label">{label}</span>
        {description && (
          <span id={`${id}-desc`} class="ui-switch__description">
            {description}
          </span>
        )}
      </span>
      <span class="ui-switch__track" aria-hidden="true">
        <span class="ui-switch__thumb" />
      </span>
    </label>
  );
}
