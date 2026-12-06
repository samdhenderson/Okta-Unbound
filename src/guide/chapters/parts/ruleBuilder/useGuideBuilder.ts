/**
 * @module guide/chapters/parts/ruleBuilder/useGuideBuilder
 * @description The Rules chapter's builder scenes' condition state and lint, wired from the rung's
 * pure parts with the reads replaced by the demo org.
 * @see docs/guide.md
 */
import { useCallback, useMemo } from 'react';
import {
  useRuleDrafts,
  type RuleDraft,
  type RuleDraftKey,
} from '../../../../sidepanel/components/rules/builder/useRuleDrafts';
import type {
  RuleBuilder,
  RuleSourceState,
} from '../../../../sidepanel/components/rules/builder/useRuleBuilder';
import type { RuleLint } from '../../../../sidepanel/components/rules/builder/useRuleLint';
import {
  useDraftHistory,
  useDraftHistoryControls,
} from '../../../../sidepanel/components/rules/builder/useDraftHistory';
import { useExpressionSuggestions } from '../../../../sidepanel/components/rules/builder/useExpressionSuggestions';
import { useConditionMode } from '../../../../sidepanel/components/rules/builder/useConditionMode';
import {
  builderSaveGate,
  saveWithheldText,
} from '../../../../sidepanel/components/rules/builder/ruleBuilderSave';
import { parseProblem } from '../../../../sidepanel/components/rules/builder/ruleBuilderCopy';
import type { FormattedRule } from '../../../../shared/types';
import { parseRuleSource } from '../../../../shared/rules/ruleParser';
import { createDoc } from '../../../../shared/rules/builder/document';
import { applyPatches, type TextPatch } from '../../../../shared/rules/builder/patch';
import { lint, type Finding, type LintContext } from '../../../../shared/rules/builder/lint';
import { DEMO_USER_PROFILE_SCHEMA } from '../../../../sidepanel/demo/profileSchema';
import { FACTS, nameGroup } from '../ruleBuilderFixtures';

/** Codes the envelope shows beside its own fields rather than under the condition. */
export const ENVELOPE_CODES: ReadonlySet<Finding['code']> = new Set([
  'name-empty',
  'name-too-long',
  'name-taken',
  'targets-none',
  'targets-over-limit',
]);

/** Where a draft starts: its key, the rule it drafts against, and what is already typed. */
export interface DraftSeed {
  key: RuleDraftKey;
  rule: FormattedRule | null;
  /** The text the editor started from: the rule's condition, or nothing for a new rule. */
  baseline: string;
  draft: RuleDraft;
}

/**
 * The rung's condition state, out of its pure parts: the draft store, the
 * parse, the undo history, the completions and the editor mode. The same
 * wiring `RuleBuilderView` and `useRuleBuilder` do, minus the reads.
 */
export function useGuideBuilder(seed: DraftSeed) {
  const { key, baseline } = seed;
  const drafts = useRuleDrafts([[key, seed.draft]]);
  const held = drafts.get(key);
  const source = held?.source ?? baseline;
  const setSource = useCallback(
    (next: string) => drafts.write(key, next, baseline),
    [drafts, key, baseline],
  );
  const parse = useMemo(() => parseRuleSource(source), [source]);
  const state: RuleSourceState = parse.ok
    ? 'valid'
    : parse.reasonCode === 'empty'
      ? 'empty'
      : 'invalid';
  const problem = parseProblem(parse, source);
  const builder: RuleBuilder = {
    source,
    setSource,
    hasDraft: held !== undefined,
    baseline,
    envelope: held?.envelope,
    state,
    problem,
    resolveGroupName: nameGroup,
    raw: undefined,
  };
  const store = useDraftHistory();
  const history = useDraftHistoryControls({ history: store, draftKey: key, source, setSource });
  const suggestions = useExpressionSuggestions({
    source,
    setSource: history.edit,
    typeSource: history.type,
    schema: DEMO_USER_PROFILE_SCHEMA,
  });
  const mode = useConditionMode({
    drafts,
    draftKey: key,
    selectRange: suggestions.selectRange,
    edit: suggestions.edit,
    setSource: history.edit,
    source,
    state,
    textRef: suggestions.field.textareaRef,
  });
  return { key, rule: seed.rule, drafts, builder, history, suggestions, mode };
}

export type GuideBuilder = ReturnType<typeof useGuideBuilder>;

/** Where the caret lands after a fix: just past the last patch's inserted text. */
function caretAfter(patches: readonly TextPatch[]): number {
  let shift = 0;
  let caret = 0;
  for (const patch of [...patches].sort((a, b) => a.start - b.start)) {
    caret = patch.start + shift + patch.text.length;
    shift += patch.text.length - (patch.end - patch.start);
  }
  return caret;
}

/**
 * The draft's condition findings, linted by the panel's own engine against the
 * demo org, with each location and fix wired to the editor. Linted on every
 * keystroke rather than once the text settles, so the findings are always for
 * the text on screen.
 */
export function useGuideLint(work: GuideBuilder, ctx: LintContext): RuleLint {
  const { source } = work.builder;
  const { selectInText, edit } = work.mode;
  const findings = useMemo(
    () =>
      lint(createDoc(source), ctx).filter(
        (finding) => finding.code !== 'empty' && !ENVELOPE_CODES.has(finding.code),
      ),
    [source, ctx],
  );
  return {
    findings,
    current: true,
    lintedSource: source,
    locate: (finding) => {
      if (finding.span) selectInText(finding.span[0], finding.span[1]);
    },
    applyFix: (finding) => {
      if (!finding.fix) return;
      const patched = applyPatches(source, finding.fix.patches);
      if (patched.ok) edit(patched.text, caretAfter(finding.fix.patches));
    },
  };
}

/** The save gate's notice for an existing rule's draft, as the rung computes it. */
export function editNotice(work: GuideBuilder): string | null {
  const { builder } = work;
  const gate = builderSaveGate({
    rule: work.rule,
    parseState: builder.state,
    changed: builder.hasDraft,
    expressionChanged: builder.source !== builder.baseline,
    connected: true,
    envelope: builder.envelope,
    facts: FACTS,
  });
  return gate.offered ? null : saveWithheldText(gate.reason, FACTS);
}
