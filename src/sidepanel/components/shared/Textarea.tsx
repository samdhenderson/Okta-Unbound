/**
 * @module sidepanel/components/shared/Textarea
 * @description A controlled multi-line text field with label, hint and error state;
 * vertically resizable, with a monospace code mode and combobox wiring. It is the multi-line
 * sibling of `Input`.
 *
 * @remarks
 * - `onChange` receives the string value, not the event. When `error` is set the field turns
 *   danger-coloured and the message replaces the hint.
 * - The field owns an `id` from `useId`, so the visible `label` names it, and the hint or error
 *   is pointed at with `aria-describedby`. Without that wiring a screen reader meets an unnamed
 *   textarea next to some unrelated text, and a `getByLabelText` query finds a label attached
 *   to nothing.
 * - Code mode: `mono` sets the field in `--font-mono` and turns off the browser's prose helpers
 *   (spell-check, autocomplete, autocapitalise, autocorrect), which otherwise underline
 *   identifiers and rewrite `user.Email` as you type it. `spellCheck` overrides the mono
 *   default either way.
 * - Combobox mode: passing `combobox` makes the field own a listbox the consumer renders, with
 *   the same one-object contract as `Input` ({@link InputComboboxProps}). The active option is
 *   pointed at by `aria-activedescendant`, so focus and the caret never leave the field.
 *   Omitted, the rendered `<textarea>` carries none of these attributes.
 * - Unlike `Input`, the field keeps its implicit `textbox` role, because HTML allows no role on
 *   a `<textarea>`. It emits the textbox autocomplete pattern: `aria-autocomplete` always, and
 *   `aria-controls` and `aria-activedescendant` only while `expanded`. `onSelect` reports every
 *   caret move and `onKeyDown` lets the consumer drive the list.
 *
 * @see docs/components.md
 */
import React, { useId } from 'react';
import Icon from './Icon';
import type { InputComboboxProps } from './Input';

interface TextareaProps {
  /** Controlled value. */
  value: string;
  /** Called with the new string value on each change. */
  onChange: (value: string) => void;
  /** Placeholder text shown when the field is empty. */
  placeholder?: string;
  /** Disables the field. */
  disabled?: boolean;
  /** Error message; when set, applies danger styling and hides `hint`. */
  error?: string;
  /** Optional label rendered above the field, and tied to it by `id`. */
  label?: string;
  /** Accessible name when no visible `label` is rendered. */
  ariaLabel?: string;
  /**
   * `id`s of further elements that describe the field, such as a live validation
   * summary or a key-contract paragraph. Appended after the field's own hint or
   * error id, never replacing it.
   */
  ariaDescribedBy?: string;
  /** Helper text below the field, shown only when there is no `error`. */
  hint?: string;
  /** Visible row count. Defaults to `4`. */
  rows?: number;
  /** Stretch to fill the container width. Defaults to `true`. */
  fullWidth?: boolean;
  /**
   * Set the field in the monospace token and switch off spell-check,
   * autocomplete, autocapitalise and autocorrect, for code, expressions and
   * identifiers. Defaults to `false`.
   */
  mono?: boolean;
  /** Native spell-check. Defaults to off when `mono`, otherwise the browser default. */
  spellCheck?: boolean;
  /**
   * Turn the field into a combobox owning a listbox the consumer renders.
   * Same contract as `Input`'s; see the module remarks.
   */
  combobox?: InputComboboxProps;
  /** Key handler on the textarea, e.g. arrow keys and Enter driving a suggestion list. */
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  /**
   * Native `select` handler. Fires on every caret move (typing, arrow keys,
   * clicks, drags), so a consumer can track `selectionStart` without polling.
   */
  onSelect?: (e: React.SyntheticEvent<HTMLTextAreaElement>) => void;
  /** Blur handler, e.g. to close a suggestion list when focus leaves. */
  onBlur?: (e: React.FocusEvent<HTMLTextAreaElement>) => void;
  /** Focus handler, e.g. to reopen a suggestion list when the field is re-entered. */
  onFocus?: (e: React.FocusEvent<HTMLTextAreaElement>) => void;
  /** Ref to the underlying `<textarea>`, to read or set the caret, or to refocus. */
  textareaRef?: React.Ref<HTMLTextAreaElement>;
  /** Extra classes merged onto the outer container. */
  className?: string;
}

/** The shared controlled multi-line input. Prefer this over a raw `<textarea>`. */
const Textarea: React.FC<TextareaProps> = ({
  value,
  onChange,
  placeholder,
  disabled = false,
  error,
  label,
  ariaLabel,
  ariaDescribedBy,
  hint,
  rows = 4,
  fullWidth = true,
  mono = false,
  spellCheck,
  combobox,
  onKeyDown,
  onSelect,
  onBlur,
  onFocus,
  textareaRef,
  className = '',
}) => {
  // The label, the hint and the error are all wired to the field by id: a visible
  // label that names nothing is not a label, and a hint the field does not point
  // at is invisible to anyone not looking at the screen.
  const fieldId = useId();
  const hintId = `${fieldId}-hint`;
  const errorId = `${fieldId}-error`;
  const ownDescription = error ? errorId : hint ? hintId : undefined;
  const describedBy = [ownDescription, ariaDescribedBy].filter(Boolean).join(' ') || undefined;

  const textareaClasses = `
    px-3 py-2 text-sm
    ${mono ? 'font-mono' : 'font-primary'}
    border rounded-md
    transition-all duration-(--dur-instant)
    focus:outline-2 focus:outline-offset-2 focus:outline-primary
    disabled:bg-neutral-50 disabled:text-neutral-500 disabled:cursor-not-allowed
    resize-vertical
    ${error ? 'border-danger focus:border-danger' : 'border-neutral-300 focus:border-primary'}
    ${fullWidth ? 'w-full' : ''}
  `
    .trim()
    .replace(/\s+/g, ' ');

  return (
    <div className={`${fullWidth ? 'w-full' : ''} ${className}`}>
      {label && (
        <label htmlFor={fieldId} className="block text-sm font-medium text-neutral-700 mb-2">
          {label}
        </label>
      )}
      <textarea
        ref={textareaRef}
        id={fieldId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onSelect={onSelect}
        onBlur={onBlur}
        onFocus={onFocus}
        placeholder={placeholder}
        disabled={disabled}
        rows={rows}
        className={textareaClasses}
        spellCheck={spellCheck ?? (mono ? false : undefined)}
        {...(mono ? { autoComplete: 'off', autoCapitalize: 'off', autoCorrect: 'off' } : {})}
        aria-label={label ? undefined : ariaLabel}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...(combobox
          ? {
              // No `role="combobox"` and no `aria-expanded`: HTML permits no
              // role on a <textarea> (axe `aria-allowed-role`), and a textbox
              // does not support `aria-expanded`. The textbox autocomplete
              // pattern carries the same information — the owned list and the
              // active option are named only while the list is showing, so
              // `aria-controls` never points at an id that is not rendered.
              'aria-autocomplete': combobox.autocomplete ?? ('list' as const),
              'aria-controls': combobox.expanded ? combobox.listboxId : undefined,
              'aria-activedescendant': combobox.expanded ? combobox.activeOptionId : undefined,
              // The browser's own suggestion popup would sit on top of the
              // listbox this field owns.
              autoComplete: 'off',
            }
          : {})}
      />
      {hint && !error && (
        <p id={hintId} className="mt-1 text-xs text-neutral-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1 text-xs text-danger-text flex items-center gap-1">
          <Icon type="alert" size="xs" />
          {error}
        </p>
      )}
    </div>
  );
};

export default Textarea;
