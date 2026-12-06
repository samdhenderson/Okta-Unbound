/**
 * @module shared/rules/builder/lint/walk
 * @description Tree helpers the lint families share: a walk with ancestors, the clause list of a
 * condition, the local "remove this clause" patch, the schema's attribute types, and the
 * `attribute <op> literal` comparisons the type lints read.
 *
 * @remarks
 * - Pure and syntax-only. Every name and literal handed back is tenant data.
 *
 * @see docs/rule-builder.md
 */

import {
  asBinaryExpression,
  asLiteral,
  asMemberExpression,
  asUnaryExpression,
  attributeNameOf,
  attributePathOf,
  COMPARISON_OPERATORS,
  connectiveKindOf,
  type ComparisonOperator,
} from '../../clauseShape';
import { RULE_NEGATION_OPERATORS } from '../../../ruleEvaluator';
import type { OktaUserProfileSchema } from '../../../schemas/okta';
import type { Span, SpannedExpression } from '../../ruleParser';
import type { RuleDoc } from '../document';
import type { TextPatch } from '../patch';

/** A spanned node's range including any enclosing parentheses. */
export function extentOf(node: SpannedExpression): Span {
  return node.outer ?? node.span;
}

/** Whether a property value is a child node (an object with a string `type`). */
function isNode(value: unknown): value is SpannedExpression {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    typeof (value as { type: unknown }).type === 'string'
  );
}

/** A node's direct children, in source order. */
function childrenOf(node: SpannedExpression): SpannedExpression[] {
  const children: SpannedExpression[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'span' || key === 'outer') continue;
    for (const child of Array.isArray(value) ? value : [value]) {
      if (isNode(child)) children.push(child);
    }
  }
  return children.sort((a, b) => extentOf(a)[0] - extentOf(b)[0]);
}

/**
 * Visit every node, root first, with its ancestors (outermost first).
 *
 * @param root - A tree from `parseRuleSource`.
 * @param visit - Called once per node.
 */
export function walkNodes(
  root: SpannedExpression,
  visit: (node: SpannedExpression, ancestors: readonly SpannedExpression[]) => void,
): void {
  const stack: { node: SpannedExpression; ancestors: readonly SpannedExpression[] }[] = [
    { node: root, ancestors: [] },
  ];
  for (let item = stack.pop(); item; item = stack.pop()) {
    const { node, ancestors } = item;
    visit(node, ancestors);
    const inner = [...ancestors, node];
    const children = childrenOf(node);
    for (let i = children.length - 1; i >= 0; i--)
      stack.push({ node: children[i], ancestors: inner });
  }
}

/**
 * The condition's clauses: the operands reached by descending through `and`
 * / `or` connectives, and through a negation wrapped around a connective.
 * A tree with no connective is one clause.
 *
 * @param root - A tree from `parseRuleSource`.
 * @returns The clauses, in source order.
 */
export function clausesOf(root: SpannedExpression): SpannedExpression[] {
  const binary = asBinaryExpression(root);
  if (binary && connectiveKindOf(root)) {
    return [
      ...clausesOf(binary.left as SpannedExpression),
      ...clausesOf(binary.right as SpannedExpression),
    ];
  }
  const unary = asUnaryExpression(root);
  if (unary && RULE_NEGATION_OPERATORS.has(unary.operator) && connectiveKindOf(unary.argument)) {
    return clausesOf(unary.argument as SpannedExpression);
  }
  return [root];
}

/** Whether a node is the boolean literal `value`. */
function isBooleanLiteral(node: SpannedExpression, value: boolean): boolean {
  const literal = asLiteral(node);
  return literal !== undefined && literal.value === value;
}

/**
 * Whether an ancestor above the removed clause's connective passes its
 * operand's truth through unchanged. Only another `and` / `or`, and a
 * comparison with `== true` / `!= false`, provably do. A negation (`!`,
 * `not`) inverts it, so deleting a clause beneath one moves the condition
 * the opposite way from the one the deletion reads as; any other wrapper
 * (`!= true`, `== false`, a comparison with a non-literal, a call, a
 * ternary) is not provably polarity-preserving either.
 */
function preservesPolarity(ancestor: SpannedExpression, child: SpannedExpression): boolean {
  if (connectiveKindOf(ancestor)) return true;
  const binary = asBinaryExpression(ancestor);
  if (!binary) return false;
  const operator = COMPARISON_OPERATORS.get(binary.operator);
  const other = (binary.left === child ? binary.right : binary.left) as SpannedExpression;
  return (
    (operator === 'eq' && isBooleanLiteral(other, true)) ||
    (operator === 'ne' && isBooleanLiteral(other, false))
  );
}

/**
 * The patch that removes the clause holding a node (the operand of the
 * nearest `and` / `or` above it) together with the connective joining it to
 * its sibling. A local span edit, not a tree edit: it deletes text
 * only, so every byte outside the deleted range is kept.
 *
 * Offered only when every ancestor between that connective and the root
 * preserves polarity: under a negation, `NOT (a AND b)` minus `b` is
 * `NOT (a)`, a strictly narrower condition, not the looser one deleting a
 * conjunct reads as.
 *
 * @param node - The node whose clause goes.
 * @param ancestors - The node's ancestors, outermost first (from {@link walkNodes}).
 * @returns The patch, or `null` when no connective sits above the node (the
 *   clause is the whole condition, and removing it would leave nothing) or
 *   when a negation (or any wrapper not provably polarity-preserving) sits
 *   between that connective and the root.
 */
