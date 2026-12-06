/**
 * @module sidepanel/components/shared/FilterPill
 * @description Small toggle pill for filter panels: solid primary when active, outlined when not.
 *
 * @remarks
 * - A two-state toggle button that reflects its state as `aria-pressed`. For icon-only buttons
 *   use `IconButton`; for text CTAs use `Button`.
 * - There are two ways of standing a pill down, and they are not interchangeable. `disabled` is
 *   the native attribute: dimmed, click-proof, and out of the tab order. Use it only when the
 *   pill's own label already says why it cannot be used (`Conflicts (0)`).
 * - `unavailableReason` is for a pill whose label does not carry the reason. It renders
 *   `aria-disabled` instead, so the pill keeps its place in the tab order, and wires the reason to
 *   it as an accessible description. A keyboard user tabs onto it and hears "Used by rules,
 *   toggle button, unavailable" followed by the sentence. Activation is suppressed in the
 *   handler, because `aria-disabled` does not stop a click the way the native attribute does.
 * - Carries the shared `.press` class plus `active:brightness-90` for a third, darker background
 *   step beyond hover, and a focus ring matching `Button`/`IconButton`. Active and inactive both
 *   carry a 1px border, so a pill keeps one height (30px, an `sm` `Input`'s) whichever state it is
 *   in.
 *
 * @see docs/components.md
 */
import React, { useId } from 'react';

interface FilterPillProps {
  /** Toggle state; when true the pill is filled and `aria-pressed` is set. */
  active: boolean;
  onClick: () => void;
  /** Pill label content. */
  children: React.ReactNode;
  title?: string;
  /**
   * When true the pill is dimmed and natively `disabled`: click-proof and
   * skipped by Tab. Only for a pill that explains itself, since nothing a
   * native-disabled control carries is reachable by keyboard. When there is a
   * reason to state, use {@link FilterPillProps.unavailableReason} instead.
   */
  disabled?: boolean;
  /**
   * Why this pill cannot be used, as one plain sentence. Present means the pill
   * stands down: dimmed, `aria-disabled`, activation suppressed. It stays
   * focusable, with this sentence as its accessible description. Absent means the
   * pill is operable.
   */
  unavailableReason?: string;
  /** Optional custom classes for the inactive state (e.g. semantic colors). */
  inactiveClassName?: string;
}

/** A small pill/toggle used inside filter panels. Reflects its state as `aria-pressed`. */
const FilterPill: React.FC<FilterPillProps> = ({
  active,
  onClick,
  children,
  title,
  disabled = false,
  unavailableReason,
  inactiveClassName = 'bg-neutral-50 text-neutral-700 border border-neutral-200 hover:border-neutral-400',
}) => {
  const reasonId = useId();
  const unavailable = unavailableReason !== undefined;

  return (
    <>
      <button
        type="button"
        // `aria-disabled` leaves the click alive, so the stand-down is enforced here.
        onClick={unavailable ? undefined : onClick}
        title={title}
        aria-pressed={active}
        disabled={disabled}
        aria-disabled={unavailable || undefined}
        aria-describedby={unavailable ? reasonId : undefined}
        className={`px-2.5 py-1.5 rounded-md text-xs font-medium press active:brightness-90 focus:outline-2 focus:outline-offset-2 focus:outline-primary disabled:opacity-50 disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:cursor-not-allowed ${
          active ? 'bg-primary text-white border border-primary' : inactiveClassName
        }`}
      >
        {children}
      </button>
      {unavailable && (
        <span id={reasonId} className="sr-only">
          {unavailableReason}
        </span>
      )}
    </>
  );
};

export default FilterPill;
