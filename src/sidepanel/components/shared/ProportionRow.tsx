/**
 * @module sidepanel/components/shared/ProportionRow
 * @description A full-width row whose background is a bar filled to a percentage. Use it for
 * one value of a distribution; the caller supplies the label and figures drawn over the bar.
 *
 * @remarks
 * - A raw `<button>`: the fill sits under the content, which no `Button` variant or `ListRow`
 *   slot can hold. Without `onClick` the button is `disabled`, so the row is inert.
 * - Pass `pressed` only for a row that toggles. A row that navigates omits it and names its
 *   destination through `ariaLabel`.
 *
 * @see docs/components.md
 */
import React from 'react';

/** The narrowest fill drawn, so a value under this share still shows a sliver. */
const MIN_FILL_PCT = 1.5;

export interface ProportionRowProps {
  /**
   * Share of the whole, 0 to 100. The fill is never drawn narrower than 1.5%. `null` draws no
   * fill: the share is not known yet, and an unknown share is not a small one.
   */
  pct: number | null;
  /** Foreground content, laid out as a row with its ends pushed apart. */
  children: React.ReactNode;
  /** Paints the row as selected: a ring, a wash and a stronger fill. */
  active?: boolean;
  /** Omit for a row that does nothing; it then renders `disabled`. */
  onClick?: () => void;
  /** The toggle state reported as `aria-pressed`. Omit for a row that is not a toggle. */
  pressed?: boolean;
  /** Replaces the accessible name the content would give. */
  ariaLabel?: string;
}

const BASE_CLASSES =
  'press-subtle relative w-full text-left rounded-md px-2.5 py-1.5 transition-colors duration-(--dur-instant)';

const ProportionRow: React.FC<ProportionRowProps> = ({
  pct,
  children,
  active = false,
  onClick,
  pressed,
  ariaLabel,
}) => {
  const clickable = !!onClick;
  const className = [
    BASE_CLASSES,
    clickable ? 'cursor-pointer hover:bg-neutral-50' : 'cursor-default',
    active ? 'ring-1 ring-primary bg-primary-light/40' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      disabled={!clickable}
      onClick={onClick}
      className={className}
      aria-pressed={pressed}
      aria-label={ariaLabel}
    >
      {pct !== null && (
        <div className="absolute inset-y-0 left-0 w-full rounded-md bg-neutral-100" />
      )}
      {pct !== null && (
        <div
          className={`absolute inset-y-0 left-0 rounded-md ${active ? 'bg-primary-highlight' : 'bg-primary-light'}`}
          style={{ width: `${Math.max(pct, MIN_FILL_PCT)}%` }}
        />
      )}
      <div className="relative flex items-center justify-between gap-3">{children}</div>
    </button>
  );
};

export default ProportionRow;
