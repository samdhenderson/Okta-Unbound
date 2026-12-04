/**
 * @module sidepanel/components/shared/Input
 * @description Controlled single-line text field with optional label, hint, size scale, leading/trailing adornments, and error state.
 *
 * `onChange` receives the string value (not the event). When `error` is set the
 * field turns red and the error message replaces the hint. Three sizes
 * (`sm | md | lg`) and two in-field slots — `icon` (leading glyph) and `trailing`
 * (clear button, spinner) — whose reserved padding scales with `size`, so a
 * search composite never has to re-declare the field's class string. Use over a
 * raw `<input>`; for multi-line use `Textarea`, for choices use `Select`.
 *
 * `type="search"` suppresses the native WebKit cancel-button only when
 * `trailingInteractive` is set, so a field whose `trailing` is decorative (a
 * spinner) keeps the native × as its only clear affordance.
 *
 * **Combobox mode.** Passing {@link InputProps.combobox} turns the field into a
 * `role="combobox"` that owns a listbox the consumer renders beneath it. Omitted,
 * the rendered `<input>` is byte-identical to what it has always been, so the
 * mode costs the ~20 existing consumers nothing.
 *
 * It exists because the old ⌘K palette picked roving focus over combobox ARIA and
 * wrote down why: bending a shared primitive with four loose ARIA props for one
 * consumer is the wrong trade, *revisit if a second consumer wants the shape*.
 * The API Explorer's path field is that consumer, and it is a different shape
 * rather than a second instance of the same one — activating a suggestion there
 * **edits the text and the reader keeps typing**, and the suggester's whole input
 * is `selectionStart`. Roving focus moves real DOM focus out of the field on
 * every arrow press, which destroys the caret the suggestions are derived from.
 * `aria-activedescendant` is the only model where focus never leaves.
 *
 * The launchpad makes the palette's call in its own way: its items are menu items
 * the menu focuses, and in search mode the caret stays put while a highlight
 * moves, because activating a row there navigates and closes.
 */
import React from 'react';

/**
 * Field height/type scale — `sm` ≈ 30px, `md` ≈ 38px (the default), `lg` ≈ 46px
 * (the taller field a search bar uses as a view's primary control).
 */
export type InputSize = 'sm' | 'md' | 'lg';

/**
 * Combobox wiring, supplied as one object rather than four loose props.
 *
 * One object because the four members are co-required — an `aria-expanded` with
 * no `aria-controls` target describes a control that expands into nothing — and
 * because `combobox` then reads as a *mode* the field is in rather than as four
 * attributes someone can half-apply.
 */
export interface InputComboboxProps {
  /** Whether the listbox is showing. */
  expanded: boolean;
  /** `id` of the `role="listbox"` this field owns. The consumer renders it. */
  listboxId: string;
  /**
   * `id` of the currently active option, or `undefined` when none is.
   *
   * This is what keeps focus in the field: the active option is *pointed at*,
   * never focused, so the caret and the text selection survive arrow keys.
   */
  activeOptionId?: string;
  /** How much the field autocompletes. Defaults to `'list'`. */
  autocomplete?: 'list' | 'none';
}

interface InputProps {
  /** Controlled value. */
  value: string;
  /** Called with the new string value on each change. */
  onChange: (value: string) => void;
  /**
   * Turn the field into a combobox owning a listbox the consumer renders.
   * Omitted — the overwhelmingly common case — the `<input>` renders exactly as
   * it did before the mode existed. See the module header.
   */
  combobox?: InputComboboxProps;
  placeholder?: string;
  /** Native input type. Defaults to `text`. */
  type?: 'text' | 'email' | 'password' | 'number' | 'search' | 'date' | 'datetime-local';
  disabled?: boolean;
  /** Error message; when set, applies danger styling and hides `hint`. */
  error?: string;
  /** Optional field label rendered above the input. */
  label?: string;
  /**
   * Accessible name for a field that renders no visible `label` — an inline
   * field, a search bar, a toolbar filter.
   *
   * A `label` is enough on its own: it renders a `<label htmlFor>` bound to the
   * input, so the visible text *is* the accessible name and
   * `getByLabelText(label)` finds the control. Reach for `ariaLabel` only in
   * `label`'s absence — supplying both makes `aria-label` win, and the name read
   * aloud can then drift from the text on screen.
   */
  ariaLabel?: string;
  /** Helper text below the input, shown only when there is no `error`. */
  hint?: string;
  /** Stretch to fill the container width. Defaults to `true`. */
  fullWidth?: boolean;
  /** Field height/type scale. Defaults to `md`. */
  size?: InputSize;
  /** Optional leading icon rendered inside the field; left padding is reserved automatically. */
  icon?: React.ReactNode;
  /**
   * Optional node rendered inside the field at its trailing edge — a clear
   * `IconButton`, a `LoadingSpinner`, a unit suffix. Right padding is reserved
   * automatically (scaled to `size`) so long values never run underneath it.
   * Combines with `icon`.
   */
  trailing?: React.ReactNode;
  /**
   * Set when `trailing` holds something the user clicks. By default the slot is
   * `pointer-events-none` so a decorative adornment can't swallow clicks aimed
   * at the field. Also the signal that suppresses the native `type="search"`
   * cancel-button.
   */
  trailingInteractive?: boolean;
  className?: string;
  /** Focus the input on mount. */
  autoFocus?: boolean;
  /** Key handler on the input (e.g. Enter to submit, Escape to cancel). */
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  /**
   * Blur handler, for a field that commits when focus leaves it — an inline
   * rename that swaps back to a label rather than waiting for a Save.
   */
  onBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
  /** Focus handler, for a combobox that reopens its list when the field is re-entered. */
  onFocus?: (e: React.FocusEvent<HTMLInputElement>) => void;
  /**
   * Native `select` handler. Fires on every caret move — arrow keys, clicks,
   * drags — which is how a consumer learns the caret moved without polling it.
   * One handler instead of `onClick` + `onKeyUp` + `onMouseUp`.
   */
  onSelect?: (e: React.SyntheticEvent<HTMLInputElement>) => void;
  /** Ref to the underlying `<input>` (e.g. to refocus after clearing). */
  inputRef?: React.Ref<HTMLInputElement>;
}

