/**
 * @module sidepanel/components/groups/detail/useGroupMembersSection
 * @description Container state for the Group Detail view's Members section: remove,
 * plus the write-back an add lands through.
 *
 * Reads the group's already-analyzed roster straight out of the shared entity
 * cache (`cacheKeys.groupMembers`) rather than issuing a second fetch:
 * `useGroupSource`'s gated analysis populates that key with the exact
 * `OktaUser[]` shape this section needs. Nothing here calls `getAllGroupMembers`.
 *
 * Owns the remove write behind a confirm (`skipUndoLog` left at its default, so
 * the per-user undo entry is written). It re-writes the shared cache entry
 * directly rather than invalidating and refetching, so every other reader of the
 * `groupMembers` key sees the change without paying to re-walk the group.
 *
 * The remove operation is handed in, not mounted here: the rung owns one
 * `useOktaApi` client, because a second would be a second `wrapOperation`
 * island and the ActivityBar's one cancel control could then target the wrong
 * operation.
 *
 * Adding a member belongs to the action bar's own `useAddGroupMember` instance.
 * {@link UseGroupMembersSectionReturn.onMemberAdded} is the roster/cache
 * write-back its `onAdded` folds through, so there is one copy of the
 * peek/setEntry/bump-tick logic below rather than two.
 */
import { useCallback, useMemo, useState } from 'react';
import type { GroupSummary, OktaUser } from '../../../../shared/types';
import type { VerbApi } from '../../../selection/verbs/types';
import { peekEntry, setEntry } from '../../../cache/entityCache';
import { cacheKeys } from '../../../cache/keys';
import type { SourceStatus } from '../../../hooks/useGroupSource';
import { createLogger } from '../../../../shared/utils/logger';

const log = createLogger('useGroupMembersSection');

/** Async status of a single-member remove write. */
export type MemberWriteStatus = 'idle' | 'loading' | 'error';

/** Return shape of {@link useGroupMembersSection}. */
export interface UseGroupMembersSectionReturn {
  /** The group's roster, once the shared member analysis has populated it; `null` before then. */
  members: OktaUser[] | null;

  /** The member awaiting a remove confirmation, or `null` when none is armed. */
  removeTarget: OktaUser | null;
  /** Arm the confirm modal for this member. */
  requestRemove: (user: OktaUser) => void;
  /** Dismiss the confirm modal without removing. */
  cancelRemove: () => void;
  /** Run the armed removal. */
  confirmRemove: () => void;
  removeStatus: MemberWriteStatus;
  removeError: string | null;

  /**
   * Folds a member added through the action bar's Add-member modal (a separate
   * `useAddGroupMember` instance) into this hook's roster/cache state — see the
   * module doc. Wire it as that instance's `onAdded`.
   */
  onMemberAdded: (user: OktaUser) => void;
}

/**
 * Owns the Members section's remove state for one group, plus the write-back
 * an add (made elsewhere, via the action bar's modal) folds into the same
 * roster/cache entry.
 *
 * @param group - The group whose roster is managed.
 * @param api - The rung's one Okta client, narrowed to the operation this hook
 *   runs. The tab id is already baked into it, so none is passed here; the write
 *   no-ops when no tab is connected.
 * @param memberStatus - `useGroupSource`'s member-analysis status for this group —
 *   gates when the cached roster is read (see module doc). Passing anything but
 *   `'done'` clears `members` back to `null`.
 * @param onRosterChanged - Called with the post-write roster after a successful
 *   remove or a folded-in add. Wired to `useGroupSource.resummarize`: the
 *   manual-vs-rule meter above this section is React state, so restoring the
 *   cache entry alone leaves it showing pre-mutation counts.
 */
