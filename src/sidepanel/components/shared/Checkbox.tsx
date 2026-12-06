/**
 * @module sidepanel/components/shared/Checkbox
 * @description Controlled checkbox primitive, rendered bare or with a label and description.
 *
 * @remarks
 * - With no `label` it emits a bare styled `<input>` so the caller owns layout, and the caller
 *   supplies `aria-label`. With a `label` it wraps the box in a clickable `<label>` plus optional
 *   helper text.
 * - `appearance="mark"` is the list row's selection mark: the round tick a `ListRow` draws in
 *   Select mode. It is still a native `<input type="checkbox">`, laid over the painted circle at
 *   full size and made transparent, so a screen reader hears a checkbox, Space ticks it, and the
 *   pointer target is the whole circle.
 * - The paint is the circle alone: the row draws the focus ring around the whole card (the thing
 *   a tap ticks), and the row's `selected` frame plus the tick glyph mean the state is never
 *   colour alone. Use `mark` only inside a `ListRow` `selection`.
 *
 * @see docs/components.md
 */
import React from 'react';
import Icon from './Icon';

/**
 * How the box is drawn. `box` is the native square every form uses; `mark` is
 * the round selection mark of a list row in Select mode.
 */
export type CheckboxAppearance = 'box' | 'mark';

interface CheckboxProps {
  /** Controlled checked state. */
  checked: boolean;
  /** Called with the new checked value on toggle. */
  onChange: (checked: boolean) => void;
  /** Visible label. When omitted, pass `aria-label` so the control has an accessible name. */
  label?: React.ReactNode;
  /** Secondary helper text rendered beneath the label. */
  description?: React.ReactNode;
  disabled?: boolean;
  /** Extra classes for the wrapping `<label>` (when labeled) or the `<input>` (when bare). */
  className?: string;
  'aria-label'?: string;
  /** How the box is drawn. Defaults to `box`; see {@link CheckboxAppearance}. */
  appearance?: CheckboxAppearance;
  /** The input's `id`, for a `<label htmlFor>` elsewhere, such as a list row's whole-row target. */
  id?: string;
}

const inputClasses =
  'w-4 h-4 shrink-0 rounded border-neutral-300 text-primary accent-primary ' +
  'focus:outline-2 focus:outline-offset-2 focus:outline-primary ' +
  'cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';

/**
 * The round selection mark. The transparent input sits on top of the glyph so
 * every pointer event and the focus land on a real checkbox; the glyph is
 * `aria-hidden` paint keyed off the input with `peer-checked`.
 */
const SelectionMark: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
  ariaLabel?: string;
  id?: string;
  className: string;
}> = ({ checked, onChange, disabled, ariaLabel, id, className }) => (
  <span className={`relative inline-flex size-4.5 shrink-0 ${className}`.trim()}>
    <input
      type="checkbox"
      id={id}
      checked={checked}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.checked)}
      className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed"
    />
    <span
      aria-hidden="true"
      className={
        'flex size-full items-center justify-center rounded-full text-white ' +
        'ring-[1.5px] ring-neutral-500 ring-inset ' +
        'transition-colors duration-(--dur-instant) ' +
        'peer-checked:bg-primary peer-checked:ring-primary ' +
        'peer-hover:ring-primary peer-checked:peer-hover:bg-primary-dark ' +
        'peer-disabled:opacity-50 ' +
        '[&>svg]:scale-50 [&>svg]:opacity-0 [&>svg]:transition-[opacity,transform] [&>svg]:duration-(--dur-quick) ' +
        'peer-checked:[&>svg]:scale-100 peer-checked:[&>svg]:opacity-100'
      }
    >
      <Icon type="check" size="xs" />
    </span>
  </span>
);

/** Checkbox primitive for feature components. For text fields use `Input`. */
const Checkbox: React.FC<CheckboxProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  className = '',
  'aria-label': ariaLabel,
  appearance = 'box',
  id,
}) => {
  if (appearance === 'mark') {
    return (
      <SelectionMark
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        ariaLabel={ariaLabel}
        id={id}
        className={className}
      />
    );
  }

  const input = (
    <input
      type="checkbox"
      id={id}
      checked={checked}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.checked)}
      className={`${inputClasses}${description ? ' mt-0.5' : ''}${label ? '' : ` ${className}`}`.trim()}
    />
  );

  if (label === undefined) return input;

  return (
    <label
      className={`flex gap-2 ${description ? 'items-start' : 'items-center'} ${
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
      } ${className}`
        .trim()
        .replace(/\s+/g, ' ')}
    >
      {input}
      <span>
        <span className="text-sm text-neutral-700">{label}</span>
        {description && (
          <span className="mt-0.5 block text-xs text-neutral-500">{description}</span>
        )}
      </span>
    </label>
  );
};

export default Checkbox;
