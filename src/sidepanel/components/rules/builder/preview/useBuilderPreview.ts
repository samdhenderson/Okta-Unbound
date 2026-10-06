/**
 * @module sidepanel/components/rules/builder/preview/useBuilderPreview
 * @description The builder preview's one state: the armed preview
 * (`useRulePreview`) and the reader-picked group scope
 * (`useGroupScopedPreview`), folded into the single {@link BuilderPreviewView}
 * the section renders.
 *
 * **Which answer is on screen.** A walk or preview in flight wins; then a
 * finished preview for the current text; then a held group scope, re-decided
 * against the current text (or `stale-attributes` when the edit reads an
 * attribute its projection dropped); then whatever the preview offers (armed,
 * needs-scope with the group picker, withheld, idle). A finished preview belongs
 * to the text that produced it and is dropped on edit (`useRulePreview`); a held
 * scope is a population, not an answer, so it survives edits.
 *
 * **Re-deciding a held scope costs no request.** Each valid edit, debounced, runs
 * the evaluator over the held members and the step-down over the verdicts. While
 * the debounce is pending the outcome is marked `stale`, so the text and the
 * numbers beside it are never presented as agreeing when they do not.
 *
 * Holds no users itself. Logs nothing.
 */
import { useCallback, useMemo } from 'react';
import type { FormattedRule } from '../../../../../shared/types';
import { parseRuleSource } from '../../../../../shared/rules/ruleParser';
import {
  RULE_CONDITION_FACTS,
  type RuleConditionFacts,
} from '../../../../../shared/rules/ruleConditionFacts';
import type { CandidateWithheldReason } from '../../../../../shared/rules/builder/preview/candidateSearch';
import type { HeldPopulation } from '../../../../../shared/rules/builder/lint';
import { useRulePreview } from '../../../../hooks/useRulePreview';
import {
  useGroupScopedPreview,
  type GroupScopeApi,
  type GroupScopeState,
  type ScopeGroup,
} from '../../../../hooks/useGroupScopedPreview';
import { useOktaApi } from '../../../../hooks/useOktaApi';
import { useDefaultUserTypeId } from './useDefaultUserTypeId';
import { useDebouncedValue } from '../../../../hooks/useDebouncedValue';
import type { RulePreviewReadProgress } from '../../../../hooks/useOktaApi/rulePreviewReads';
import type { VerbCost } from '../../../../selection/verbs/types';
import { outcomeFromPreview, outcomeFromScope, type PreviewOutcome } from './previewOutcome';
import type { PreviewFailure } from './previewCopy';
import type { PreviewSummary } from '../../../../selection/verbs/ruleConditionOutcome';

/** How long an edit must rest before a held scope is re-decided. */
export const RESCAN_DEBOUNCE_MS = 250;

/** What a running preview has done so far. */
export type PreviewProgress =
  | { readonly kind: 'reads'; readonly progress: RulePreviewReadProgress }
  | {
      readonly kind: 'scope';
      readonly groupName: string;
      readonly read: number;
      readonly memberCount: number | null;
    };

/** The group picker's state, before a scope is held. */
export type ScopeOffer = Exclude<GroupScopeState, { phase: 'walking' } | { phase: 'held' }>;

/** What the section renders. */
export type BuilderPreviewView =
  /** No condition that parses, or the schema is still being read. */
  | { readonly kind: 'idle' }
  /** No Okta tab: nothing can be read. */
  | { readonly kind: 'withheld'; readonly reason: 'not-connected' }
  /** Ready: **Preview** spends `quote`. */
  | { readonly kind: 'armed'; readonly quote: VerbCost }
  /** No search bounds this condition: the reader picks a group to preview within. */
  | {
      readonly kind: 'needs-scope';
      readonly reason: CandidateWithheldReason;
      readonly scope: ScopeOffer;
    }
  /** The held scope dropped attributes this condition reads: a re-read is needed. */
  | {
      readonly kind: 'stale-attributes';
      readonly group: ScopeGroup;
      readonly missing: readonly string[];
      readonly quote: VerbCost;
    }
  | { readonly kind: 'running'; readonly progress: PreviewProgress }
  | { readonly kind: 'failed'; readonly reason: PreviewFailure }
  | {
      readonly kind: 'done';
      readonly outcome: PreviewOutcome;
      /** The condition text the outcome was decided against. Untrusted. */
      readonly expression: string;
      /** The text has moved since; a re-decision is pending. */
      readonly stale: boolean;
      /** Beside a scope's outcome, what **Preview** would spend, when it is on offer. */
      readonly previewQuote: VerbCost | null;
      /**
       * What re-reading the scope spends for the text on screen: the group's walk and
       * a roster read for each other group the text names. Absent beside a search's outcome.
       */
      readonly scopeQuote?: VerbCost;
    };