export function useGroupMembersSection(
  group: GroupSummary,
  api: Pick<VerbApi, 'removeUserFromGroup'>,
  memberStatus: SourceStatus,
  onRosterChanged?: (members: OktaUser[]) => void,
): UseGroupMembersSectionReturn {
  const { removeUserFromGroup } = api;

  // Bumped by `writeBack` so the memo below re-reads the cache after a local
  // write. A "read it again" signal, not a mirror of the cached value.
  const [cacheTick, setCacheTick] = useState(0);

  // The roster, read out of the shared cache once the analysis has populated it
  // — never fetched here. Derived during render rather than mirrored into state,
  // which would cost an extra cascading render per group change.
  const members = useMemo<OktaUser[] | null>(() => {
    // Not read for its value — `cacheTick` in the dependency array below is what
    // forces this memo to re-run after `writeBack`; referencing it here keeps the
    // linter's exhaustive-deps check honest about why it's listed.
    void cacheTick;
    if (memberStatus !== 'done') return null;
    // `peekEntry`, not `peek`: `peek` answers fresh entries only, so a roster that
    // passes its TTL while the page is open would collapse to `[]` — "no members"
    // — on the next re-read. A complete entry is the analyzed roster at any age;
    // a revisit past the TTL re-walks before `memberStatus` returns to `'done'`.
    const entry = peekEntry<OktaUser[]>(cacheKeys.groupMembers(group.id));
    return entry?.complete ? entry.data : [];
  }, [group.id, memberStatus, cacheTick]);

  /**
   * Commits a locally-computed roster back into the shared cache and signals the
   * `members` memo to re-read it. The write already dropped that cache entry, so
   * this restores it with the true post-write list at zero request cost instead
   * of leaving the next reader to pay for a full re-walk.
   */
  const writeBack = useCallback(
    (next: OktaUser[]) => {
      setEntry(cacheKeys.groupMembers(group.id), next);
      setCacheTick((t) => t + 1);
      onRosterChanged?.(next);
    },
    [group.id, onRosterChanged],
  );

  // --- Remove ------------------------------------------------------------
  const [removeTarget, setRemoveTarget] = useState<OktaUser | null>(null);
  const [removeStatus, setRemoveStatus] = useState<MemberWriteStatus>('idle');
  const [removeError, setRemoveError] = useState<string | null>(null);

  const requestRemove = useCallback((user: OktaUser) => {
    setRemoveTarget(user);
    setRemoveStatus('idle');
    setRemoveError(null);
  }, []);

  const cancelRemove = useCallback(() => {
    setRemoveTarget(null);
    setRemoveStatus('idle');
    setRemoveError(null);
  }, []);

  const confirmRemove = useCallback(() => {
    if (!removeTarget || !members) return;
    const target = removeTarget;
    setRemoveStatus('loading');
    setRemoveError(null);

    // Default `skipUndoLog` (false): a per-user undo entry is written.
    removeUserFromGroup(group.id, group.name, target)
      .then((result) => {
        if (!result.success) {
          setRemoveStatus('error');
          setRemoveError(result.error || 'Failed to remove member.');
          return;
        }
        writeBack(members.filter((m) => m.id !== target.id));
        setRemoveTarget(null);
        setRemoveStatus('idle');
      })
      .catch((err: unknown) => {
        // Throws: removeUserFromGroup's scheduler path; its message can be Okta's errorSummary. Fixed string only (D-187).
        log.error('Failed to remove member');
        setRemoveStatus('error');
        setRemoveError(err instanceof Error ? err.message : 'Failed to remove member.');
      });
  }, [removeTarget, members, removeUserFromGroup, group.id, group.name, writeBack]);

  // The fold-in only: the add mutation itself lives in the action bar's own
  // `useAddGroupMember` instance. Appending here lets the rest of the page
  // reflect the new member with no second write or fetch.
  const onMemberAdded = useCallback(
    (user: OktaUser) => {
      if (!members) return;
      writeBack([...members, user]);
    },
    [members, writeBack],
  );

  return {
    members,
    removeTarget,
    requestRemove,
    cancelRemove,
    confirmRemove,
    removeStatus,
    removeError,
    onMemberAdded,
  };
}
