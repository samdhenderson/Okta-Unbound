/**
 * @module sidepanel/components/memberExplorer/useMemberExplorerSelection
 * @description The member explorer's ticks: the basket-backed selection, the two bulk verbs over the filtered cohort, and the refusal notice.
 * @see docs/selection-verbs.md
 */
import { useCallback, useState } from 'react';
import type { OktaUser } from '../../../shared/types';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import { SELECTION_LIMIT } from '../../selection/selectionStore';
import { useRungSelection } from '../../selection/useRungSelection';

/**
 * How a member reads once they are in the basket: the same string the row's header shows.
 *
 * @remarks
 * Module-level so it is referentially stable. `useRungSelection` memoises against it, and a
 * fresh closure per render would rebuild the selection on every keystroke in the search field.
 */
const memberName = (user: OktaUser) => userDisplayName(user);

/**
 * @param members - The full roster, which picks resolve against.
 * @param sorted - The filtered cohort, which the two bulk verbs act on.
 */
export function useMemberExplorerSelection(members: OktaUser[], sorted: OktaUser[]) {
  /*
    What the basket refused, in the reader's words. Null in every other state —
    there is no resting banner here, only the sentence a refusal owes.
  */
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);

  /*
    The **full** roster, never the filtered view. `useRungSelection` resolves ids
    against whatever list it is handed, so passing `sorted` here would silently
    drop a pick the moment a filter hid its row — which is the one bug that
    invariant exists to prevent. Select-all still acts on the filtered cohort;
    that is a property of the ids handed to `replaceSelection` below, not of the
    list the hook resolves against.
  */
  const selection = useRungSelection('user', members, memberName);

  const selectedHere = selection.selectedEntities.length;
  const allFilteredSelected =
    sorted.length > 0 && sorted.every((user) => selection.selectedIds.has(user.id));
  const anyShownSelected = sorted.some((user) => selection.selectedIds.has(user.id));

  const { selectShown, deselectShown } = selection;

  /*
    *Select all shown* over the **filtered** cohort — the reader has already
    narrowed to the people they mean, so the filter is the cohort. It adds: a
    person ticked on another screen stays ticked.

    `selectShown` returns an outcome and this must not drop it: a batch that
    would cross the basket's cap adds *none* of its rows. A reader looking at an
    unchanged count after pressing it has been told a lie by omission, so the
    refusal gets a sentence naming the count, the cap, and the remedy.
  */
  const handleSelectShown = useCallback(() => {
    const outcome = selectShown(sorted.map((user) => user.id));
    setSelectionNotice(
      outcome.refused > 0
        ? `Selecting ${outcome.refused.toLocaleString()} members would take the selection past its ` +
            `limit of ${SELECTION_LIMIT.toLocaleString()}, so nothing changed. Narrow the filters ` +
            `and try again.`
        : null,
    );
  }, [selectShown, sorted]);

  const handleDeselectShown = useCallback(() => {
    deselectShown(sorted.map((user) => user.id));
    setSelectionNotice(null);
  }, [deselectShown, sorted]);

  const dismissSelectionNotice = useCallback(() => setSelectionNotice(null), []);

  return {
    selectedIds: selection.selectedIds,
    toggleSelect: selection.toggleSelect,
    selectedHere,
    allFilteredSelected,
    anyShownSelected,
    handleSelectShown,
    handleDeselectShown,
    selectionNotice,
    dismissSelectionNotice,
  };
}