/** What {@link useBuilderPreview} returns. */
export interface BuilderPreview {
  view: BuilderPreviewView;
  /** Run the armed preview, or retry a failed one. */
  run: () => void;
  /** Pick the group to preview within. */
  pickScope: (group: ScopeGroup) => void;
  /** Walk the picked group, or re-read the held one, for the current condition. */
  walkScope: () => void;
  /** Back to the group picker. Finished walks stay held for re-use. */
  clearScope: () => void;
  /** Stop whatever is running. */
  cancel: () => void;
  /**
   * The finished answer as a save's confirm quotes it, or `null` while there is none
   * for the text on screen. Its `expression` is the exact text decided.
   */
  summary: PreviewSummary | null;
  /**
   * The users already held, for the data-backed lints, or `null` while none are:
   * a finished preview's candidates (tied to the text that read them, and gone on
   * edit), else a held group scope. Follows the same order as {@link view}.
   * Nothing is read to fill it. **PII:** never log, never store.
   */
  population: HeldPopulation | null;
}

/** Options for {@link useBuilderPreview}. */
export interface UseBuilderPreviewOptions {
  /** The editor's text. Untrusted; never logged. */
  source: string;
  /** The rule being edited; `null` for a new rule. */
  rule: FormattedRule | null;
  /** Whether the rung is on screen. Nothing is read while it is not. */
  isActive: boolean;
  /** The connected Okta tab, or `null`. */
  targetTabId: number | null;
  /** The connected org. */
  oktaOrigin?: string | null;
  /** The Okta behaviours the arithmetic rests on; a test varies one. */
  facts?: RuleConditionFacts;
}

/**
 * Compose the builder's preview.
 *
 * @param options - See {@link UseBuilderPreviewOptions}.
 */
