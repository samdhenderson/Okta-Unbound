/**
 * @module sidepanel/components/shared/ruleValueText
 * @description Display text for one rule value. It is shared by the operand in a clause
 * sentence (`ClausePhrase`), the value on a clause's evidence line (`ClauseLedgerClause`),
 * and an attribute's display name.
 *
 * @remarks
 * - Values are untrusted tenant data. The output is plain text that React escapes. It is
 *   never markup and never logged.
 *
 * @see docs/rule-expression.md
 */
import type { RuleExprValue } from '../../../shared/ruleEvaluator';

/**
 * Render one rule value: strings keep their quotes, `null` prints as `null`, and a
 * multi-valued attribute joins its entries. It never goes through `String(value)`, which would
 * make `["a","b"]` indistinguishable from the single string `"a,b"`.
 *
 * @param value - The value to render. **Untrusted/PII:** render escaped, never log.
 * @returns The display text for the value.
 */
export function formatRuleValue(value: RuleExprValue): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return value.map(formatRuleValue).join(', ');
  return typeof value === 'string' ? JSON.stringify(value) : String(value);
}

/**
 * The attribute's name as a reader says it: `user.department` → `department`,
 * `user["cost center"]` → `cost center`. A path in neither shape is printed
 * verbatim rather than trimmed by guesswork.
 *
 * @param path - A subject's display path. **Untrusted:** render escaped, never log.
 * @returns The name to show.
 */
export function attributeDisplayName(path: string): string {
  const dotted = /^user\.(.+)$/.exec(path);
  if (dotted?.[1]) return dotted[1];
  const computed = /^user\[(".*")\]$/.exec(path);
  if (computed?.[1]) {
    try {
      const parsed: unknown = JSON.parse(computed[1]);
      if (typeof parsed === 'string') return parsed;
    } catch {
      // Fall through: an unparseable key is printed as written rather than guessed at.
    }
  }
  return path;
}
