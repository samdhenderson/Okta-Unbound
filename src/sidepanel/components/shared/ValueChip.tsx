/**
 * @module sidepanel/components/shared/ValueChip
 * @description The inline value token of the rule builder's sentence rows (an attribute, a
 * function step, an empty slot, or a fragment kept as written), which opens a `Popover` when
 * pressed.
 *
 * @remarks
 * - It is a real `<button>` rendered here, the way `TextLink` and `FilterPill` render theirs:
 *   the chip is the primitive. `Button` cannot carry it, because `Button` centres its content,
 *   sets the heading face and a 24px-minimum height scale, and has no ref or `aria-haspopup`.
 *   Feature code renders `ValueChip`, never a raw button styled like one.
 * - The label is tenant-authored (an attribute name, a literal) and untrusted, so it renders as
 *   React text only.
 * - An attribute name is never truncated. A long one breaks onto a second line instead, because
 *   a clipped `user.depa…` names nothing. A long label also carries a `title`.
 *
 * @see docs/rule-builder.md
 */
import React from 'react';

/**
 * `attribute` a mono chip on `neutral-100` (`user.department`, `appuser.roles`; the
 * source prefix stays); `step` a white chip with a leading ▸ that tucks under
 * the chip before it ("▸ lower case"); `empty` a dashed `primary-text` slot
 * ("Choose an attribute"); `raw` a dashed mono chip for a fragment kept as written.
 */
export type ValueChipVariant = 'attribute' | 'step' | 'empty' | 'raw';

/** `warning` repaints the surface for an attribute the org's schema does not have. */
export type ValueChipTone = 'warning';

/** Props for {@link ValueChip}. */
export interface ValueChipProps {
  /** Which kind of value the chip holds. */
  variant: ValueChipVariant;
  /** The visible text. Untrusted; rendered as text, never truncated. */
  label: string;
  /** Surface override: `warning` for an unknown attribute. Omit for the variant's own. */
  tone?: ValueChipTone;
  /** Open the chip's popover. */
  onClick: () => void;
  /** Whether the chip's popover is open; reflected as `aria-expanded`. */
  expanded?: boolean;
  /** Kind of popup the chip opens; reflected as `aria-haspopup`. `Popover` is a `dialog`. */
  hasPopup?: 'dialog' | 'listbox' | 'menu';
  /** The popover's DOM id; reflected as `aria-controls`. Pass it only while the popover is open. */
  controls?: string;
  /**
   * Overrides the accessible name, when the visible text alone does not say what
   * pressing does ("Change attribute user.department"). Must contain the visible label.
   */
  ariaLabel?: string;
  /**
   * Native tooltip. Defaults to the label when it is longer than
   * {@link LONG_LABEL} characters, and to nothing otherwise.
   */
  title?: string;
  /** Ref to the button; the popover's `returnFocusTo`. */
  ref?: React.Ref<HTMLButtonElement>;
}

/** Above this many characters a label also gets a `title`. */
const LONG_LABEL = 32;

/** Type face and border style: what kind of value this is. */
const variantClasses: Record<ValueChipVariant, string> = {
  attribute: 'font-mono text-neutral-900',
  step: '-ml-1 text-neutral-900',
  empty: 'border-dashed text-primary-text',
  raw: 'border-dashed font-mono text-neutral-700',
};

/** Fill and border colour per variant, replaced wholesale by a tone. */
const surfaceClasses: Record<ValueChipVariant, string> = {
  attribute: 'bg-neutral-100 border-neutral-200 hover:border-neutral-400',
  step: 'bg-white border-neutral-200 hover:border-neutral-400',
  empty: 'bg-white border-neutral-300 hover:border-primary',
  raw: 'bg-white border-neutral-300 hover:border-neutral-400',
};

const toneClasses: Record<ValueChipTone, string> = {
  warning: 'bg-warning-light border-warning hover:border-warning-text',
};

const baseClasses =
  'inline-block max-w-full rounded-sm border px-2 py-1 text-left text-xs wrap-anywhere ' +
  'cursor-pointer transition-colors duration-(--dur-instant) ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/**
 * An inline value token that opens a popover.
 *
 * @example
 * ```tsx
 * <ValueChip ref={chipRef} variant="attribute" label="appuser.roles"
 *   expanded={open} hasPopup="dialog" controls={open ? popoverId : undefined}
 *   onClick={() => setOpen((o) => !o)} />
 * <ValueChip variant="step" label="lower case" onClick={openStep} />
 * ```
 */
const ValueChip: React.FC<ValueChipProps> = ({
  variant,
  label,
  tone,
  onClick,
  expanded,
  hasPopup,
  controls,
  ariaLabel,
  title,
  ref,
}) => {
  const surface = tone ? toneClasses[tone] : surfaceClasses[variant];
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      aria-haspopup={hasPopup}
      aria-controls={controls}
      aria-label={ariaLabel}
      title={title ?? (label.length > LONG_LABEL ? label : undefined)}
      className={`${baseClasses} ${variantClasses[variant]} ${surface}`}
    >
      {variant === 'step' && (
        <span aria-hidden="true" className="mr-1 text-neutral-600">
          ▸
        </span>
      )}
      {label}
    </button>
  );
};

export default ValueChip;
