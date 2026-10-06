/**
 * @module sidepanel/components/rules/useRuleTargetRun
 * @description Runs the rule card's staged target-group change through the
 * house `VerbRunner`, and reacts to how it ends.
 *
 * The shape is `components/groups/detail/useGroupCohortVerb`'s: an ad-hoc basket
 * (here, exactly one rule — `selection/cohortBasket.ruleBasket`), one
 * `useVerbRun` machine, and a verb imported by name rather than looked up in a
 * registry. The verbs are factories (`selection/verbs/ruleTargets`)
 * because what they save is the card's draft, not anything a basket holds.
 *
 * What this owns beyond the run:
 *
 * - **After a write**, the loaded rule is stale, so the host's reload runs; a
 *   saved draft leaves edit mode and the card plays `affirm-flash` once.
 * - **A rule left paused** after its groups were saved raises the rung's danger
 *   banner with *Resume rule* — reusing `useRuleLifecycle.activateRule` through
 *   the host — and it is shown only while the reloaded rule still reads
 *   Inactive, so a resume that did land retires it.
 * - **Follow-ups**: *Undo* starts the undo verb in place (its own confirm),
 *   *Resume rule* resumes, *Review groups* reloads and re-opens the editor clean,
 *   *Back to edit* closes and leaves the staged change in the card.
 *
 * It mounts no Okta client of its own: the rung hands it its one `useOktaApi`
 * instance, and the verb context, the picker's search and the edit's writes go
 * through it. A second client would be a second `wrapOperation` island, and the
 * ActivityBar's one cancel control could then target the wrong operation. The
 * undo is the exception: it runs through the shared `useUndoAction`, which
 * still mounts its own client for every surface that undoes.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormattedRule } from '../../../shared/types';
import type { UndoAction } from '../../../shared/undoTypes';
import { ruleBasket } from '../../selection/cohortBasket';
import { countsByKind, type SelectionBasket } from '../../selection/selectionStore';
import { useSelection } from '../../selection/useSelection';
import {
  editRuleTargetsVerb,
  undoRuleTargetsVerb,
  type RuleTargetSettlement,
  type RuleTargetVerbHost,
} from '../../selection/verbs/ruleTargets';
import type { RuleTargetFollowUpKind } from '../../selection/verbs/ruleTargetsOutcome';
import type { VerbApi, VerbContext, VerbReport } from '../../selection/verbs/types';
import { useRuleTargetWrite } from '../../hooks/useRuleTargetWrite';
import { useUndoAction } from '../../hooks/useUndoAction';
import type { RuleTargetEdit } from '../../hooks/useRuleTargetEdit';
import type { AlertMessageData } from '../shared';
import type { GroupSearch } from './RuleTargetPicker';
import { useRuleGroupSearch } from './useRuleGroupSearch';
import { useOrgEntityIndexIfMounted } from '../../contexts/OrgEntityIndexContext';
import { useVerbRun, type VerbRun } from '../selection/run/useVerbRun';

/** Options for {@link useRuleTargetRun}. */
export interface UseRuleTargetRunOptions {
  /** The rule on screen, as loaded. */
  rule: FormattedRule;
  /** The card's draft. */
  edit: RuleTargetEdit;
  /** The rung's one Okta client — never a second instance mounted here. */
  api: VerbApi;
  /** The connected Okta tab, or `null` — with none, nothing can be saved. */
  targetTabId: number | null;
  /** The connected org's origin, for the verb context. */
  oktaOrigin?: string | null;
  /** Reload the rules after a write. Omitted, the card offers no edit. */
  onTargetsSaved?: () => void;
  /** Resume (activate) a rule left paused. Omitted, the card offers no edit. */
  onResumeRule?: (ruleId: string) => void;
}

/** What {@link useRuleTargetRun} hands the rung. */
export interface RuleTargetRun {
  /** The run machine, for `VerbRunner`. */
  run: VerbRun;
  /** The one-rule basket, also `VerbRunner`'s `basket`. */
  basket: SelectionBasket;
  /** Whether *Edit groups* may be offered: a tab, a reload, and a rule Okta will edit. */
  canEdit: boolean;
  /** Open the confirm on the staged change. */
  review: () => void;
  /**
   * Search the org's groups by name, for the picker: anywhere in the name from the
   * snapshot when its groups are walked, else Okta's `q=` (`useRuleGroupSearch`).
   */
  searchGroups: GroupSearch;
  /** Whether the rung shows the left-paused banner. */
  leftPaused: boolean;
  /** Resume the rule from the banner. Absent when no resume is wired. */
  resume?: () => void;
  /** Whether the card plays its one-shot `affirm-flash`. */
  flash: boolean;
  /** Clear {@link RuleTargetRun.flash} when the animation ends. */
  endFlash: () => void;
  /** Notice when the last write could not name the acting admin (`D-013c`). */
  actorNotice: AlertMessageData | null;
  /** Dismiss {@link RuleTargetRun.actorNotice}. */
  dismissActorNotice: () => void;
  /** Run one edit — the same write the card's own run uses, for the move flow. */
  writeTargets: ReturnType<typeof useRuleTargetWrite>['writeTargets'];
  /** Raise (or retire) the left-paused banner from a run this hook did not start. */
  notePaused: (paused: boolean) => void;
}

