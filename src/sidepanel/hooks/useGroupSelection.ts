/**
 * @module sidepanel/hooks/useGroupSelection
 * @description Tracks which groups are selected in the Groups tab (checkbox state).
 *
 * A thin typed wrapper over {@link useRungSelection}, which backs the checkboxes
 * with the panel-wide selection basket rather than component-local state. The
 * shape it returns is unchanged, so the tab's rows, its verb strip and the modals
 * that consume `selectedGroups` are untouched by the move.
 *
 * What changes for the reader: a pick no longer dies on a tab switch, and a group
 * ticked here is the same basket entry as the same group ticked anywhere else in
 * the panel — the basket is keyed by `{kind, id}`, not by the list that drew it.
 * `deselectAll` empties **only** the group partition, so it cannot take a cohort
 * of users with it.
 */

import type { GroupSummary } from '../../shared/types';
import { useRungSelection } from '../selection/useRungSelection';

/** How a group's row is labelled once it is in the basket. */
const groupName = (group: GroupSummary) => group.name;

/**
 * Owns group selection. `selectedGroups` derives from the full `groups` list (NOT
 * the filtered view), so a selection deliberately survives filtering and live/cached
 * mode switches — hidden picks stay selected. Do not re-scope this to filteredGroups.
 *
 * @param groups - The full group list selected ids are resolved against.
 * @returns `selectedGroupIds`, the resolved `selectedGroups`, and the
 * `toggleSelect` / `replaceSelection` / `deselectAll` mutators.
 *
 * @remarks `replaceSelection` returns the basket's outcome rather than `void`. A
 * Select-all that would cross the basket's cap adds **nothing** instead of
 * truncating, and the caller is the only thing that can report that on screen.
 */
export function useGroupSelection(groups: GroupSummary[]) {
  const { selectedIds, selectedEntities, toggleSelect, replaceSelection, deselectAll } =
    useRungSelection('group', groups, groupName);

  return {
    selectedGroupIds: selectedIds,
    selectedGroups: selectedEntities,
    toggleSelect,
    replaceSelection,
    deselectAll,
  };
}
