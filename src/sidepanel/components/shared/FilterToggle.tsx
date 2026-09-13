/**
 * @module sidepanel/components/shared/FilterToggle
 * @description The "Filters" toggle button with its active-filter count badge — the
 * control that sits beside a search field and discloses the filter panel below it.
 *
 * A raw `<button>` under the documented `docs/components.md` §3 exception: the
 * primary-light active wash maps onto no shared `Button` variant, and `Button`
 * cannot carry the `aria-pressed` toggle semantics this control needs.
 *
 * The count badge renders only above zero and is `aria-hidden`; the count reaches
 * assistive tech through the `aria-label` (`Filters, 2 applied`), so it is never
 * read as a bare digit appended to the label.
 */
import React from 'react';
import Icon from './Icon';
import StableWidth from './StableWidth';

/** Props for {@link FilterToggle}. */
export interface FilterToggleProps {
  /** Whether the filter panel is currently expanded. Drives the active styling and the state attribute. */
  open: boolean;
  /** Number of filters currently applied. The badge is hidden at 0. */
  activeCount: number;
  /** Toggles the filter panel open/closed. */
  onToggle: () => void;
  /**
   * Vertical scale, named to match the {@link Input} it stands beside: `lg` beside
   * an `Input size="lg"`, `md` beside anything shorter.
   */
  size?: 'md' | 'lg';
  /** Visible label. Defaults to `Filters`. */
  label?: string;
  /**
   * Native tooltip. Defaults to `Toggle filters`. The accessible name is built from
   * {@link FilterToggleProps.label} and the count, not from this.
   */
  title?: string;
  /**
   * `id` of the region this control discloses. Supplying it makes the button a
   * disclosure (`aria-expanded` + `aria-controls`) instead of a toggle button
   * reporting `aria-pressed`. A rung whose panel has no stable id keeps the toggle
   * semantics.
   */
  controls?: string;
}

const PADDING: Record<'md' | 'lg', string> = {
  md: 'px-4 py-2',
  lg: 'px-4 py-3',
};

/**
 * The Filters toggle button. The active wash is driven by `open || activeCount > 0`,
 * so a collapsed panel with filters still applied stays visible as a state.
 *
 * @example
 * ```tsx
 * <div className="flex gap-2">
 *   <SearchBar … />
 *   <FilterToggle open={showFilters} activeCount={2} onToggle={toggle} size="lg" />
 * </div>
 * ```
 */
const FilterToggle: React.FC<FilterToggleProps> = ({
  open,
  activeCount,
  onToggle,
  size = 'md',
  label = 'Filters',
  title = 'Toggle filters',
  controls,
}) => (
  <button
    type="button"
    onClick={onToggle}
    aria-pressed={controls ? undefined : open}
    aria-expanded={controls ? open : undefined}
    aria-controls={controls}
    aria-label={activeCount > 0 ? `${label}, ${activeCount} applied` : label}
    className={`press flex shrink-0 items-center gap-(--sp-inline) rounded-md border text-sm font-medium ${
      PADDING[size]
    } ${
      open || activeCount > 0
        ? 'bg-primary-light border-primary text-primary-text'
        : 'bg-white border-neutral-200 text-neutral-700 hover:border-neutral-400'
    }`}
    title={title}
  >
    <Icon type="filter" size="sm" />
    {label}
    {/* The badge's slot is held open from first render and the button is `shrink-0`:
        otherwise applying a filter widens this button and shrinks the `flex-1` search
        field beside it under a typing user (D-053f). */}
    <StableWidth
      reserve={
        <span className="min-w-[20px] px-1.5 py-0.5 text-xs font-bold">
          {Math.max(activeCount, 1)}
        </span>
      }
      align="center"
    >
      {activeCount > 0 && (
        <span
          aria-hidden="true"
          className="min-w-[20px] rounded-full bg-primary px-1.5 py-0.5 text-center text-xs font-bold tabular-nums text-white"
        >
          {activeCount}
        </span>
      )}
    </StableWidth>
  </button>
);

export default FilterToggle;
