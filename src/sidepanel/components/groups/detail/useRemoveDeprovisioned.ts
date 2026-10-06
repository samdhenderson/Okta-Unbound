/**
 * @module sidepanel/components/groups/detail/useRemoveDeprovisioned
 * @description Run state for the group-detail rung's bulk *Remove deprovisioned*
 * verb, wrapping the rung's `removeDeprovisioned` operation.
 *
 * The operation itself lives in
 * {@link module:hooks/useOktaApi/groupCleanup.createGroupCleanupOperations}: it
 * refuses `APP_GROUP`s, paces every DELETE through the scheduler via
 * `runOperation`, halts on the first 403, and writes one aggregate undo entry.
 * It resolves to `void` and reports outcomes only through `onResult`, so the
 * error surface here is the last `type: 'error'` message.
 *
 * The operation is handed in rather than mounted here. The rung owns one
 * `useOktaApi` client — a second would be a second `wrapOperation` island, and
 * the ActivityBar's one cancel control could then target the wrong operation —
 * and one client takes one `onResult`, so results arrive through the rung's
 * {@link module:sidepanel/hooks/useOperationResultBus.useOperationResultBus}
 * instead. That channel carries every operation the rung runs, so this hook
 * subscribes for the length of its own run only: exactly the window the private
 * client it used to mount gave it for free.
 */
import { useCallback, useState } from 'react';
import { createLogger } from '../../../../shared/utils/logger';
import type { VerbApi } from '../../../selection/verbs/types';
import type { OperationResultListener } from '../../../hooks/useOperationResultBus';

const log = createLogger('useRemoveDeprovisioned');

/** Options for {@link useRemoveDeprovisioned}. */
export interface UseRemoveDeprovisionedOptions {
  /** The group to clean up. */
  groupId: string;
  /**
   * The rung's one Okta client, narrowed to the operation this hook runs. The
   * tab id is already baked into it, so none is passed here; the operation
   * no-ops when no tab is connected.
   */
  api: Pick<VerbApi, 'removeDeprovisioned'>;
  /**
   * The rung's operation-result channel. Subscribed only while this hook's run
   * is in flight — see the module doc.
   */
  subscribeToResults: (listener: OperationResultListener) => () => void;
  /**
   * Called once the run settles, success or failure. Wire it to the page's
   * roster refresh; the removal drops `cacheKeys.groupMembers` on every
   * successful DELETE. Never hand-filter the roster instead — a run that stops
   * at a 403 wall would make a local filter lie about who is still a member.
   */
  onDone: () => void;
}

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
 * @param options - The group, the rung's client and result channel, and the
 *   settle callback.
 * @returns The run trigger, the in-flight flag, and the last error line.
 */
export function useRemoveDeprovisioned(
  options: UseRemoveDeprovisionedOptions,
): UseRemoveDeprovisionedReturn {
  const { groupId, subscribeToResults, onDone } = options;
  const { removeDeprovisioned } = options.api;

  const [isRemoving, setIsRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(() => {
    setError(null);
    setIsRemoving(true);

    // Subscribed here rather than in an effect so the window is the run, not
    // the hook's lifetime: the shared channel also carries the bulk profile
    // verb's failures and the membership proof's, and none of those is "the
    // removal failed".
    const unsubscribe = subscribeToResults(({ message, type }) => {
      if (type === 'error') setError(message);
    });

    // Caught, not just `void`-ed: the operation's own failures arrive through
    // the result channel, so this branch is for the ones that never got that
    // far (a dead port, a thrown cancellation).
    void removeDeprovisioned(groupId)
      .catch(() => {
        // Throws: removeDeprovisioned's scheduler path; its message can be Okta's errorSummary. Fixed string only (D-187).
        log.error('Bulk deprovisioned-member removal failed');
        setError((current) => current ?? 'Removal failed. See the activity log for detail.');
      })
      .finally(() => {
        unsubscribe();
        setIsRemoving(false);
        onDone();
      });
  }, [removeDeprovisioned, groupId, subscribeToResults, onDone]);

  return { run, isRemoving, error };
}
