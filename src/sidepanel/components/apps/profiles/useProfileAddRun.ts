/**
 * @module sidepanel/components/apps/profiles/useProfileAddRun
 * @description Runs the Profiles pane's *Add N users to {group}* through the
 * house `VerbRunner`.
 *
 * The shape is `rules/useRuleTargetRun`'s: one `useVerbRun` machine, a verb
 * built per press by a factory
 * ({@link module:sidepanel/selection/verbs/addFitUsersToGroup}), and the rung's
 * one Okta client — never a second, which would be a second `wrapOperation`
 * island the `ActivityBar`'s one cancel control could miss. The basket is
 * `EMPTY_BASKET`: the users come from the scan, which no selection holds.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  EMPTY_BASKET,
  countsByKind,
  type SelectionBasket,
} from '../../../selection/selectionStore';
import { useSelection } from '../../../selection/useSelection';
import {
  addFitUsersToGroupVerb,
  type FitAddDraft,
} from '../../../selection/verbs/addFitUsersToGroup';
import type { VerbApi, VerbContext, VerbReport } from '../../../selection/verbs/types';
import { useVerbRun, type VerbRun } from '../../selection/run/useVerbRun';

/** Options for {@link useProfileAddRun}. */
export interface UseProfileAddRunOptions {
  /** The rung's one Okta client. */
  readonly api: VerbApi;
  /** The connected org's origin, for the verb context. */
  readonly oktaOrigin?: string | null;
  /** Called when a run wrote at least one membership: the scan is now stale. */
  readonly onWrote: () => void;
}

/** What {@link useProfileAddRun} hands the pane. */
export interface ProfileAddRun {
  /** The run machine, for `VerbRunner`. */
  readonly run: VerbRun;
  /** `EMPTY_BASKET`, also `VerbRunner`'s `basket`. */
  readonly basket: SelectionBasket;
  /** Open the confirm for one fitting group. */
  readonly start: (draft: FitAddDraft) => void;
}

/**
 * Wire *Add N users to {group}* to the run surface.
 *
 * @param options - See {@link UseProfileAddRunOptions}.
 */
export function useProfileAddRun({
  api,
  oktaOrigin,
  onWrote,
}: UseProfileAddRunOptions): ProfileAddRun {
  // Never called by this verb, but the real one: a stub would be a lie told in
  // the type (`useGroupCohortVerb`).
  const { addMany } = useSelection();
  const counts = useMemo(() => countsByKind(EMPTY_BASKET), []);

  const makeContext = useCallback(
    (
      report: VerbReport,
      values: Record<string, string>,
      memo: Map<string, unknown>,
    ): VerbContext => ({
      basket: EMPTY_BASKET,
      counts,
      addMany,
      report,
      api,
      oktaOrigin: oktaOrigin ?? null,
      values,
      memo,
    }),
    [counts, addMany, api, oktaOrigin],
  );

  const run = useVerbRun({ makeContext });

  // The run settles after the render that built the verb, so it reads the
  // latest callback through a ref.
  const wrote = useRef(onWrote);
  useEffect(() => {
    wrote.current = onWrote;
  });

  const { start: startRun } = run;
  const start = useCallback(
    (draft: FitAddDraft) =>
      startRun(
        addFitUsersToGroupVerb(draft, {
          settled: ({ wrote: didWrite }) => {
            if (didWrite) wrote.current();
          },
        }),
      ),
    [startRun],
  );

  return { run, basket: EMPTY_BASKET, start };
}
