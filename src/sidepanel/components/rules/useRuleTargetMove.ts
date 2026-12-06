/**
 * @module sidepanel/components/rules/useRuleTargetMove
 * @description Wires a target group's **Move to another rule…** to the destination picker
 * and the move verbs, on the rule card's own run.
 *
 * @remarks
 * - The picker is filled in memory from the rules the tab already loaded
 *   (`shared/rules/moveDestinations`) and sends no request.
 * - Choosing a destination starts `moveRuleTargetVerb` on the run `useRuleTargetRun` owns,
 *   so the move confirms, runs and reports through the same `VerbRunner` as an edit, and a
 *   rule the move left paused raises the same banner.
 * - The move is offered only where it can finish: the card can edit (a tab, a reload and a
 *   resume are wired), the host passed the loaded rules, and the rule has a group to spare.
 *   A rule needs at least one target group, so its last one cannot move off it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormattedRule } from '../../../shared/types';
import { moveDestinations, type MoveDestinations } from '../../../shared/rules/moveDestinations';
import {
  moveRuleTargetVerb,
  retryMoveRemovalVerb,
  type RuleMoveHost,
  type TargetMoveDraft,
} from '../../selection/verbs/ruleTargetMove';
import type { MoveFollowUpKind } from '../../selection/verbs/ruleTargetMoveOutcome';
import type { TargetGroup } from '../../hooks/useRuleTargetEdit';
import type { RuleTargetRun } from './useRuleTargetRun';
import type { RuleMovePickerProps } from './RuleMovePicker';

/** Options for {@link useRuleTargetMove}. */
export interface UseRuleTargetMoveOptions {
  /** The rule on screen, the move's source. */
  rule: FormattedRule;
  /** Every rule the tab has loaded. Omitted, no move is offered. */
  rules?: readonly FormattedRule[];
  /** The card's run, whose machine and write the move shares. */
  targets: Pick<RuleTargetRun, 'run' | 'writeTargets' | 'notePaused' | 'canEdit'>;
  /** Reload the rules after a write. */
  onTargetsSaved?: () => void;
  /** Resume (activate) a rule a move left paused. */
  onResumeRule?: (ruleId: string) => void;
}

/** What {@link useRuleTargetMove} hands the rung. */
export interface RuleTargetMove {
  /** Open the picker for a group. Absent when no move can be offered. */
  open?: (group: TargetGroup) => void;
  /** Everything `RuleMovePicker` renders from: the group, the candidates, close and review. */
  picker: RuleMovePickerProps;
}

const NONE: MoveDestinations = {
  candidates: [],
  excluded: { 'has-group': 0, broken: 0, full: 0 },
};

/**
 * Hold the picker's state and start the move verbs.
 *
 * @param options - See {@link UseRuleTargetMoveOptions}.
 */
export function useRuleTargetMove({
  rule,
  rules,
  targets,
  onTargetsSaved,
  onResumeRule,
}: UseRuleTargetMoveOptions): RuleTargetMove {
  const [group, setGroup] = useState<TargetGroup | null>(null);
  const { run, writeTargets, notePaused, canEdit } = targets;

  // A follow-up is pressed after the run settles, so the host reads the latest
  // handlers rather than the ones current when the confirm opened.
  const latest = useRef({ run, notePaused, onTargetsSaved, onResumeRule, ruleId: rule.id });
  useEffect(() => {
    latest.current = { run, notePaused, onTargetsSaved, onResumeRule, ruleId: rule.id };
  });

  const host = useMemo<RuleMoveHost>(() => {
    const built: RuleMoveHost = {
      writeTargets,
      settled: ({ stale, pausedRuleIds }) => {
        const now = latest.current;
        if (stale) now.onTargetsSaved?.();
        // Raised, never cleared, here: a move that did not touch this rule says
        // nothing about a banner an earlier edit raised.
        if (pausedRuleIds.includes(now.ruleId)) now.notePaused(true);
      },
      act: (kind: MoveFollowUpKind, draft: TargetMoveDraft) => {
        const now = latest.current;
        const resume = (ruleId: string) => {
          now.run.close();
          now.onResumeRule?.(ruleId);
          if (ruleId === now.ruleId) now.notePaused(false);
        };
        switch (kind) {
          case 'retry-removal':
            now.run.start(retryMoveRemovalVerb(draft, built));
            return;
          case 'move-back':
            now.run.start(moveRuleTargetVerb(draft, built));
            return;
          case 'resume-destination':
            resume(draft.destination.id);
            return;
          case 'resume-source':
            resume(draft.source.id);
            return;
        }
      },
    };
    return built;
  }, [writeTargets]);

  const offered = canEdit && rules !== undefined && rule.groupIds.length > 1;

  const destinations = useMemo(
    () => (group && rules ? moveDestinations(rules, rule.id, group.id) : NONE),
    [group, rules, rule.id],
  );

  const open = useCallback((picked: TargetGroup) => setGroup(picked), []);
  const close = useCallback(() => setGroup(null), []);

  const { start } = run;
  const review = useCallback(
    (destination: FormattedRule) => {
      if (!group) return;
      setGroup(null);
      start(
        moveRuleTargetVerb(
          {
            group: { id: group.id, ...(group.name ? { name: group.name } : {}) },
            source: { id: rule.id, name: rule.name, groupIds: rule.groupIds },
            destination: {
              id: destination.id,
              name: destination.name,
              groupIds: destination.groupIds,
            },
          },
          host,
        ),
      );
    },
    [group, start, host, rule.id, rule.name, rule.groupIds],
  );

  return {
    open: offered ? open : undefined,
    picker: { group, sourceName: rule.name, destinations, onClose: close, onReview: review },
  };
}
