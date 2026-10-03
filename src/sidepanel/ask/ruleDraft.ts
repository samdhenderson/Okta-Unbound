/**
 * @module sidepanel/ask/ruleDraft
 * @description The rule expression Build drafts from a predicate, and the one
 * reading of an expression it trusts: a single `user.<attr> == "<value>"`.
 *
 * **Never guess the language.** Okta's EL reference documents a string in
 * either quote (`'Hello world'` is a String constant) and reads a backslash
 * inside one literally (`"XDOMAIN\" + …` returns `XDOMAIN\wchurchill`). It
 * documents no escape for the quote itself. So a value is drafted in double
 * quotes, or in single quotes when it holds a double quote — and a value holding
 * both is not drafted at all, rather than written with an escape that might
 * mean something else to Okta.
 *
 * Reading is done by the rule evaluator's own parser (`parseRuleExpression`),
 * so the draft is proven to parse back to exactly the predicate it came from,
 * and an existing rule counts as the same condition only when it parses to the
 * same single comparison. Nothing here compares expression text.
 */
import type jsep from 'jsep';
import { parseRuleExpression } from '../../shared/ruleEvaluator';
import { isWellFormedPredicate, type AttrPredicate } from './slots';

/**
 * The value as an Okta string literal: double-quoted unless it holds a double
 * quote, then single-quoted. `null` for a value holding both, which no
 * documented spelling can carry.
 */
function quoted(value: string): string | null {
  if (!value.includes('"')) return `"${value}"`;
  if (!value.includes("'")) return `'${value}'`;
  return null;
}

/**
 * The expression a rule for this predicate would carry, proven to read back to
 * exactly that predicate.
 *
 * @returns The expression, or `null` when the predicate cannot be written
 * without an escape Okta does not document.
 */
export function draftExpression(predicate: AttrPredicate): string | null {
  if (!isWellFormedPredicate(predicate)) return null;
  const literal = quoted(predicate.value);
  if (literal === null) return null;
  const expression = `user.${predicate.attr}==${literal}`;
  const readBack = equalityOf(expression);
  return readBack !== null && samePredicate(readBack, predicate) ? expression : null;
}

/** The equality operators the evaluator reads as `==`. */
const EQUALS = new Set(['==', '===', 'eq']);

/** `user.<attr>`, as a bare, non-computed member access. */
function userAttribute(node: jsep.Expression): string | null {
  if (node.type !== 'MemberExpression') return null;
  const member = node as jsep.MemberExpression;
  if (member.computed || member.object.type !== 'Identifier') return null;
  if ((member.object as jsep.Identifier).name !== 'user') return null;
  if (member.property.type !== 'Identifier') return null;
  return (member.property as jsep.Identifier).name;
}

/** A string literal's value. */
function stringLiteral(node: jsep.Expression): string | null {
  if (node.type !== 'Literal') return null;
  const { value } = node as jsep.Literal;
  return typeof value === 'string' ? value : null;
}

/**
 * The predicate an expression states, when it is exactly one equality between
 * a user attribute and a string — in either order. Anything more (a second
 * clause, a function, a negation) is not this reading, and is `null`.
 */
export function equalityOf(expression: string): AttrPredicate | null {
  const parsed = parseRuleExpression(expression);
  if (!parsed.ok || parsed.ast.type !== 'BinaryExpression') return null;
  const { operator, left, right } = parsed.ast as jsep.BinaryExpression;
  if (!EQUALS.has(operator)) return null;
  const attr = userAttribute(left) ?? userAttribute(right);
  const value = stringLiteral(right) ?? stringLiteral(left);
  return attr !== null && value !== null ? { attr, op: 'eq', value } : null;
}

/** Whether two predicates state the same comparison. */
export const samePredicate = (a: AttrPredicate, b: AttrPredicate): boolean =>
  a.attr === b.attr && a.value === b.value;
