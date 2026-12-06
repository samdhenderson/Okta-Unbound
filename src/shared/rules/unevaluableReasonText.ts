/**
 * @module shared/rules/unevaluableReasonText
 * @description Plain-language sentences for the reasons a rule expression could not be
 * evaluated here. Reach for it to say why a clause was not evaluated.
 *
 * @remarks
 * - Shared so `ClauseLedger`, the blast-radius report and every other consumer say the same
 *   thing about the same reason code.
 * - No sentence reads as "the user did not qualify": a clause this panel declines to evaluate
 *   is not evaluated, never failed. Rendering them in a danger palette would restate in colour
 *   what the words avoid saying.
 * - Reason codes are non-sensitive constants. The expression text and resolved values beside
 *   them are end-user-controllable tenant data and must never be logged.
 */
import type { RuleUnevaluableReason } from '../ruleEvaluator';

/** Reason code → the sentence shown to an admin. */
export const UNEVALUABLE_REASON_TEXT: Record<RuleUnevaluableReason, string> = {
  empty: 'This rule carries no condition expression, so there was nothing to check.',
  'too-long': 'The condition is longer than this panel will analyze.',
  'parse-error': 'The condition could not be parsed here.',
  'unsupported-operator': 'Uses an operator this panel cannot evaluate.',
  'concat-non-string':
    'Joins with +, but one side is not text, and Okta does not document what + does then, so the check was not run.',
  'group-membership-fn': "Needs the user's full group list, which this panel does not have.",
  'regex-unsupported-syntax':
    'Matches group names with a regular expression using syntax this panel does not implement, so it was not run.',
  'regex-too-complex':
    'The group-name regular expression is past the size this panel will run, so it was not run.',
  'unknown-fn': 'Calls a function this panel cannot evaluate.',
  'fn-arity': 'Calls a function with an unexpected number of arguments.',
  'unsupported-node': 'Uses a form of expression this panel cannot evaluate.',
  'operand-type': "A value's type does not fit the comparison, so no verdict was reached.",
  'negation-operand-type':
    'Negates text, a number or a list; Okta does not document what ! does with one, so no verdict is given.',
  'negated-null':
    'Negates a value this user does not have. Okta cannot evaluate that, reports nothing, and does not match the user.',
  'field-not-fetched':
    'Reads an Okta account field this panel did not load for this user, so the check was not run.',
  'not-a-boolean': 'Does not resolve to true or false on its own.',
  'index-out-of-range':
    'Reads a list item by a position the list does not have; Okta does not document what that returns, so no verdict was reached.',
  'index-not-integer':
    'Reads a list item by a position that is not a whole number, so no verdict was reached.',
  'index-on-null':
    'Reads an item from a list the user holds no value for; Okta does not document what that returns, so no verdict was reached.',
  'walk-failed': 'The condition was too deeply nested to analyze.',
};

/**
 * The sentence for one reason code. {@link RuleUnevaluableReason} can grow in
 * `ruleEvaluator`, so a missing entry degrades to a vague-but-true sentence rather
 * than rendering `undefined` at an admin.
 *
 * @param reason - The reason code, or `undefined` when none was reported.
 * @returns A complete sentence, always.
 */
export function unevaluableReasonText(reason: RuleUnevaluableReason | undefined): string {
  if (reason === undefined) return 'This panel could not evaluate the condition.';
  return UNEVALUABLE_REASON_TEXT[reason] ?? 'This panel could not evaluate the condition.';
}