/**
 * Padding and type scale per size. `sm` mirrors `Button`'s `sm` so a compact
 * field and a compact button line up in the same toolbar row.
 */
const sizeClasses: Record<InputSize, string> = {
  sm: 'px-3 py-1.5 text-xs', // 30px
  md: 'px-3 py-2 text-sm', // 38px
  lg: 'px-4 py-3 text-sm', // 46px
};

/** Horizontal inset of the adornment wrappers; tracks each size's own padding. */
const leadingInsetClasses: Record<InputSize, string> = {
  sm: 'left-3',
  md: 'left-3',
  lg: 'left-4',
};

/** Mirror of {@link leadingInsetClasses} for the trailing slot. */
const trailingInsetClasses: Record<InputSize, string> = {
  sm: 'right-3',
  md: 'right-3',
  lg: 'right-4',
};

/** Left padding reserved for `icon`: inset + a 16px glyph + a 8–12px gap. */
const leadingPaddingClasses: Record<InputSize, string> = {
  sm: 'pl-9',
  md: 'pl-10',
  lg: 'pl-11',
};

/**
 * Right padding reserved for `trailing` — one step wider than the leading
 * reservation, keeping ≥4px of clearance for a 28px `IconButton size="md"`.
 */
const trailingPaddingClasses: Record<InputSize, string> = {
  sm: 'pr-10',
  md: 'pr-11',
  lg: 'pr-12',
};

/** The shared controlled text input. Prefer this over a hand-rolled `<input>`. */
const Input: React.FC<InputProps> = ({
  value,
  onChange,
  placeholder,
  type = 'text',
  disabled = false,
  error,
  label,
  ariaLabel,
  hint,
  fullWidth = true,
  size = 'md',
  icon,
  trailing,
  trailingInteractive = false,
  className = '',
  autoFocus = false,
  onKeyDown,
  onBlur,
  onFocus,
  onSelect,
  combobox,
  inputRef,
}) => {
  // A rendered <label> with no `htmlFor` names nothing: the field is unlabelled
  // to assistive technology and to `getByLabelText`. The id is generated here
  // because the caller does not supply one.
  const generatedId = React.useId();
  const inputId = `${generatedId}-input`;
  const hintId = `${generatedId}-hint`;
  const errorId = `${generatedId}-error`;
  const describedBy = error ? errorId : hint ? hintId : undefined;

  const inputClasses = `
    ${sizeClasses[size]}
    border rounded-md bg-white
    transition-all duration-(--dur-instant)
    focus:outline-2 focus:outline-offset-2 focus:outline-primary
    disabled:bg-neutral-50 disabled:text-neutral-500 disabled:cursor-not-allowed
    ${error ? 'border-danger focus:border-danger' : 'border-neutral-300 focus:border-primary'}
    ${icon ? leadingPaddingClasses[size] : ''}
    ${trailing ? trailingPaddingClasses[size] : ''}
    ${fullWidth ? 'w-full' : ''}
    ${type === 'search' && trailingInteractive ? '[&::-webkit-search-cancel-button]:appearance-none' : ''}
  `
    .trim()
    .replace(/\s+/g, ' ');

  // The trailing node sits outside the <input>, so it never affects focus; only
  // its pointer events can steal from the field, and those are opt-in.
  const trailingClasses = `
    absolute ${trailingInsetClasses[size]} top-1/2 -translate-y-1/2
    flex items-center text-neutral-400
    ${trailingInteractive ? '' : 'pointer-events-none'}
  `
    .trim()
    .replace(/\s+/g, ' ');

  return (
    <div className={`${fullWidth ? 'w-full' : ''} ${className}`}>
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-neutral-700 mb-2">
          {label}
        </label>
      )}
      <div className="relative">
        {icon && (
          // The icon overlays the field, so without `pointer-events-none` a click
          // on the glyph misses the input, and without `aria-hidden` a screen
          // reader announces a decorative shape between the label and the control.
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute ${leadingInsetClasses[size]} top-1/2 -translate-y-1/2 text-neutral-400`}
          >
            {icon}
          </div>
        )}
        <input
          ref={inputRef}
          id={inputId}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
          onFocus={onFocus}
          onSelect={onSelect}
          aria-label={ariaLabel}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          {...(combobox
            ? {
                role: 'combobox' as const,
                'aria-expanded': combobox.expanded,
                'aria-controls': combobox.listboxId,
                'aria-activedescendant': combobox.activeOptionId,
                'aria-autocomplete': combobox.autocomplete ?? ('list' as const),
                // The browser's own suggestion popup would sit on top of the
                // listbox this field owns.
                autoComplete: 'off',
              }
            : {})}
          placeholder={placeholder}
          disabled={disabled}
          autoFocus={autoFocus}
          className={inputClasses}
          style={{ fontFamily: 'var(--font-primary)' }}
        />
        {trailing && <div className={trailingClasses}>{trailing}</div>}
      </div>
      {hint && !error && (
        <p id={hintId} className="mt-1 text-xs text-neutral-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1 text-xs text-red-600 flex items-center gap-1">
          <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
            <path
              fillRule="evenodd"
              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
              clipRule="evenodd"
            />
          </svg>
          {error}
        </p>
      )}
    </div>
  );
};

export default Input;
