/**
 * @module shared/rules/builder/tree/precedence
 * @description How tightly a node's text binds, and how tightly a slot needs it to. This is
 * the one test the printer and the edits share for where parentheses go.
 *
 * @remarks
 * - Precedences are jsep's (`binaryPrecedenceOf`): `||` 1, `&&` 2, `==` 6, `<` 7, `+` 9,
 *   with the word spellings alongside their symbols.
 * - A ternary binds at 0 and a sequence at -1. An atom, a call, a negation or anything
 *   already parenthesised binds at `Infinity`.
 * - A text fits a slot when its binding is at least the slot's need; otherwise it is
 *   parenthesised.
 * - Needs are written so equal precedence fits only where jsep's left associativity keeps
 *   the shape (the left side of a comparison), and never inside a group or a concatenation,
 *   where a same-kind chain would flatten into its parent.
 *
 * @see docs/rule-expression.md
 */

import type { ComparisonOperator } from '../../clauseShape';
import {
  binaryPrecedenceOf,
  ELVIS_EXPRESSION,
  parseRuleSource,
  type SpannedExpression,
} from '../../ruleParser';
import type { GroupKind, TreeNode } from './types';

/** The canonical token for each connective kind. */
export const CONNECTIVE_TOKEN: Readonly<Record<GroupKind, string>> = { all: '&&', any: '||' };

/** The canonical symbol for each comparison. */
export const COMPARISON_SYMBOL: Readonly<Record<ComparisonOperator, string>> = {
  eq: '==',
  ne: '!=',
  lt: '<',
  lte: '<=',
  gt: '>',
  gte: '>=',
};

/** jsep's precedence of a binary token; `0` for one jsep does not know. */
export function tokenPrecedence(token: string): number {
  return binaryPrecedenceOf(token) ?? 0;
}

/** The precedence of a connective kind (every spelling of a kind shares it). */
export function groupPrecedence(kind: GroupKind): number {
  return tokenPrecedence(CONNECTIVE_TOKEN[kind]);
}

/** The canonical (and only) concatenation token. */
export const CONCAT_SYMBOL = '+';

/** The precedence of a concatenation's `+`. */
export function concatPrecedence(): number {
  return tokenPrecedence(CONCAT_SYMBOL);
}

/** The precedence of a comparison (every spelling of one shares it). */
export function comparePrecedence(operator: ComparisonOperator): number {
  return tokenPrecedence(COMPARISON_SYMBOL[operator]);
}

/** How tightly a parsed node binds as an operand. */
function bindsOfParsed(node: SpannedExpression): number {
  if (node.outer) return Infinity;
  switch (node.type) {
    case 'BinaryExpression':
      return tokenPrecedence((node as { operator?: string }).operator ?? '');
    case 'ConditionalExpression':
    case ELVIS_EXPRESSION:
      return 0;
    case 'Compound':
    case 'SequenceExpression':
      return -1;
    default:
      return Infinity;
  }
}

/**
 * How tightly a text binds as an operand. Text that does not parse binds at
 * `-Infinity`, so nothing ever treats it as safe to splice unparenthesised.
 *
 * @param text - Expression text.
 * @returns jsep precedence (higher binds tighter).
 */
export function bindsOfText(text: string): number {
  const parsed = parseRuleSource(text);
  return parsed.ok ? bindsOfParsed(parsed.ast) : -Infinity;
}

/**
 * How tightly a projected node's text binds as an operand.
 *
 * @param node - A node from `projectTree`.
 * @param source - The text it was projected from.
 * @returns jsep precedence; `Infinity` for an atom or a parenthesised node.
 */
export function bindsOf(node: TreeNode, source: string): number {
  if (node.span[0] !== node.inner[0] || node.span[1] !== node.inner[1]) return Infinity;
  switch (node.kind) {
    case 'group':
      if (node.implicit) return node.children[0] ? bindsOf(node.children[0], source) : Infinity;
      return groupPrecedence(node.connective);
    case 'compare':
      return comparePrecedence(node.operator);
    case 'concat':
      return concatPrecedence();
    case 'conditional':
    case 'elvis':
      return 0;
    case 'island':
      return bindsOfText(source.slice(node.inner[0], node.inner[1]));
    default:
      return Infinity;
  }
}

/** The fields of a parent node a slot's need depends on. Tree and draft nodes both fit. */
export interface SlotParent {
  readonly kind: string;
  readonly connective?: GroupKind;
  readonly operator?: ComparisonOperator;
  readonly implicit?: boolean;
  readonly form?: 'method' | 'criteria';
}

/**
 * How tightly a text must bind to stand unparenthesised as a parent's child at
 * an index.
 *
 * @param parent - The parent (`null` for the root).
 * @param index - The child's index, in `childrenOf` order.
 * @returns The minimum binding; compare with `>=`.
 */
export function slotNeed(parent: SlotParent | null, index: number): number {
  if (!parent) return -Infinity;
  switch (parent.kind) {
    case 'group':
      return parent.implicit || !parent.connective
        ? -Infinity
        : groupPrecedence(parent.connective) + 0.5;
    case 'not':
      return Infinity;
    case 'compare':
      if (!parent.operator) return Infinity;
      return comparePrecedence(parent.operator) + (index === 0 ? 0 : 0.5);
    case 'concat':
      return concatPrecedence() + 0.5;
    case 'call':
      // A method's receiver (`(a + b).toLowerCase()`) must be an atom.
      return parent.form === 'method' && index === 0 ? Infinity : -0.5;
    case 'list':
      return -0.5;
    case 'index':
      // The list read from must be an atom; inside the brackets anything fits.
      return index === 0 ? Infinity : -0.5;
    case 'conditional':
    case 'elvis':
      return 0.5;
    default:
      return -Infinity;
  }
}

/**
 * A text fitted to a slot: parenthesised when it binds looser than the slot
 * needs.
 *
 * @param text - The text.
 * @param binds - How tightly it binds.
 * @param need - The slot's need.
 * @returns The text, parenthesised where needed.
 */
export function fit(text: string, binds: number, need: number): string {
  return binds >= need ? text : `(${text})`;
}
