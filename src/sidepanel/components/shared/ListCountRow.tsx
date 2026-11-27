/**
 * @module sidepanel/components/shared/ListCountRow
 * @description The control line above a selectable list: the numbers as prose, and the
 * controls that move the selection, on the same row.
 *
 * `ListCountLine` writes the numbers; this row is where the list's selection
 * furniture — {@link ListSelectionControls}: *Deselect shown*, *Select all
 * shown* and **Select** — stands beside them. Putting them here rather than in
 * `ActionBar`'s selection register puts the control next to the figure it acts
 * on, and keeps the verb strip for verbs.
 *
 * The properties that make the furniture safe — no count in a label, the
 * leading control's worst outcome being another click, *Select all shown*
 * disabled at its boundary rather than omitted, the boundary stated by the rung
 * rather than inferred from two counts of different populations — belong to
 * {@link ListSelectionControls} and are documented there.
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
import ListCountLine, { type ListCountLineProps } from './ListCountLine';
import ListSelectionControls, {
  type ListShownSelection,
  type SelectAllBoundary,
} from './ListSelectionControls';
import type { SelectMode } from './selectMode';

export type { SelectAllBoundary };

/** The *Select all shown* / *Deselect shown* pair. See {@link ListShownSelection}. */
export type ListCountRowSelection = ListShownSelection;

/** Props for {@link ListCountRow}. */
export interface ListCountRowProps extends ListCountLineProps {
  /**
   * *Select all shown* and *Deselect shown*. Omit it and the row carries neither
   * — a list that states its numbers but offers no bulk tick.
   */
  selection?: ListCountRowSelection;
  /**
   * The list's Select mode. Pass it on every list whose rows can be ticked: it
   * is the only way a row is ticked, so the **Select** control is always here.
   */
  selectMode?: SelectMode;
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
 *   selectMode={selectMode}
 *   selection={{
 *     boundary: allFilteredSelected ? 'all-taken' : 'available',
 *     anyShownSelected,
 *     onSelectShown: selectFiltered,
 *     onDeselectShown: deselectFiltered,
 *     selectShownTitle: 'Add every group matching the current filters to the selection',
 *     deselectShownTitle: 'Untick the groups shown; groups ticked elsewhere stay ticked',
 *   }}
 * />
 * ```
 */
const ListCountRow: React.FC<ListCountRowProps> = ({
  shown,
  of,
  selected = 0,
  selection,
  selectMode,
  className = '',
  testId,
}) => (
  <div
    className={`flex flex-wrap-reverse items-center gap-x-(--sp-inline) gap-y-1 mb-(--sp-toolbar) ${className}`}
  >
    <ListCountLine shown={shown} of={of} selected={selected} testId={testId} />
    {(selection || selectMode) && (
      <ListSelectionControls
        {...(selection ? { shown: selection } : {})}
        {...(selectMode ? { selectMode } : {})}
      />
    )}
  </div>
);

export default ListCountRow;