export function removeClausePatch(
  node: SpannedExpression,
  ancestors: readonly SpannedExpression[],
): TextPatch | null {
  let child = node;
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const parent = ancestors[i];
    const binary = asBinaryExpression(parent);
    if (binary && connectiveKindOf(parent)) {
      for (let j = i; j > 0; j--) {
        if (!preservesPolarity(ancestors[j - 1], ancestors[j])) return null;
      }
      const left = extentOf(binary.left as SpannedExpression);
      const right = extentOf(binary.right as SpannedExpression);
      return binary.left === child
        ? { start: left[0], end: right[0], text: '' }
        : { start: left[1], end: right[1], text: '' };
    }
    child = parent;
  }
  return null;
}

/**
 * The schema's attribute types, base then custom; a custom property never
 * overrides a base one of the same name.
 *
 * @param schema - The org's default user-profile schema.
 * @returns Property name → its JSON-schema `type` (`undefined` when the schema gives none).
 */
export function schemaTypes(schema: OktaUserProfileSchema): Map<string, string | undefined> {
  const types = new Map<string, string | undefined>();
  for (const block of [schema.definitions?.base, schema.definitions?.custom]) {
    for (const [name, property] of Object.entries(block?.properties ?? {})) {
      if (!types.has(name)) types.set(name, property.type);
    }
  }
  return types;
}

/** A literal operand as the type lints read it. */
export type LiteralOperand =
  | { readonly kind: 'string'; readonly value: string; readonly node: SpannedExpression }
  | { readonly kind: 'number'; readonly value: number; readonly node: SpannedExpression }
  | { readonly kind: 'boolean'; readonly value: boolean; readonly node: SpannedExpression };

/** A string, number (with an optional unary minus) or boolean literal, or `undefined`. */
function literalOperandOf(node: SpannedExpression): LiteralOperand | undefined {
  const literal = asLiteral(node);
  if (literal) {
    const { value } = literal;
    if (typeof value === 'string') return { kind: 'string', value, node };
    if (typeof value === 'number') return { kind: 'number', value, node };
    if (typeof value === 'boolean') return { kind: 'boolean', value, node };
    return undefined;
  }
  const unary = asUnaryExpression(node);
  if (unary && unary.operator === '-') {
    const inner = asLiteral(unary.argument);
    if (inner && typeof inner.value === 'number')
      return { kind: 'number', value: -inner.value, node };
  }
  return undefined;
}

/** A bare `user.<attribute>` compared with a literal. */
export interface AttributeComparison {
  /** The attribute's name (`department`). */
  readonly attribute: string;
  /** The `user.*` read. */
  readonly subject: SpannedExpression;
  /** The literal it is compared with. */
  readonly literal: LiteralOperand;
  /** The operator, normalised so the attribute reads on the left. */
  readonly operator: ComparisonOperator;
  /** The comparison node itself. */
  readonly node: SpannedExpression;
}

/** `a < b` read from `b`'s side. */
const MIRRORED: Readonly<Record<ComparisonOperator, ComparisonOperator>> = {
  eq: 'eq',
  ne: 'ne',
  lt: 'gt',
  lte: 'gte',
  gt: 'lt',
  gte: 'lte',
};

/**
 * Every comparison in the tree between a bare `user.*` read and a literal,
 * either way round. A transformed subject (`String.len(user.x)`) is not one:
 * its type is the transform's, not the attribute's.
 *
 * @param doc - A document whose source parses.
 * @returns The comparisons, in source order.
 */
export function attributeComparisons(doc: RuleDoc): AttributeComparison[] {
  if (!doc.parse.ok) return [];
  const found: AttributeComparison[] = [];
  walkNodes(doc.parse.ast, (node) => {
    const binary = asBinaryExpression(node);
    const operator = binary ? COMPARISON_OPERATORS.get(binary.operator) : undefined;
    if (!binary || !operator) return;
    const left = binary.left as SpannedExpression;
    const right = binary.right as SpannedExpression;
    const sides: [SpannedExpression, SpannedExpression, ComparisonOperator][] = [
      [left, right, operator],
      [right, left, MIRRORED[operator]],
    ];
    for (const [subject, other, op] of sides) {
      const attribute = attributePathOf(subject) ? attributeNameOf(subject) : undefined;
      const literal = literalOperandOf(other);
      if (attribute !== undefined && literal) {
        found.push({ attribute, subject, literal, operator: op, node });
        return;
      }
    }
  });
  return found;
}

/** Whether a node is the callee of a call (`user.getInternalProperty` in `user.getInternalProperty(…)`). */
export function isCallee(
  node: SpannedExpression,
  ancestors: readonly SpannedExpression[],
): boolean {
  const parent = ancestors[ancestors.length - 1];
  return parent !== undefined && parent.type === 'CallExpression' && parent.callee === node;
}

/** A `user.*` read: its attribute name and the span of the name as written. */
export interface AttributeRead {
  readonly attribute: string;
  readonly node: SpannedExpression;
  /** The identifier (dotted form) or the string literal (computed form) naming the attribute. */
  readonly nameSpan: Span;
  readonly computed: boolean;
}

/**
 * Every single-level `user.*` read that is not a call's callee.
 *
 * @param doc - A document whose source parses.
 * @returns The reads, in source order.
 */
export function attributeReads(doc: RuleDoc): AttributeRead[] {
  if (!doc.parse.ok) return [];
  const reads: AttributeRead[] = [];
  walkNodes(doc.parse.ast, (node, ancestors) => {
    const member = asMemberExpression(node);
    if (!member || isCallee(node, ancestors)) return;
    const attribute = attributeNameOf(node);
    if (attribute === undefined) return;
    const property = member.property as SpannedExpression;
    reads.push({ attribute, node, nameSpan: property.span, computed: member.computed });
  });
  return reads;
}
