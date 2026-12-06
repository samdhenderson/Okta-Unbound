/**
 * @module sidepanel/components/groups/detail/useGroupCohortVerb
 * @description Runs the bulk profile verb against the Members tab's filtered cohort, from the
 * group detail rung's action strip.
 *
 * @remarks
 * - The verb is unchanged and unaware of this hook.
 *   {@link module:sidepanel/selection/verbs/definitions/profile.setUserProfileAttribute}
 *   derives its cohort from `VerbContext.basket`, and this hook hands it the ad-hoc basket from
 *   {@link userCohortBasket}. The schema read, the per-user mastering gate, the observed value
 *   spreads, the preflight's measurement, the write cap, the undo capture and every refusal
 *   stay in the verb.
 * - The cohort is not truncated to fit the capture bound. The verb refuses whole and names the
 *   remedy, so this file does not import `MAX_CAPTURED_COHORT`.
 * - `makeContext` closes over the live values, matching `SelectionTab`'s wiring, rather than a
 *   snapshot taken at `start`. The verb's `run` acts on the targets its preflight measured
 *   (`preflight.payload`) and never re-reads the basket, so a filter changed mid-dialog cannot
 *   widen a measured run.
 * - The verb is imported by name, not looked up through `buildVerbRegistry()`. A lookup keyed
 *   by an id string can return `undefined`, which is a correctness decision made from a string
 *   (`docs/claims.md`).
 *
 * @see docs/selection-verbs.md
 */
import { useCallback, useMemo } from 'react';
import type { OktaUser } from '../../../../shared/types';
import { userCohortBasket } from '../../../selection/cohortBasket';
import { countsByKind, type SelectionBasket } from '../../../selection/selectionStore';
import { useSelection } from '../../../selection/useSelection';
import { setUserProfileAttribute } from '../../../selection/verbs/definitions/profile';
import type { VerbApi, VerbContext } from '../../../selection/verbs/types';
import { useVerbRun, type VerbRun } from '../../selection/run/useVerbRun';

/** Options for {@link useGroupCohortVerb}. */
export interface UseGroupCohortVerbOptions {
  /** Exactly the members surviving the Members tab's search and facets. */
  cohort: OktaUser[];
  /** The rung's one Okta client, shared and never a second instance. */
  api: VerbApi;
  /** The connected org's origin, or `null`/absent when no tab is connected. */
  oktaOrigin?: string | null;
  /**
   * Whether the verb may be offered at all: the Members tab is the pane on
   * screen, the gated roster read has landed, and an Okta tab is connected.
   *
   * `false` makes {@link GroupCohortVerb.count} `undefined`, which is what omits
   * the strip's descriptor. It does not disable the run machine: a dialog
   * already open stays open and finishes, because a tab change is not a
   * cancellation.
   */
  enabled: boolean;
}

/** What {@link useGroupCohortVerb} hands the rung. */
export interface GroupCohortVerb {
  /** The run state machine, for `VerbRunner`. */
  run: VerbRun;
  /** The ad-hoc basket the run is scoped to. Also `VerbRunner`'s `basket` prop. */
  basket: SelectionBasket;
  /**
   * How many members the verb would act on, or `undefined` when it may not be
   * offered. `undefined` is *not yet known / not being looked at*, and, like
   * `0`, omits the descriptor rather than rendering as a figure.
   */
  count: number | undefined;
  /** Open the run surface on the bulk profile verb. */
  start: () => void;
}

/**
 * Wire the bulk profile verb to a filtered cohort.
 *
 * @param options - The cohort, the shared client, and whether it may be offered.
 * @returns The run machine, its basket, the offerable count, and the opener.
 */
export function useGroupCohortVerb(options: UseGroupCohortVerbOptions): GroupCohortVerb {
  const { cohort, api, oktaOrigin, enabled } = options;

  // The real one. This verb never calls it, but a no-op stub would silently
  // swallow the ticks of any verb that did — a lie told in the type rather than
  // in a sentence. Additive by construction, so it can do no harm here.
  const { addMany } = useSelection();

  /*
    Memoised because `basket`'s identity reaches `makeContext`'s dependencies,
    which `useVerbRun` holds: rebuilt per render, every memo below it would churn
    on each keystroke in the member search. `cohort` is itself a `useMemo` output
    (`MemberCohort.sorted`), so the chain is stable between filter changes.
  */
  const basket = useMemo(() => userCohortBasket(cohort), [cohort]);
  const counts = useMemo(() => countsByKind(basket), [basket]);

  const makeContext = useCallback(
    (
      report: (message: string) => void,
      values: Record<string, string>,
      memo: Map<string, unknown>,
    ): VerbContext => ({
      basket,
      counts,
      addMany,
      report,
      api,
      oktaOrigin: oktaOrigin ?? null,
      values,
      memo,
    }),
    [basket, counts, addMany, api, oktaOrigin],
  );

  const run = useVerbRun({ makeContext });

  const { start: startRun } = run;
  const start = useCallback(() => startRun(setUserProfileAttribute), [startRun]);

  return { run, basket, count: enabled ? cohort.length : undefined, start };
}
