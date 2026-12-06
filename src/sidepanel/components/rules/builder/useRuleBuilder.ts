/**
 * @module sidepanel/components/rules/builder/useRuleBuilder
 * @description The builder rung's logic: the draft text, its parse, and the group names its
 * read-back needs.
 *
 * @remarks
 * - The text shown is the held draft when there is one, else the starting text: the rule's
 *   live condition, or nothing for a new rule. A new rule seeded from another tab holds its
 *   seed as a draft (`useRuleSeedRequest`).
 * - Every edit goes through {@link RuleDrafts.write}, which drops the draft again once the
 *   text is back where it started.
 * - The parse is `parseRuleSource`'s, re-run per edit.
 * - Nothing here writes to Okta or persists anything.
 *
 * @see docs/rule-builder.md
 */
import { useCallback, useEffect, useMemo } from 'react';
import type { FormattedRule, OktaGroupRule } from '../../../../shared/types';
import { expressionText } from '../../../../shared/ruleUtils';
import { parseRuleSource } from '../../../../shared/rules/ruleParser';
import { extractReferencedGroupIds } from '../../../../shared/rules/groupRuleIndex';
import type { GroupNameResolver } from '../../shared';
import type { StatusMessage } from '../../../../shared/rules/builder/sentence/editKit';
import type { DraftEnvelope, RuleDraftKey, RuleDrafts } from './useRuleDrafts';
import { parseProblem } from './ruleBuilderCopy';
import { useLoadedRawRule } from './useLoadedRawRule';

/** Whether the draft text parses. Three-valued: an empty editor is neither. */
export type RuleSourceState = 'empty' | 'valid' | 'invalid';

/** Options for {@link useRuleBuilder}. */
export interface UseRuleBuilderOptions {
  /** Which draft this rung edits. */
  draftKey: RuleDraftKey;
  /** The rule being drafted against; `null` for a new rule. */
  rule: FormattedRule | null;
  /** The tab's draft store. */
  drafts: RuleDrafts;
  /** The tab's group-name resolver, asked after the rule's own name map. */
  resolveGroupName?: GroupNameResolver;
  /** Ask the resolver for ids the read-back is about to print. */
  requestGroupNames?: (groupIds: readonly string[]) => void;
  /** Whether the tab is on screen; gates the name requests. */
  isActive: boolean;
  /**
   * The text Okta holds, when the loaded rule is behind it: set right after a save,
   * until the reloaded rule catches up. Absent, the baseline is the rule's condition.
   */
  savedBaseline?: string | null;
  /**
   * Read the rule as Okta holds it ({@link useLoadedRawRule}), once per rule version.
   * Its condition (`''` for a rule with none) is the baseline once read; absent, or
   * until the read lands, the baseline is the listed rule's condition.
   */
  getRawGroupRule?: (ruleId: string) => Promise<OktaGroupRule | null>;
}

/** What {@link useRuleBuilder} returns. */
export interface RuleBuilder {
  /** The text in the editor. */
  source: string;
  /**
   * Replace the editor text. `message` says what the edit did; the draft ignores it,
   * and the history wrapper (`useDraftHistoryControls`) records it for undo.
   */
  setSource: (next: string, message?: StatusMessage) => void;
  /** Whether a held draft differs from the starting text. */
  hasDraft: boolean;
  /** The text the editor started from: the rule's condition, or nothing for a new rule. */
  baseline: string;
  /** The held draft's staged name and targets, if any. */
  envelope: DraftEnvelope | undefined;
  /** Whether the text parses. */
  state: RuleSourceState;
  /** The note for text that does not parse; `null` otherwise. */
  problem: string | null;
  /** Names group ids in the read-back: the rule's own map first, then the tab's. */
  resolveGroupName: GroupNameResolver;
  /** The rule as Okta holds it, once read for its current version. */
  raw: OktaGroupRule | undefined;
}

/**
 * Drive the builder rung.
 *
 * @param options - See {@link UseRuleBuilderOptions}.
 */
export function useRuleBuilder({
  draftKey,
  rule,
  drafts,
  resolveGroupName: resolveFromHost,
  requestGroupNames,
  isActive,
  savedBaseline,
  getRawGroupRule,
}: UseRuleBuilderOptions): RuleBuilder {
  const raw = useLoadedRawRule({ rule, getRawGroupRule, isActive });
  const loadedExpression = raw ? expressionText(raw) : undefined;
  const listed = rule ? (loadedExpression ?? (rule.conditionExpression || rule.condition)) : null;
  const baseline = savedBaseline ?? listed ?? '';
  const draft = drafts.get(draftKey);
  const source = draft?.source ?? baseline;

  const setSource = useCallback(
    (next: string) => drafts.write(draftKey, next, baseline),
    [drafts, draftKey, baseline],
  );

  const parse = useMemo(() => parseRuleSource(source), [source]);

  const state: RuleSourceState = parse.ok
    ? 'valid'
    : parse.reasonCode === 'empty'
      ? 'empty'
      : 'invalid';

  const problem = parseProblem(parse, source);

  // Only a text that parses gets a read-back, so only its ids are worth naming. The
  // resolver itself ignores anything not shaped like a full group id.
  const referencedIds = useMemo(
    () => (parse.ok ? extractReferencedGroupIds(source) : []),
    [parse.ok, source],
  );
  useEffect(() => {
    if (isActive && referencedIds.length > 0) requestGroupNames?.(referencedIds);
  }, [isActive, referencedIds, requestGroupNames]);

  const names = rule?.allGroupNamesMap;
  const resolveGroupName = useMemo<GroupNameResolver>(
    () => (groupId: string) => names?.[groupId] ?? resolveFromHost?.(groupId),
    [names, resolveFromHost],
  );

  return {
    source,
    setSource,
    hasDraft: draft !== undefined,
    baseline,
    envelope: draft?.envelope,
    state,
    problem,
    resolveGroupName,
    raw,
  };
}
