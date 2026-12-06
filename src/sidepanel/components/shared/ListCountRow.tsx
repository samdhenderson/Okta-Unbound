/**
 * @module sidepanel/components/shared/ListCountRow
 * @description The control line above a selectable list: the numbers as prose and the controls
 * that move the selection, on one row.
 *
 * @remarks
 * - `ListCountLine` writes the numbers. {@link ListSelectionControls} (*Deselect shown*,
 *   *Select all shown* and **Select**) stands beside them, next to the figure it acts on,
 *   which keeps `ActionBar`'s verb strip for verbs.
 * - What makes the controls safe (no count in a label, *Select all shown* disabled at its
 *   boundary rather than omitted) is documented on {@link ListSelectionControls}.
 * - `flex-wrap-reverse` lays the row out. The cluster sits beside the count when the row is
 *   wide enough and wraps to a line above it when it is not, and `ml-auto` keeps it trailing
 *   in both states. No breakpoint or container query is involved: the panel root is the
 *   viewport (see the house note in `src/sidepanel/tailwind.css`).
 *
 * @see docs/component-primitives.md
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
   * *Select all shown* and *Deselect shown*. Omit it and the row carries neither: a list that
   * states its numbers but offers no bulk tick.
   */
  selection?: ListCountRowSelection;
  /**
   * The list's Select mode. Pass it on every list whose rows can be ticked: it is the only
   * way a row is ticked, so the **Select** control is always here.
   */
  selectMode?: SelectMode;
  /**
   * Extra classes for the row, not the line: layout only (`shrink-0`), never type, colour or
   * the vertical rhythm the component already owns. See the spacing note on
   * {@link ListCountRow}.
   */
  className?: string;
}

/**
 * The count line plus its selection controls, on one row that wraps upward.
 *
 * Callers gate on having rows at all: an empty list is described by its empty
 * state, not by `Showing 0 of 0` with a dead `Select all` beside it.
 *
 * @remarks
 * The row owns the gap below it and never the gap above. `mb-(--sp-toolbar)` is part of the
 * component, because the distance from the numbers to the rows they count is the same on
 * every rung. The distance from the band above is the rung's `space-y-(--sp-rung)` stack to
 * give, and a caller that adds its own padding on top of it doubles it. A list rendered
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
