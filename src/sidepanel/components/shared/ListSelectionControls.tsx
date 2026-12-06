/**
 * @module sidepanel/components/shared/ListSelectionControls
 * @description The trailing cluster on a list's count row: *Deselect shown*, *Select all
 * shown*, and the **Select** control that enters Select mode. {@link ListCountRow} renders it
 * beside `ListCountLine`; a list whose count is written in its own markup renders it directly.
 *
 * @remarks
 * - One component, so every list that ticks rows offers the same three controls in the same
 *   order with the same words.
 * - Shown is the scope. *Select all shown* adds the rows the current search and filters show,
 *   and *Deselect shown* removes only those. Neither touches a row ticked on another screen.
 *   The `title` names the noun and the boundary, but a reader does not see a title before
 *   pressing, so the word "shown" in the label states the scope.
 * - **Select** is a labelled button, never an icon, so it is findable at 360px without a
 *   hover. It reads *Select* at rest and *Done* in the mode, inside a {@link StableWidth} so
 *   the swap cannot nudge its neighbours. The change of mode is announced through a polite
 *   live region that is always mounted and starts empty, so nothing is spoken on arrival.
 * - *Deselect shown* leads and appears only once a shown row is ticked. The cluster is
 *   trailing, so it grows leftward and nothing moves under the pointer that ticked a row.
 *
 * @see docs/action-bars.md
 */
import React from 'react';
import Button from './Button';
import StableWidth from './StableWidth';
import type { SelectMode } from './selectMode';

/**
 * Which boundary *Select all shown* is standing on: the three-valued fact that drives its
 * disabled state.
 *
 * A reason code rather than arithmetic over two counts, because the counts a row holds
 * describe different populations. `selected` is basket-wide, including rows ticked on
 * another screen, while what *Select all shown* would take is scoped to the current search
 * and filters. The rung holds the set comparison and states its result; this cluster renders
 * it.
 *
 * - `available`: some shown row is not ticked yet, so the control is live.
 * - `all-taken`: every shown row is already ticked.
 * - `none-selectable`: nothing is shown, so there is nothing to take.
 */
export type SelectAllBoundary = 'available' | 'all-taken' | 'none-selectable';

/**
 * *Select all shown* and *Deselect shown*, and everything needed to render them.
 *
 * The two `title` strings belong to the caller: each rung names its own noun and its own
 * boundary ("every group matching the current filters"), so this component never composes a
 * sentence whose grammar it would have to guess.
 */
export interface ListShownSelection {
  /** Which boundary *Select all shown* stands on; the only thing its disabled state reads. */
  boundary: SelectAllBoundary;
  /**
   * Whether any shown row is ticked, which is what *Deselect shown* would act on. A row ticked
   * only on another screen does not count, because this control would not touch it.
   */
  anyShownSelected: boolean;
  /** Ticks every shown row, adding to what is ticked elsewhere. */
  onSelectShown: () => void;
  /** Unticks every shown row, leaving what is ticked elsewhere. */
  onDeselectShown: () => void;
  /**
   * The accessible description for *Select all shown*: what it will take, or which boundary it
   * is sitting on while disabled. Never a restatement of the label, and never a count the
   * count line already states.
   */
  selectShownTitle: string;
  /** The accessible description for *Deselect shown*: what the click releases. */
  deselectShownTitle: string;
}

/** Props for {@link ListSelectionControls}. */
export interface ListSelectionControlsProps {
  /** *Select all shown* / *Deselect shown*. Omit on a list that offers neither. */
  shown?: ListShownSelection;
  /** The list's Select mode. Omit on a list that ticks no rows. */
  selectMode?: SelectMode;
  /** Trailing caller controls after the cluster, such as a list's own verb (*Copy members*). */
  children?: React.ReactNode;
  /** Extra classes for the cluster; layout only. */
  className?: string;
}

/**
 * The selection furniture of one list, trailing on its count row.
 *
 * @example
 * ```tsx
 * const selectMode = useSelectMode();
 * <ListSelectionControls
 *   selectMode={selectMode}
 *   shown={{
 *     boundary,
 *     anyShownSelected,
 *     onSelectShown,
 *     onDeselectShown,
 *     selectShownTitle: 'Add every app matching the current search and filters',
 *     deselectShownTitle: 'Untick the apps shown; apps ticked elsewhere stay ticked',
 *   }}
 * />
 * ```
 */
const ListSelectionControls: React.FC<ListSelectionControlsProps> = ({
  shown,
  selectMode,
  children,
  className = '',
}) => (
  // `max-w-full` + `flex-wrap`: on its own line at 360px the cluster wraps inside
  // the row rather than running past it, trailing controls first to go down.
  <div
    className={`ml-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-x-(--sp-inline) gap-y-1 ${className}`.trim()}
  >
    {shown?.anyShownSelected && (
      <Button
        variant="link"
        size="xs"
        onClick={shown.onDeselectShown}
        title={shown.deselectShownTitle}
      >
        Deselect shown
      </Button>
    )}
    {shown && (
      <Button
        variant="link"
        size="xs"
        onClick={shown.onSelectShown}
        // Not `disabled`: the reason must be reachable by Tab, not only by pointer.
        {...(shown.boundary !== 'available' ? { unavailableReason: shown.selectShownTitle } : {})}
        title={shown.selectShownTitle}
      >
        Select all shown
      </Button>
    )}
    {selectMode && (
      <span
        id={selectMode.controlId}
        className="inline-flex"
        // Escape on the control itself leaves the mode, as it does on a row.
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !selectMode.active) return;
          event.preventDefault();
          selectMode.exit();
        }}
      >
        <Button
          variant={selectMode.active ? 'primary' : 'secondary'}
          size="xs"
          icon="check"
          onClick={selectMode.toggle}
          title={
            selectMode.active
              ? 'Leave Select mode: tapping a row opens it again'
              : 'Tick rows by tapping them, instead of opening them'
          }
        >
          <StableWidth reserve="Select" align="center">
            {selectMode.active ? 'Done' : 'Select'}
          </StableWidth>
        </Button>
        <span className="sr-only" role="status">
          {selectMode.announcement}
        </span>
      </span>
    )}
    {children}
  </div>
);

export default ListSelectionControls;
