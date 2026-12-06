/**
 * @module sidepanel/hooks/useGroupSelection
 * @description Tracks which groups are selected in the Groups tab (checkbox state). A thin typed
 * wrapper over {@link useRungSelection}.
 *
 * @remarks
 * - The checkboxes are backed by the panel-wide selection basket, not component-local state, so
 *   a pick survives a tab switch.
 * - A group ticked here is the same basket entry as the same group ticked anywhere else in the
 *   panel: the basket is keyed by `{kind, id}`, not by the list that drew it.
 * - `selectShown` adds and `deselectShown` removes exactly the ids handed in (the groups the
 *   current filter shows), so neither can take a cohort of users, or a group ticked on another
 *   screen, with it.
 */

import type { GroupSummary } from '../../shared/types';
import { useRungSelection } from '../selection/useRungSelection';

/** How a group's row is labelled once it is in the basket. */
const groupName = (group: GroupSummary) => group.name;

/**
 * Owns group selection. `selectedGroups` derives from the full `groups` list, never
 * the filtered view, so hidden picks stay selected across filtering and live/cached
 * mode switches. Do not re-scope this to `filteredGroups`.
 *
 * @param groups - The full group list selected ids are resolved against.
 * @returns `selectedGroupIds`, the resolved `selectedGroups`, and the
 * `toggleSelect` / `selectShown` / `deselectShown` mutators.
 *
 * @remarks `selectShown` returns the basket's outcome rather than `void`. A
 * Select-all that would cross the basket's cap adds **nothing** instead of
 * truncating, and the caller is the only thing that can report that on screen.
 */
export function useGroupSelection(groups: GroupSummary[]) {
  const { selectedIds, selectedEntities, toggleSelect, selectShown, deselectShown } =
    useRungSelection('group', groups, groupName);

  return {
    selectedGroupIds: selectedIds,
    selectedGroups: selectedEntities,
    toggleSelect,
    selectShown,
    deselectShown,
  };
}
