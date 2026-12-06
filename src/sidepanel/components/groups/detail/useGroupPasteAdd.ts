/**
 * @module sidepanel/components/groups/detail/useGroupPasteAdd
 * @description Adds the people a pasted list resolved to, through the house run flow: the
 * `add-users-to-groups` verb, its measuring preflight and its confirm, over a basket of exactly
 * this group and those people.
 *
 * @remarks
 * - The basket is a value (`cohortBasket.groupMembersBasket`), never a write to the reader's
 *   selection, so adding a pasted list neither reads nor disturbs what they have ticked.
 * - The verb is imported by name and runs unchanged. The preflight re-reads each person (one
 *   request each, quoted by the runner before it confirms), the run writes one membership per
 *   person, and the history entry is the verb's own.
 * - The roster follows what Okta confirmed, not what was asked for. The client handed to the
 *   verb records each membership write that succeeded, and only those people are folded into
 *   the Members list once the run reaches its results. That is measured evidence from the
 *   write itself, so no outcome sentence is read to decide it (`docs/claims.md`).
 *
 * @see docs/selection-verbs.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GroupSummary, OktaUser } from '../../../../shared/types';
import { groupMembersBasket } from '../../../selection/cohortBasket';
import { countsByKind, type SelectionBasket } from '../../../selection/selectionStore';
import { useSelection } from '../../../selection/useSelection';
import { addUsersToGroups } from '../../../selection/verbs/definitions/membership';
import type { VerbApi, VerbContext } from '../../../selection/verbs/types';
import { useVerbRun, type VerbRun } from '../../selection/run/useVerbRun';

/** Options for {@link useGroupPasteAdd}. */
export interface UseGroupPasteAddOptions {
  /** The group the people are added to. */
  group: Pick<GroupSummary, 'id' | 'name'>;
  /** The rung's one Okta client, shared and never a second instance. */
  api: VerbApi;
  /** The connected org's origin, or `null`/absent when no tab is connected. */
  oktaOrigin?: string | null;
  /** Folds the members Okta confirmed into the roster, once, at the results. */
  onMembersAdded: (users: readonly OktaUser[]) => void;
}

/** What {@link useGroupPasteAdd} hands the rung. */
export interface GroupPasteAdd {
  /** The run state machine, for `VerbRunner`. */
  run: VerbRun;
  /** The basket the run is scoped to. Also `VerbRunner`'s `basket` prop. */
  basket: SelectionBasket;
  /** Open the add's run surface over these people. */
  start: (users: readonly OktaUser[]) => void;
}

/**
 * Wire the add verb to a resolved paste.
 *
 * @param options - The group, the shared client and the roster fold-in.
 * @returns The run machine, its basket and the opener.
 */
export function useGroupPasteAdd({
  group,
  api,
  oktaOrigin,
  onMembersAdded,
}: UseGroupPasteAddOptions): GroupPasteAdd {
  // The real one; this verb never calls it, but a stub would lie in the type.
  const { addMany } = useSelection();
  const [users, setUsers] = useState<readonly OktaUser[]>([]);
  // Read by the context at the moment a stage needs it, so `start` can set the
  // people and open the run in one handler.
  const usersRef = useRef<readonly OktaUser[]>([]);
  // Ids of the people whose membership write Okta accepted, during this run.
  const confirmed = useRef<Set<string>>(new Set());

  const basket = useMemo(() => groupMembersBasket(group, users), [group, users]);

  /** The shared client, recording each membership write Okta accepted. */
  const recordingApi = useMemo<VerbApi>(
    () => ({
      ...api,
      addUserToGroup: async (...args: Parameters<VerbApi['addUserToGroup']>) => {
        const result = await api.addUserToGroup(...args);
        if (result.success) confirmed.current.add(args[2].id);
        return result;
      },
    }),
    [api],
  );

  const makeContext = useCallback(
    (
      report: (message: string) => void,
      values: Record<string, string>,
      memo: Map<string, unknown>,
    ): VerbContext => {
      const live = groupMembersBasket(group, usersRef.current);
      return {
        basket: live,
        counts: countsByKind(live),
        addMany,
        report,
        api: recordingApi,
        oktaOrigin: oktaOrigin ?? null,
        values,
        memo,
      };
    },
    [group, addMany, recordingApi, oktaOrigin],
  );

  const run = useVerbRun({ makeContext });
  const { start: startRun, stage } = run;

  const start = useCallback(
    (next: readonly OktaUser[]) => {
      usersRef.current = next;
      confirmed.current = new Set();
      setUsers(next);
      startRun(addUsersToGroups);
    },
    [startRun],
  );

  useEffect(() => {
    if (stage !== 'results' || confirmed.current.size === 0) return;
    const landed = usersRef.current.filter((user) => confirmed.current.has(user.id));
    confirmed.current = new Set();
    onMembersAdded(landed);
  }, [stage, onMembersAdded]);

  return { run, basket, start };
}
