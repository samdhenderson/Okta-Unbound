/**
 * @module sidepanel/components/shared/ListCountRow
 * @description The control line above a selectable list: the numbers as prose, and the
 * two controls that move the selection, on the same row.
 *
 * `ListCountLine` writes the numbers; this row is where `Select all` and
 * `Deselect all` stand beside them. Putting them here rather than in
 * `ActionBar`'s selection register puts the control next to the figure it acts
 * on, and keeps the verb strip for verbs.
 *
 * Three properties are the whole design:
 *
 * - **The labels carry no counts.** {@link ListCountLine} already states how
 *   much is on screen and how much is ticked, and it states them once. A number
 *   printed twice is a number that can disagree with itself, so the boundary a
 *   control is standing on travels in its `title` — which, on an element with
 *   text content, is the accessible *description* and not the name
 *   (`docs/action-bars.md`).
 * - **`Deselect all` is declared first.** Where the set of controls varies with
 *   the selection size, the leading position must hold a control whose worst
 *   outcome is another click (`docs/action-bars.md`). `Deselect all` appears the
 *   moment anything is ticked and takes that position; `Select all` follows it.
 *   Because the cluster is trailing, the arrival grows it leftward, so
 *   `Select all` does not move under the pointer that just ticked a row.
 * - **`Select all` is disabled at its boundary, never omitted.** It is
 *   furniture, not a verb: a control that vanished when everything was taken
 *   would hand its position to whatever came next. Disabled here means
 *   `aria-disabled` via `Button`'s `unavailableReason`, so it stays in the tab
 *   order and its title is announced as the reason. Passing `selection` at all
 *   costs the row its full height immediately, so nothing grows on the first
 *   tick.
 * - **The boundary is stated, never inferred from two counts.** The rung passes
 *   a {@link SelectAllBoundary}, because `selected` counts the whole basket
 *   partition for that entity kind — including rows ticked on another screen —
 *   while what `Select all` would take is scoped to the current search and
 *   filters. Those two numbers count different populations, so their equality
 *   is not evidence of set equality: filter to one app while a *different*
 *   single app is ticked and the arithmetic reads "all taken", disabling a
 *   control whose own title promises a replacement it would in fact perform.
 *   Only the rung holds the set comparison, so only the rung may state it
 *   (`docs/claims.md` — evidence lives in the type).
 *
 * `flex-wrap-reverse` is the layout mechanism, and it is measured rather than
 * guessed: the cluster sits beside the count when the row is wide enough and
 * wraps to a line **above** it when it is not — cross-start is the bottom edge
 * under `wrap-reverse`, so the first line stays at the bottom and overflow
 * stacks upward. `ml-auto` keeps the cluster trailing in both states. No
 * breakpoint and no container query is involved; the panel root is the viewport
 * (see the house note in `src/sidepanel/tailwind.css`).
 */
import React from 'react';
import Button from './Button';
import ListCountLine, { type ListCountLineProps } from './ListCountLine';

/**
 * Which boundary `Select all` is standing on — the three-valued fact that drives
 * its disabled state.
 *
 * A reason code rather than arithmetic over two counts, because the two counts
 * available here describe different populations (see
 * {@link ListCountRowSelection.boundary}). The rung holds the set comparison and
 * states its result; this row renders it.
 *
 * - `available` — there are rows the click would take that are not already
 *   taken, so the control is live.
 * - `all-taken` — every selectable row is already in the basket, so the click
 *   would change nothing.
 * - `none-selectable` — nothing is selectable at all, so there is nothing to
 *   take.
 */
export type SelectAllBoundary = 'available' | 'all-taken' | 'none-selectable';

/**
 * The selection controls, and everything this row needs to render them.
 *
 * The two `title` strings belong to the **caller**: each rung names its own noun
 * and its own boundary ("every group matching the current filters", "every
 * policy in this org"), so this component never composes them out of fragments
 * it would have to guess the grammar of.
 */
