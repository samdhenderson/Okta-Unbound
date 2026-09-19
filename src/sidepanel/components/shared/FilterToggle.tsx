/**
 * @module sidepanel/components/shared/FilterToggle
 * @description The filter toggle button with its active-filter count badge — the
 * control that sits beside a search field and discloses the filter panel below it.
 *
 * A raw `<button>` under the documented `docs/components.md` §3 exception: the
 * primary-light active wash maps onto no shared `Button` variant, and `Button`
 * cannot carry the `aria-pressed` toggle semantics this control needs.
 *
 * **Icon-only by decision.** The funnel glyph already says "filters", so the word
 * beside it was a second copy of the same fact — and at 360px it spent the width
 * the `flex-1` search field next to it needs. The label survives as the accessible
 * name only.
 *
 * **The box is a fixed square, and the badge sits inside it.** The square is sized
 * from the `Input` it stands beside, so the two line up exactly — 38px against an
 * `Input size="md"`, 46px against `lg`, the heights `Input`'s own size map records.
 * The badge is positioned in the corner rather than laid out in a column beside the
 * glyph: a column has to be *reserved* at zero to stop an applied filter widening
 * the button and shrinking the field beside it (D-053f), and that reserved column
 * both stretched the box into a rectangle and pushed the glyph off its centre. A
 * fixed square cannot change width at all, so it guards D-053f by construction and
 * leaves the glyph centred in every state.
 *
 * **State is never carried by the wash alone.** `aria-pressed`/`aria-expanded`
 * report open/closed to assistive tech (the `controls` prop picks which), and the
 * native `title` names the action the press performs — `Show filters` when
 * collapsed, `Hide filters` when expanded — so a sighted reader who cannot read the
 * wash still gets the state in words on hover.
 *
 * The count badge renders only above zero and is `aria-hidden`; the count reaches
 * assistive tech through the `aria-label` (`Filters, 2 applied`), so it is never
 * read as a bare digit appended to the label.
 */
import React from 'react';
import Icon from './Icon';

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
  /**
   * Accessible name for the control. Defaults to `Filters`. **Not rendered as
   * visible text** — the control is icon-only, and this name (plus the count, as
   * `Filters, 2 applied`) is what assistive tech announces.
   */
  label?: string;
  /**
   * Native tooltip. Defaults to the state-bearing `Show filters` / `Hide filters`,
   * chosen from {@link FilterToggleProps.open}. Pass a string to override both. The
   * accessible name is built from {@link FilterToggleProps.label} and the count, not
   * from this.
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

/**
 * A fixed square per size, not padding around a glyph. The numbers are the
 * rendered heights `Input`'s own `sizeClasses` map records for the field this
 * control stands beside (`md` 38px, `lg` 46px), so the pair lines up top and
 * bottom — and because the box cannot change width, an applied filter can never
 * widen it into the `flex-1` field next to it.
 */
const BOX: Record<'md' | 'lg', string> = {
  md: 'size-[38px]',
  lg: 'size-[46px]',
};

/** The glyph steps with the box, so the square reads as filled rather than sparse. */
const GLYPH: Record<'md' | 'lg', 'sm' | 'md'> = {
  md: 'sm',
  lg: 'md',
};

/**
 * The filter toggle button. The active wash is driven by `open || activeCount > 0`,
 * so a collapsed panel with filters still applied stays visible as a state — which
 * matters more now that no word accompanies the glyph.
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
  title,
  controls,
}) => (
  <button
    type="button"
    onClick={onToggle}
    aria-pressed={controls ? undefined : open}
    aria-expanded={controls ? open : undefined}
    aria-controls={controls}
    aria-label={activeCount > 0 ? `${label}, ${activeCount} applied` : label}
    className={`press relative flex shrink-0 items-center justify-center rounded-md border text-sm font-medium ${
      BOX[size]
    } ${
      open || activeCount > 0
        ? 'bg-primary-light border-primary text-primary-text'
        : 'bg-white border-neutral-200 text-neutral-700 hover:border-neutral-400'
    }`}
    title={title ?? (open ? 'Hide filters' : 'Show filters')}
  >
    <Icon type="filter" size={GLYPH[size]} />
    {/* A pip on the corner rather than a column beside the glyph: out of flow, it
        cannot widen the button when a filter is applied (D-053f) and cannot pull the
        glyph off centre, so no width needs reserving at zero. It sits half outside
        the box — the square is only 38px at `md`, and a badge inside that corner
        crowds the funnel it is meant to annotate — with a white ring so it reads as
        applied to the control rather than as part of it. `aria-hidden`: the count
        reaches assistive tech through `aria-label`. */}
    {activeCount > 0 && (
      <span
        aria-hidden="true"
        className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-primary px-1 text-center text-xs font-bold leading-[18px] tabular-nums text-white ring-1 ring-white"
      >
        {activeCount}
      </span>
    )}
  </button>
);

export default FilterToggle;
