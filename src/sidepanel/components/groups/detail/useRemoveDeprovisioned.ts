/**
 * @module sidepanel/components/groups/detail/useRemoveDeprovisioned
 * @description Run state for the group-detail rung's bulk *Remove deprovisioned*
 * verb, wrapping `useOktaApi`'s `removeDeprovisioned` operation.
 *
 * The operation itself lives in
 * {@link module:hooks/useOktaApi/groupCleanup.createGroupCleanupOperations}: it
 * refuses `APP_GROUP`s, paces every DELETE through the scheduler via
 * `runOperation`, halts on the first 403, and writes one aggregate undo entry.
 * It resolves to `void` and reports outcomes only through `onResult`, so the
 * error surface here is the last `type: 'error'` message.
 */
import { useCallback, useState } from 'react';
import { useOktaApi } from '../../../hooks/useOktaApi';
import { createLogger } from '../../../../shared/utils/logger';
import type { OperationResult } from '../../../hooks/useOktaApi/types';

const log = createLogger('useRemoveDeprovisioned');

/** Return shape of {@link useRemoveDeprovisioned}. */
export interface UseRemoveDeprovisionedReturn {
  /** Runs the removal. Safe to call with no connected tab — the facade no-ops. */
  run: () => void;
  /** True while the removal is in flight. */
  isRemoving: boolean;
  /** The last error the operation reported, or `null`. Cleared at the start of each run. */
  error: string | null;
}

/**
 * Owns the in-flight/error state of one group's deprovisioned-member cleanup.
 *
 * @param groupId - The group to clean up.
 * @param targetTabId - Connected Okta tab id; the write no-ops without one.
 * @param onDone - Called once the run settles, success or failure. Wire it to the
 *   page's roster refresh; the removal drops `cacheKeys.groupMembers` on every
 *   successful DELETE. Never hand-filter the roster instead — a run that stops at
 *   a 403 wall would make a local filter lie about who is still a member.
 */
export function useRemoveDeprovisioned(
  groupId: string,
  targetTabId: number | null,
  onDone: () => void,
): UseRemoveDeprovisionedReturn {
  const [isRemoving, setIsRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Stable by contract, not by convenience: `useOktaApi` lists this in the deps
  // of the memo that builds every operation it returns.
  const onResult = useCallback(({ message, type }: OperationResult) => {
    if (type === 'error') setError(message);
  }, []);

  const { removeDeprovisioned } = useOktaApi({ targetTabId, onResult });

  const run = useCallback(() => {
    setError(null);
    setIsRemoving(true);
    // Caught, not just `void`-ed: the operation's own failures arrive through
    // `onResult`, so this branch is for the ones that never got that far (a dead
    // port, a thrown cancellation).
    void removeDeprovisioned(groupId)
      .catch((err: unknown) => {
        log.error('Bulk deprovisioned-member removal failed:', err);
        setError((current) => current ?? 'Removal failed. See the activity log for detail.');
      })
      .finally(() => {
        setIsRemoving(false);
        onDone();
      });
  }, [removeDeprovisioned, groupId, onDone]);

  return { run, isRemoving, error };
}