export interface ListCountRowSelection {
  /**
   * Which boundary `Select all` stands on, and the only thing its disabled state
   * reads.
   *
   * Stated by the rung, never inferred here from two counts that count
   * different populations: `selected` is basket-wide — it includes rows ticked
   * under a different search, on another screen — while the selectable rows are
   * whatever the current filter matched. A partition the same size as the filter
   * result is therefore not evidence that it holds the same rows. Comparing them
   * disables `Select all` when one app is filtered and a *different* single app
   * is ticked, while its own title promises the replacement it refuses to make.
   */
  boundary: SelectAllBoundary;
  /** Ticks every selectable row. */
  onSelectAll: () => void;
  /** Clears the selection. */
  onDeselectAll: () => void;
  /**
   * The accessible description for `Select all` — what it will take, or which
   * boundary it is sitting on while disabled. Never a restatement of the label,
   * and never a count the count line already states.
   */
  selectAllTitle: string;
  /** The accessible description for `Deselect all` — what the click clears, including anything ticked off-screen. */
  deselectAllTitle: string;
}

/** Props for {@link ListCountRow}. */
export interface ListCountRowProps extends ListCountLineProps {
  /**
   * The selection controls. Omit it and the row is the count line alone — a list
   * that states its numbers but has nothing ticked against it.
   */
  selection?: ListCountRowSelection;
  /**
   * Extra classes for the **row**, not the line — layout only (`shrink-0`), never
   * type, colour, or the vertical rhythm the component already owns. See the
   * spacing note on {@link ListCountRow}: a rung that adds its own `pt`/`mb` here
   * is how the three rungs came to sit at three different distances from the band
   * above them.
   */
  className?: string;
}

/**
 * The count line plus its selection controls, on one row that wraps upward.
 *
 * Callers gate on having rows at all: an empty list is described by its empty
 * state, not by `Showing 0 of 0` with a dead `Select all` beside it.
 *
 * **The row owns the gap below it and never the gap above.** `mb-(--sp-toolbar)`
 * is part of the component, because the distance from the numbers to the rows
 * they count is the same fact on every rung; the distance from the band above is
 * the rung's `space-y-(--sp-rung)` stack to give, and a caller that adds its own
 * padding on top of it doubles it. That is exactly how this row came to sit 32px
 * below the strip on Groups, 12px on Auth Policies, and flush against it on
 * Applications, whose wrapper was a gapless `flex flex-col`. A list rendered
 * under this row therefore carries no top margin of its own.
 *
 * @example
 * ```tsx
 * <ListCountRow
 *   shown={visible.length}
 *   of={filtered.length}
 *   selected={selectedIds.length}
 *   selection={{
 *     boundary: allFilteredSelected ? 'all-taken' : 'available',
 *     onSelectAll: selectAllFiltered,
 *     onDeselectAll: clearSelection,
 *     selectAllTitle: 'Select every group matching the current filters',
 *     deselectAllTitle: 'Clear every selected group, including any picked on another screen',
 *   }}
 * />
 * ```
 */
const ListCountRow: React.FC<ListCountRowProps> = ({
  shown,
  of,
  selected = 0,
  selection,
  className = '',
  testId,
}) => (
  <div
    className={`flex flex-wrap-reverse items-baseline gap-x-(--sp-inline) gap-y-1 mb-(--sp-toolbar) ${className}`}
  >
    <ListCountLine shown={shown} of={of} selected={selected} testId={testId} />
    {selection && (
      <div className="ml-auto flex shrink-0 items-baseline gap-x-(--sp-inline)">
        {/*
          Declared first so it holds position one the moment it exists: its worst
          outcome is another click, and the trailing cluster absorbs its width
          leftward rather than shifting `Select all`.
        */}
        {selected > 0 && (
          <Button
            variant="link"
            size="xs"
            onClick={selection.onDeselectAll}
            title={selection.deselectAllTitle}
          >
            Deselect all
          </Button>
        )}
        <Button
          variant="link"
          size="xs"
          onClick={selection.onSelectAll}
          // Not `disabled`: the reason must be reachable by Tab, not only by pointer.
          {...(selection.boundary !== 'available'
            ? { unavailableReason: selection.selectAllTitle }
            : {})}
          title={selection.selectAllTitle}
        >
          Select all
        </Button>
      </div>
    )}
  </div>
);

export default ListCountRow;
