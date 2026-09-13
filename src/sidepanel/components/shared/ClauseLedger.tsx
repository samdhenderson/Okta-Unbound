/**
 * @module sidepanel/components/shared/ClauseLedger
 * @description Explains a rule condition against one user as a tree —
 * `explainRuleExpression`'s `tree` projection rendered with its `&&`/`||`
 * structure intact, so nested alternatives keep their grouping.
 *
 * A clause the evaluator could not resolve renders neutrally with a
 * plain-language reason, never the `danger` treatment reserved for a clause that
 * resolved to `false`; the raw view likewise prints the reason rather than
 * rounding "cannot tell" to `false`.
 *
 * `expression` and every value the tree carries are untrusted tenant data,
 * rendered through React's escaping only; this module logs nothing.
 */
import React from 'react';
import StableWidth from './StableWidth';
import { ClauseTreeNodeView } from './ClauseLedgerBranch';
import RawExpressionWell from './RawExpressionWell';
import { useClauseLedger } from './useClauseLedger';
import type { GroupNameResolver } from './RuleExpressionText';
import type { RuleExplanationSummary } from '../../../shared/rules/explainExpression';
import { UNEVALUABLE_REASON_TEXT } from '../../../shared/rules/unevaluableReasonText';
import type { RuleGroupContext } from '../../../shared/ruleEvaluator';
import type { OktaUser } from '../../../shared/types';

/** Props for {@link ClauseLedger}. */
export interface ClauseLedgerProps {
  /**
   * The rule's condition expression — untrusted Okta rule text. Callers read it
   * as `rule.conditionExpression || rule.conditions?.expression?.value || ''`.
   */
  expression: string;
  /** The user the condition is explained against. Their profile values drive every leaf. */
  user: OktaUser;
  /**
   * The user's **complete** group list — turns every `isMemberOf*` clause from a
   * neutral "not evaluated" into a real pass/fail. Omit it rather than passing a
   * subset; see {@link UseClauseLedgerOptions.groupContext}.
   */
  groupContext?: RuleGroupContext;
  /** Cap on the clause rows / tree leaves. Defaults to the explainer's own default. */
  maxClauses?: number;
  /** Names group ids the {@link groupContext} cannot. Feeds a two-source merge in {@link UseClauseLedgerOptions.resolveGroupName}. */
  resolveGroupName?: GroupNameResolver;
  /** Initial state of the raw/tree toggle. Defaults to `false` (tree view). */
  defaultShowRaw?: boolean;
}

/** Whole-expression verdict → its chip label and token classes. */
const resultPresentation = {
  match: { label: 'Rule matches this user', chipClass: 'bg-success-light text-success-text' },
  'no-match': { label: 'Rule does not match', chipClass: 'bg-danger-light text-danger-text' },
  unevaluable: { label: 'Cannot be determined', chipClass: 'bg-neutral-100 text-neutral-700' },
} as const;

const WIDEST_RESULT = Object.values(resultPresentation).reduce((a, b) =>
  b.label.length > a.label.length ? b : a,
);

/** The counts line above the tree, plus the authoritative whole-rule verdict. */
const LedgerSummary: React.FC<{ summary: RuleExplanationSummary }> = ({ summary }) => {
  const result = resultPresentation[summary.result.outcome];

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="min-w-0 flex-1 text-xs text-neutral-600">
        {summary.evaluatedClauses} of {summary.totalClauses} clause
        {summary.totalClauses === 1 ? '' : 's'} evaluated
        {summary.notEvaluatedClauses > 0 && <> · {summary.notEvaluatedClauses} not evaluated</>}
        {summary.needsGroupContext > 0 && <> ({summary.needsGroupContext} needs group context)</>}
      </p>
      <StableWidth
        reserve={
          <span className="rounded-md px-2 py-0.5 text-xs font-medium">{WIDEST_RESULT.label}</span>
        }
        align="end"
        className="shrink-0"
      >
        <span
          className={`rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${result.chipClass}`}
        >
          {result.label}
        </span>
      </StableWidth>
    </div>
  );
};

/**
 * The raw-expression view toggle. Copies `FilterToggle`'s shape rather than
 * reusing it, because `FilterToggle` hardcodes a funnel glyph and a filter-count
 * badge (a §3 exception, `docs/components.md`).
 */
const RawToggleButton: React.FC<{ pressed: boolean; onToggle: () => void }> = ({
  pressed,
  onToggle,
}) => (
  <button
    type="button"
    onClick={onToggle}
    aria-pressed={pressed}
    className={`press shrink-0 rounded-md border px-4 py-2 text-sm font-medium ${
      pressed
        ? 'border-primary bg-primary-light text-primary-text'
        : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400'
    }`}
  >
    Raw expression
  </button>
);

/**
 * Explains one rule condition against one user as a tree: the counts sentence
 * and whole-rule verdict, a raw/tree view toggle, and either the nested
 * `&&`/`||` structure or the raw EL text.
 */
const ClauseLedger: React.FC<ClauseLedgerProps> = ({
  expression,
  user,
  groupContext,
  maxClauses,
  resolveGroupName,
  defaultShowRaw,
}) => {
  const {
    explanation,
    resolveGroupName: mergedResolveGroupName,
    showRaw,
    toggleRaw,
  } = useClauseLedger(expression, user, {
    groupContext,
    maxClauses,
    resolveGroupName,
    defaultShowRaw,
  });

  return (
    <div className="space-y-2">
      <LedgerSummary summary={explanation.summary} />

      <div className="flex justify-end">
        <RawToggleButton pressed={showRaw} onToggle={toggleRaw} />
      </div>

      {showRaw ? (
        <RawExpressionWell
          expression={expression}
          result={explanation.summary.result}
          resolveGroupName={mergedResolveGroupName}
        />
      ) : explanation.tree.node === 'leaf' && explanation.tree.expressionText === '' ? (
        // An unparsed or empty condition roots at a leaf with no text; a blank
        // <code> block beside the chip says nothing, so name the state instead.
        <div className="space-y-1 text-xs text-neutral-600">
          <p>This condition could not be read clause by clause.</p>
          {explanation.tree.reasonCode !== undefined && (
            <p>{UNEVALUABLE_REASON_TEXT[explanation.tree.reasonCode]}</p>
          )}
        </div>
      ) : (
        <ClauseTreeNodeView node={explanation.tree} resolveGroupName={mergedResolveGroupName} />
      )}
    </div>
  );
};

export default ClauseLedger;