/**
 * Wire the card's draft to the edit and undo verbs.
 *
 * @param options - See {@link UseRuleTargetRunOptions}.
 */
export function useRuleTargetRun({
  rule,
  edit,
  api,
  targetTabId,
  oktaOrigin,
  onTargetsSaved,
  onResumeRule,
}: UseRuleTargetRunOptions): RuleTargetRun {
  const { writeTargets, actorNotice, dismissActorNotice } = useRuleTargetWrite({ api });
  const { undo } = useUndoAction({ targetTabId });
  // Never called by these verbs, but the real one: a stub would be a lie told in
  // the type (`useGroupCohortVerb`).
  const { addMany } = useSelection();
  const searchGroups = useRuleGroupSearch({
    searchGroups: api.searchGroups,
    oktaOrigin,
    index: useOrgEntityIndexIfMounted(),
  });

  const [pausedRuleId, setPausedRuleId] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);

  const { id: ruleId, name: ruleName } = rule;
  const basket = useMemo(() => ruleBasket({ id: ruleId, name: ruleName }), [ruleId, ruleName]);
  const counts = useMemo(() => countsByKind(basket), [basket]);

  const makeContext = useCallback(
    (
      report: VerbReport,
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

  /*
    The host outlives the render that built a verb — a follow-up is pressed after
    the run settles — so it reads the latest draft and handlers through a ref
    rather than closing over the ones current when the confirm opened.
  */
  const latest = useRef({ edit, onTargetsSaved, onResumeRule, run, ruleId });
  useEffect(() => {
    latest.current = { edit, onTargetsSaved, onResumeRule, run, ruleId };
  });

  /** Names captured when a draft is reviewed, so an undo can still name what it put back. */
  const draftNames = useRef<Readonly<Record<string, string>>>({});

  const host = useMemo<RuleTargetVerbHost>(() => {
    const built: RuleTargetVerbHost = {
      writeTargets,
      undo,
      settled: (settlement: RuleTargetSettlement) => {
        const now = latest.current;
        if (settlement.stale) now.onTargetsSaved?.();
        if (settlement.saved) {
          now.edit.end();
          setFlash(true);
        }
        setPausedRuleId(settlement.leftPaused ? now.ruleId : null);
      },
      act: (kind: RuleTargetFollowUpKind, entry: UndoAction | null) => {
        const now = latest.current;
        switch (kind) {
          case 'undo':
            // The undo verb answers to this same host, so its own results can
            // offer Resume rule or Review groups.
            if (entry?.metadata.type === 'UPDATE_RULE_TARGETS') {
              now.run.start(
                undoRuleTargetsVerb(
                  { entry, metadata: entry.metadata, names: draftNames.current },
                  built,
                ),
              );
            }
            return;
          case 'resume':
            now.run.close();
            now.onResumeRule?.(now.ruleId);
            setPausedRuleId(null);
            return;
          case 'review':
            now.run.close();
            now.onTargetsSaved?.();
            now.edit.end();
            now.edit.begin();
            return;
          case 'back-to-edit':
            now.run.close();
            return;
        }
      },
    };
    return built;
  }, [writeTargets, undo]);

  const { start } = run;
  const { names, nextGroupIds } = edit;
  const review = useCallback(() => {
    draftNames.current = names;
    start(
      editRuleTargetsVerb(
        {
          ruleId,
          ruleName,
          currentGroupIds: rule.groupIds,
          nextGroupIds,
          names,
        },
        host,
      ),
    );
  }, [start, host, ruleId, ruleName, rule.groupIds, nextGroupIds, names]);

  const endFlash = useCallback(() => setFlash(false), []);
  const notePaused = useCallback(
    (paused: boolean) => setPausedRuleId(paused ? ruleId : null),
    [ruleId],
  );

  const resume = useMemo(
    () =>
      onResumeRule
        ? () => {
            onResumeRule(ruleId);
            setPausedRuleId(null);
          }
        : undefined,
    [onResumeRule, ruleId],
  );

  return {
    run,
    basket,
    // Every follow-up a run can offer must have something behind it, so the
    // reload and the resume are both required before the edit is offered.
    canEdit:
      targetTabId !== null &&
      onTargetsSaved !== undefined &&
      onResumeRule !== undefined &&
      rule.status !== 'INVALID',
    review,
    searchGroups,
    // Shown only while the reloaded rule still reads Inactive: a resume that
    // landed after all retires it without a press.
    leftPaused: pausedRuleId === ruleId && rule.status === 'INACTIVE',
    resume,
    flash,
    endFlash,
    actorNotice,
    dismissActorNotice,
    writeTargets,
    notePaused,
  };
}
