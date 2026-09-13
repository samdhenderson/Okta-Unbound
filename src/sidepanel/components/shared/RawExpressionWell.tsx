/**
 * @module sidepanel/components/shared/RawExpressionWell
 * @description The raw-condition view {@link ClauseLedger} shows behind its
 * "Raw expression" toggle — the tenant's own EL text in a recessed well, plus the
 * whole-expression resolved value underneath it.
 *
 * An unevaluable expression's footer states the reason sentence in place of a
 * value; it never prints `false`. An absent `result` — a caller with no user in
 * scope — renders no footer row at all, which is a different fact from
 * "unevaluable" and gets no placeholder.
 *
 * `expression` is untrusted Okta rule text, rendered through
 * {@link RuleExpressionText}'s escaping and never logged.
 */
import React from 'react';
import RuleExpressionText, { type GroupNameResolver } from './RuleExpressionText';
import { UNEVALUABLE_REASON_TEXT } from '../../../shared/rules/unevaluableReasonText';
import type { RuleMatchResult } from '../../../shared/ruleEvaluator';

/** Props for {@link RawExpressionWell}. */
export interface RawExpressionWellProps {
  /** The rule's condition expression, exactly as `ClauseLedger` was given it. **Untrusted.** */
  expression: string;
  /**
   * The authoritative whole-expression verdict, as carried by
   * {@link module:shared/rules/explainExpression.RuleExplanationSummary.result}.
   * Drives the footer; never derived by re-reading the tree. Omit when there is no
   * user to evaluate against — the footer then renders nothing.
   */
  result?: RuleMatchResult;
  /** Names group ids inside the expression; absent, ids stay in their raw quoted form. */
  resolveGroupName?: GroupNameResolver;
}

/** The footer's value column: a literal `true`/`false`, or the withheld reason. */
function resolvedValueText(result: RuleMatchResult): string {
  if (result.outcome === 'match') return 'true';
  if (result.outcome === 'no-match') return 'false';
  return UNEVALUABLE_REASON_TEXT[result.reasonCode];
}

/**
 * The raw expression, in a recessed well, with the resolved-value footer.
 *
 * @example
 * ```tsx
 * <RawExpressionWell
 *   expression={expression}
 *   result={summary.result}
 *   resolveGroupName={resolveGroupName}
 * />
 * ```
 */
const RawExpressionWell: React.FC<RawExpressionWellProps> = ({
  expression,
  result,
  resolveGroupName,
}) => {
  const unevaluable = result?.outcome === 'unevaluable';

  return (
    <div className="bg-canvas overflow-x-auto rounded-md p-(--sp-card)">
      <RuleExpressionText text={expression} resolveGroupName={resolveGroupName} />
      {result && (
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-neutral-600">
          <span className="font-medium">Resolved value</span>
          <span className={`font-mono ${unevaluable ? '' : 'text-neutral-900'}`}>
            {resolvedValueText(result)}
          </span>
        </div>
      )}
    </div>
  );
};

export default RawExpressionWell;
