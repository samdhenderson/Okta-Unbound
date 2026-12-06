/**
 * @module sidepanel/components/shared/Select
 * @description A controlled native `<select>` dropdown built from an options array, with a
 * label and an error state. Use it over a raw `<select>`; for free text use `Input`.
 *
 * @remarks
 * - `onChange` receives the chosen option value, not the event.
 * - The browser's own arrow is turned off (`appearance-none`) and replaced with the registry's
 *   `chevron-down`, inset from the border. Chrome draws its native arrow flush against the
 *   padding, and the native box does not follow the padding the way an `<input>` does.
 * - Turning the native arrow off is what lets {@link SelectProps.size} use the same scale as
 *   `Input`'s, so a `Select` and an `Input` of one size are the same height side by side.
 *
 * @see docs/components.md
 */
import React from 'react';
import Icon from './Icon';
import type { InputSize } from './Input';

/** A single `<option>`: `value` is the submitted value, `label` the visible text. */
interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  /** Controlled selected value. */
  value: string;
  /** Called with the newly selected option value. */
  onChange: (value: string) => void;
  /** Options to render. */
  options: SelectOption[];
  /** Optional label rendered above the control. */
  label?: string;
  /** Accessible name for the control when no visible `label` is rendered (e.g. an inline selector). */
  ariaLabel?: string;
  /** Error message; when set, applies danger styling and shows the message below. */
  error?: string;
  disabled?: boolean;
  /** Stretch to fill the container width. Defaults to `true`. */
  fullWidth?: boolean;
  /**
   * Control height, on `Input`'s scale (sm 30px, md 38px, lg 46px), so a `Select`
   * beside an `Input` of the same size lines up. Defaults to `md`.
   */
  size?: InputSize;
  className?: string;
}

/**
 * Padding and type per size. The vertical padding and text size match `Input`'s
 * `sizeClasses`; the right padding is wider, to leave room for the caret.
 */
const sizeClasses: Record<InputSize, string> = {
  sm: 'pl-3 pr-8 py-1.5 text-xs',
  md: 'pl-3 pr-9 py-2 text-sm',
  lg: 'pl-4 pr-10 py-3 text-sm',
};

/** The caret's inset from the right border, per control size. */
const caretClasses: Record<InputSize, string> = {
  sm: 'right-2.5',
  md: 'right-3',
  lg: 'right-4',
};

/** The caret glyph per control size: 12px on the compact control, 16px otherwise. */
const caretSize: Record<InputSize, 'xs' | 'sm'> = { sm: 'xs', md: 'sm', lg: 'sm' };

/** The shared controlled dropdown. Prefer this over a hand-rolled `<select>`. */
const Select: React.FC<SelectProps> = ({
  value,
  onChange,
  options,
  label,
  ariaLabel,
  error,
  disabled = false,
  fullWidth = true,
  size = 'md',
  className = '',
}) => {
  // Associate the visible label with the control so it is an accessible name.
  const selectId = React.useId();
  const selectClasses = `
    peer block appearance-none
    ${sizeClasses[size]}
    border rounded-md
    transition-all duration-(--dur-instant)
    focus:outline-2 focus:outline-offset-2 focus:outline-primary
    disabled:bg-neutral-50 disabled:text-neutral-500 disabled:cursor-not-allowed
    bg-white
    ${error ? 'border-danger focus:border-danger' : 'border-neutral-300 focus:border-primary'}
    ${fullWidth ? 'w-full' : ''}
  `
    .trim()
    .replace(/\s+/g, ' ');

  return (
    <div className={`${fullWidth ? 'w-full' : ''} ${className}`}>
      {label && (
        <label htmlFor={selectId} className="block text-sm font-medium text-neutral-700 mb-2">
          {label}
        </label>
      )}
      <div className={`relative ${fullWidth ? 'w-full' : 'w-fit'}`}>
        <select
          id={selectId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          aria-label={ariaLabel}
          className={selectClasses}
          style={{ fontFamily: 'var(--font-primary)' }}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <Icon
          type="chevron-down"
          size={caretSize[size]}
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${caretClasses[size]} text-neutral-600 peer-disabled:text-neutral-400`}
        />
      </div>
      {error && (
        <p className="mt-1 text-xs text-red-600 flex items-center gap-1">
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

export default Select;