export function useBuilderPreview({
  source,
  rule,
  isActive,
  targetTabId,
  oktaOrigin,
  facts = RULE_CONDITION_FACTS,
}: UseBuilderPreviewOptions): BuilderPreview {
  const { makeApiRequest, runOperation, checkCancelled } = useOktaApi({
    targetTabId,
    oktaOrigin: oktaOrigin ?? null,
  });
  // The org's default user type, read once and cached: the custom-type count needs it.
  const defaultUserTypeId = useDefaultUserTypeId({
    makeApiRequest: targetTabId === null ? null : makeApiRequest,
    isActive,
    oktaOrigin: oktaOrigin ?? null,
  });
  const preview = useRulePreview({
    source,
    rule,
    isActive,
    targetTabId,
    oktaOrigin,
    facts,
    defaultUserTypeId,
  });
  const api = useMemo<GroupScopeApi>(
    () => ({ makeApiRequest, runOperation, checkCancelled }),
    [makeApiRequest, runOperation, checkCancelled],
  );
  const scope = useGroupScopedPreview({ api, isActive, oktaOrigin: oktaOrigin ?? null });

  const settled = useDebouncedValue(source, RESCAN_DEBOUNCE_MS);
  const { evaluate, rosters, state: scopeState, quoteFor } = scope;
  // What a walk spends depends on the text: other groups it names are read too.
  const scopeQuote = useMemo(() => {
    const parsed = parseRuleSource(source);
    return parsed.ok ? quoteFor(parsed.ast) : null;
  }, [source, quoteFor]);
  const scopeAnswer = useMemo(() => {
    const parsed = parseRuleSource(settled);
    if (!parsed.ok) return null;
    const evaluation = evaluate(parsed.ast);
    if (evaluation === null || evaluation.kind === 'stale-attributes') return evaluation;
    const { rows, held } = evaluation;
    return {
      kind: 'outcome' as const,
      outcome: outcomeFromScope({ rows, held, rosters, rule, facts, defaultUserTypeId }),
    };
  }, [settled, evaluate, rosters, rule, facts, defaultUserTypeId]);

  const view = useMemo((): BuilderPreviewView => {
    const state = preview.state;
    if (scopeState.phase === 'walking') {
      const { group, read, memberCount } = scopeState;
      return {
        kind: 'running',
        progress: { kind: 'scope', groupName: group.name, read, memberCount },
      };
    }
    if (state.status === 'running') {
      return { kind: 'running', progress: { kind: 'reads', progress: state.progress } };
    }
    if (state.status === 'done') {
      return {
        kind: 'done',
        outcome: outcomeFromPreview(state.result),
        expression: source,
        stale: false,
        previewQuote: null,
      };
    }
    if (state.status === 'failed') return { kind: 'failed', reason: state.reason };
    if (scopeState.phase === 'held' && scopeAnswer && parseRuleSource(source).ok) {
      if (scopeAnswer.kind === 'stale-attributes') {
        return {
          kind: 'stale-attributes',
          group: scopeAnswer.held.group,
          missing: scopeAnswer.missing,
          quote: scopeQuote ?? scopeState.quote,
        };
      }
      return {
        kind: 'done',
        outcome: scopeAnswer.outcome,
        expression: settled,
        stale: settled !== source,
        previewQuote: preview.quote,
        ...(scopeQuote && { scopeQuote }),
      };
    }
    switch (state.status) {
      case 'withheld':
        return { kind: 'withheld', reason: state.reason };
      case 'needs-scan':
        return {
          kind: 'needs-scope',
          reason: state.reason,
          scope:
            scopeState.phase === 'held'
              ? { phase: 'unpicked' }
              : scopeState.phase === 'sized' && scopeQuote
                ? { ...scopeState, quote: scopeQuote }
                : scopeState,
        };
      case 'armed':
        return { kind: 'armed', quote: state.quote };
      case 'idle':
        return { kind: 'idle' };
    }
  }, [preview.state, preview.quote, scopeState, scopeAnswer, scopeQuote, source, settled]);

  const { walk, pick, clear, cancel: cancelScope } = scope;
  const { run, cancel: cancelPreview } = preview;
  const walkScope = useCallback(() => {
    const parsed = parseRuleSource(source);
    if (!parsed.ok) return;
    cancelPreview();
    void walk(parsed.ast);
  }, [source, cancelPreview, walk]);
  const pickScope = useCallback(
    (group: ScopeGroup) => {
      void pick(group);
    },
    [pick],
  );
  const walking = scopeState.phase === 'walking';
  const cancel = useCallback(() => {
    if (walking) cancelScope();
    else cancelPreview();
  }, [walking, cancelScope, cancelPreview]);

  // What a save's confirm may quote. A finished preview carries each target's joiners
  // and leavers; a scoped outcome predicts no leaver and counts one group, so it names
  // no target — the confirm then says each target was not previewed. A stale outcome
  // answers older text: none.
  const summary = useMemo((): PreviewSummary | null => {
    const state = preview.state;
    if (state.status === 'done') {
      return {
        expression: source,
        checked: state.result.stepDown.checked,
        targets: state.result.targets,
      };
    }
    if (view.kind === 'done' && !view.stale) {
      return { expression: view.expression, checked: view.outcome.coverage.checked, targets: [] };
    }
    return null;
  }, [preview.state, view, source]);

  const population = useMemo((): HeldPopulation | null => {
    const state = preview.state;
    if (walking || state.status === 'running' || state.status === 'failed') return null;
    if (state.status === 'done') {
      return {
        users: state.result.candidates,
        source: 'candidates',
        complete: state.result.complete,
        expression: source,
      };
    }
    if (scopeState.phase !== 'held' || scopeAnswer === null) return null;
    // A projection cannot answer a condition reading what it dropped.
    if (scopeAnswer.kind === 'stale-attributes') return null;
    const { held } = scopeState;
    return {
      users: held.users,
      source: 'group-scope',
      groupName: held.group.name,
      complete: held.stop === 'finished',
      // Whole profiles answer any text; a projection only the text it was checked against.
      expression: held.kept === null ? null : settled,
    };
  }, [preview.state, walking, source, scopeState, scopeAnswer, settled]);

  return {
    view,
    run,
    pickScope,
    walkScope,
    clearScope: clear,
    cancel,
    summary,
    population,
  };
}
