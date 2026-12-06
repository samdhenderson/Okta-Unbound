/**
 * @module sidepanel/components/groups/detail/useGroupSelectionActions
 * @description The group page's selection bar: what is ticked in this group's Members list, and
 * the two verbs that act on exactly those rows, *Set attribute* and *Remove from this group*,
 * on the shared write flow.
 *
 * @remarks
 * - The rows are this roster's ticks only ({@link module:sidepanel/selection/useRosterTicks}).
 *   People ticked on other pages are counted for the bar's note and never acted on.
 * - Each verb runs over a basket built as a value, this group plus those members
 *   (`cohortBasket.groupMembersBasket`), so the run neither reads nor changes the reader's
 *   wider selection.
 * - The verbs are the house ones, imported by name and unchanged. `remove-users-from-groups`
 *   measures which removals a rule fed (and so which write an exclusion) before it confirms.
 *   `set-user-profile-attribute` asks what to set, measures, and confirms.
 * - After a run has an outcome the rung's roster is re-read, never filtered by hand, because a
 *   run stopped part-way would make a local filter lie about who is still a member.
 *
 * @see docs/selection-verbs.md
 */
import { useCallback, useEffect, useMemo } from 'react';
import type { OktaUser } from '../../../../shared/types';
import { groupMembersBasket } from '../../../selection/cohortBasket';
import { countsByKind, type SelectionBasket } from '../../../selection/selectionStore';
import { useRosterTicks } from '../../../selection/useRosterTicks';
import { useSelection } from '../../../selection/useSelection';
import { removeUsersFromGroups } from '../../../selection/verbs/definitions/membership';
import { setUserProfileAttribute } from '../../../selection/verbs/definitions/profile';
import type { VerbApi, VerbContext, VerbReport } from '../../../selection/verbs/types';
import { useVerbRun, type VerbRun } from '../../selection/run/useVerbRun';

/** Options for {@link useGroupSelectionActions}. */
export interface UseGroupSelectionActionsOptions {
  /** The group on screen. */
  group: { id: string; name: string };
  /** The rung's one Okta client. */
  api: VerbApi;
  /** The connected org's origin, or `null`/absent with no tab connected. */
  oktaOrigin?: string | null;
  /** The group's loaded roster, or `null` before the gated read has run. */
  roster: readonly OktaUser[] | null;
  /**
   * Whether the bar may show: the Members pane is on screen and a tab is
   * connected. `false` keeps the page's own row: a bar naming ticks the reader
   * cannot see, or verbs with no write path, would be claims with no referent.
   */
  enabled: boolean;
  /** Re-read the roster once a run has an outcome. */
  onDone: () => void;
}

/** What {@link useGroupSelectionActions} hands the rung. */
export interface GroupSelectionActions {
  /** Whether the strip shows the selection bar. */
  active: boolean;
  /** Ticked members of this group: what the verbs act on. */
  here: OktaUser[];
  /** People ticked elsewhere: counted, not acted on. */
  elsewhere: number;
  /** Untick only this group's ticked rows. This is the bar's ×. */
  untickHere: () => void;
  /** The run machine, for the rung's `VerbRunner`. */
  run: VerbRun;
  /** The basket the run is scoped to; also `VerbRunner`'s `basket`. */
  basket: SelectionBasket;
  /** Open *Set attribute* over the ticked members. */
  setAttribute: () => void;
  /** Open *Remove from this group* over the ticked members. */
  remove: () => void;
}

/**
 * Wire the group page's selection bar.
 *
 * @param options - The group, the client, the roster and whether the bar may show.
 * @returns The bar's state, its two openers and the run they drive.
 */
export function useGroupSelectionActions(
  options: UseGroupSelectionActionsOptions,
): GroupSelectionActions {
  const { group, api, oktaOrigin, roster, enabled, onDone } = options;
  const { here, elsewhere, untickHere } = useRosterTicks(roster);
  // The real one; neither verb calls it, but a stub would lie in the type.
  const { addMany } = useSelection();

  const basket = useMemo(() => groupMembersBasket(group, here), [group, here]);

  const makeContext = useCallback(
    (
      report: VerbReport,
      values: Record<string, string>,
      memo: Map<string, unknown>,
    ): VerbContext => ({
      basket,
      counts: countsByKind(basket),
      addMany,
      report,
      api,
      oktaOrigin: oktaOrigin ?? null,
      values,
      memo,
    }),
    [basket, addMany, api, oktaOrigin],
  );

  const run = useVerbRun({ makeContext });
  const { start, stage, outcome } = run;

  const setAttribute = useCallback(() => start(setUserProfileAttribute), [start]);
  const remove = useCallback(() => start(removeUsersFromGroups), [start]);

  // Once per outcome: the roster is re-read, never hand-filtered.
  useEffect(() => {
    if (stage === 'results' && outcome) onDone();
  }, [stage, outcome, onDone]);

  return {
    active: enabled && here.length > 0,
    here,
    elsewhere,
    untickHere,
    run,
    basket,
    setAttribute,
    remove,
  };
}
