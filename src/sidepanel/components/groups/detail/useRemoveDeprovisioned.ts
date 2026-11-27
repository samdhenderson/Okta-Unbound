/**
 * @module sidepanel/components/groups/detail/useRemoveDeprovisioned
 * @description The group-detail rung's bulk *Remove deprovisioned* on the shared
 * write flow: one {@link useVerbRun} machine running
 * {@link module:sidepanel/selection/verbs/groupCleanupVerb.removeDeprovisionedVerb},
 * rendered by the rung's `VerbRunner`.
 *
 * So the removal gets the same screens as every other write — it measures before
 * it confirms, its dialog stays through the run, it can be sent to the activity
 * bar and reopened, and its outcome lists every member it did not remove by
 * reason — instead of a confirm that closed before its own spinner and error
 * could render.
 *
 * The operation is reached through the rung's one Okta client. A second would be
 * a second `wrapOperation` island, and the activity bar's one stop control could
 * then target the wrong operation.
 */
import { useCallback, useMemo } from 'react';
import { EMPTY_BASKET } from '../../../selection/selectionStore';
import { useSelection } from '../../../selection/useSelection';
import { removeDeprovisionedVerb } from '../../../selection/verbs/groupCleanupVerb';
import type { VerbApi, VerbContext, VerbReport } from '../../../selection/verbs/types';
import { useVerbRun, type VerbRun } from '../../selection/run/useVerbRun';

/** Options for {@link useRemoveDeprovisioned}. */
export interface UseRemoveDeprovisionedOptions {
  /** The group to clean up. */
  group: { id: string; name: string };
  /** The rung's one Okta client. */
  api: VerbApi;
  /** The connected org's origin, or `null`/absent with no tab connected. */
  oktaOrigin?: string | null;
  /**
   * Called once a run has an outcome, whatever it is. Wire it to the page's
   * roster refresh — never hand-filter the roster instead: a run that stops at a
   * 403 wall would make a local filter lie about who is still a member.
   */
  onDone: () => void;
}

/** What {@link useRemoveDeprovisioned} hands the rung. */
export interface UseRemoveDeprovisionedReturn {
  /** The run machine, for the rung's `VerbRunner`. */
  run: VerbRun;
  /** Open the write flow on this group. */
  start: () => void;
}

/**
 * Wire the group's deprovisioned-member removal to the shared write flow.
 *
 * @param options - The group, the rung's client, and the settle callback.
 * @returns The run machine and its opener.
 */
export function useRemoveDeprovisioned(
  options: UseRemoveDeprovisionedOptions,
): UseRemoveDeprovisionedReturn {
  const { group, api, oktaOrigin, onDone } = options;
  // The real one: this verb never calls it, but a no-op stub would be a lie
  // told in the type (`docs/selection-verbs.md`).
  const { addMany } = useSelection();

  const makeContext = useCallback(
    (
      report: VerbReport,
      values: Record<string, string>,
      memo: Map<string, unknown>,
    ): VerbContext => ({
      basket: EMPTY_BASKET,
      counts: {},
      addMany,
      report,
      api,
      oktaOrigin: oktaOrigin ?? null,
      values,
      memo,
    }),
    [addMany, api, oktaOrigin],
  );

  const run = useVerbRun({ makeContext });
  const { start: startRun } = run;
  const verb = useMemo(
    () => removeDeprovisionedVerb({ id: group.id, name: group.name }, { settled: onDone }),
    [group.id, group.name, onDone],
  );
  const start = useCallback(() => startRun(verb), [startRun, verb]);

  return { run, start };
}
