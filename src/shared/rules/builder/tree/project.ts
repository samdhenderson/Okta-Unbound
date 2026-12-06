/**
 * @module shared/rules/builder/tree/project
 * @description Projects a {@link RuleDoc}'s spanned parse into the expression editor's typed
 * tree ({@link TreeNode}).
 *
 * @remarks
 * - The tree is read off the AST through the same recognisers the explainer uses
 *   (`shared/rules/clauseShape`). Every node carries the span it would replace, so an edit is
 *   a text patch and text no edit touches never changes.
 * - An `&&`/`||` chain (any spelling) is one {@link GroupNode}, its operands flattened only
 *   through unparenthesised links, at any depth.
 * - On a boolean surface the root is always a group: a source that is not an and/or chain
 *   sits in an `implicit` ALL group of one (or none, when empty). On a value surface the
 *   root is the expression itself.
 * - `!`/`not`/`NOT` is a {@link NotNode}; a comparison (any spelling) a {@link CompareNode}
 *   whose sides are any value nodes; a `+` chain whose parts are all text or untyped, on a
 *   surface that offers concatenation, a {@link ConcatNode} (flattened only through
 *   unparenthesised links); a catalog call a {@link CallNode} whose arguments nest freely;
 *   a read from a surface source an {@link AttributeNode} (an internal-property accessor
 *   included); a scalar a {@link LiteralNode}; an array a {@link ListNode}; an index by a
 *   number literal (`x[0]`) an {@link IndexNode}; a ternary a {@link ConditionalNode};
 *   `a ?: b` an {@link ElvisNode}.
 * - Everything else is an {@link IslandNode} with a reason code. Text that does not parse is
 *   one `unparseable` island covering the whole source.
 * - Types are inferred bottom-up from catalog return types, the schema lookup and literals;
 *   a node nothing pins is `unknown`. Projection never throws.
 *
 * @see docs/rule-expression.md
 */

import {
  asBinaryExpression,
  asUnaryExpression,
  COMPARISON_OPERATORS,
  connectiveKindOf,
  type ClauseConnectiveKind,
} from '../../clauseShape';
import { SURFACES, type Surface } from '../../dialect/catalog';
import {
  RULE_CONJUNCTIVE_OPERATORS,
  RULE_DISJUNCTIVE_OPERATORS,
  RULE_NEGATION_OPERATORS,
} from '../../../ruleEvaluator';
import {
  isBraceList,
  COLLECTION_EXPRESSION,
  ELVIS_EXPRESSION,
  type ElvisExpression,
  type Span,
  type SpannedExpression,
} from '../../ruleParser';
import type jsep from 'jsep';
import type { RuleDoc } from '../document';
import {
  extentOf,
  islandOf,
  literalOf,
  prefixTokenOf,
  projectCall,
  projectIndex,
  projectList,
  projectMember,
  spansOf,
  type ProjectionContext,
} from './projectLeaf';
import { projectOieCall, projectOieMember } from './projectOie';
import type {
  AttributeTypeLookup,
  CompareNode,
  ConcatNode,
  ConditionalNode,
  ElvisNode,
  GroupNode,
  NotNode,
  TreeNode,
  TreeType,
} from './types';

/**
 * The operands of one group, flattening a same-kind chain only through
 * unparenthesised links — `a && b && c` is three operands, `a && (b && c)` two.
 */
function operandsOf(
  node: SpannedExpression,
  kind: ClauseConnectiveKind,
  into: SpannedExpression[],
): void {
  const binary = asBinaryExpression(node);
  if (!binary) {
    into.push(node);
    return;
  }
  for (const side of [binary.left, binary.right] as SpannedExpression[]) {
    if (!side.outer && connectiveKindOf(side) === kind) operandsOf(side, kind, into);
    else into.push(side);
  }
}

/** The span of the one token filling the gap between two extents. */
function tokenBetween(
  source: string,
  left: Span,
  right: Span,
  accepts: (t: string) => boolean,
): Span {
  const gap = source.slice(left[1], right[0]);
  const lead = gap.length - gap.trimStart().length;
  const token = gap.trim();
  if (!accepts(token)) throw new Error('tree: token gap invariant broken');
  return [left[1] + lead, left[1] + lead + token.length];
}

/** Project an and/or chain as a group. */
function projectGroup(
  node: SpannedExpression,
  kind: ClauseConnectiveKind,
  ctx: ProjectionContext,
): GroupNode {
  const operands: SpannedExpression[] = [];
  operandsOf(node, kind, operands);
  const tokenSet = kind === 'and' ? RULE_CONJUNCTIVE_OPERATORS : RULE_DISJUNCTIVE_OPERATORS;
  const tokens = operands
    .slice(1)
    .map((operand, i) =>
      tokenBetween(ctx.source, extentOf(operands[i]), extentOf(operand), (t) => tokenSet.has(t)),
    );
  return {
    kind: 'group',
    connective: kind === 'and' ? 'all' : 'any',
    children: operands.map((operand) => projectNode(operand, ctx)),
    tokens,
    implicit: false,
    type: 'boolean',
    ...spansOf(node),
  };
}

/** The concatenation token. */
const CONCAT_TOKEN = '+';

/**
 * The parts of one `+` chain, flattening only through unparenthesised links —
 * `a + b + c` is three parts, `a + (b + c)` two.
 */
function concatPartsOf(node: SpannedExpression, into: SpannedExpression[]): void {
  const binary = asBinaryExpression(node);
  if (!binary || binary.operator !== CONCAT_TOKEN) {
    into.push(node);
    return;
  }
  for (const side of [binary.left, binary.right] as SpannedExpression[]) {
    if (!side.outer && asBinaryExpression(side)?.operator === CONCAT_TOKEN) {
      concatPartsOf(side, into);
    } else {
      into.push(side);
    }
  }
}

/**
 * Whether a projected part keeps a `+` chain from being a concatenation: a
 * literal that is not a string (`1`, `true`, `null`), arithmetic of its own, or
 * a node whose type is known and is not text. An untyped part (an attribute the
 * schema does not type, a call returning `any`) is allowed — the evaluator
 * declines it for a user whose value is not text.
 */
function blocksConcat(part: TreeNode): boolean {
  if (part.kind === 'island') return part.reason === 'arithmetic';
  if (part.kind === 'literal') return typeof part.value !== 'string';
  return part.type !== 'string' && part.type !== 'unknown';
}

/** Project a `+` chain as a concatenation, or as an `arithmetic` island when a part is not text. */
function projectConcat(node: SpannedExpression, ctx: ProjectionContext): TreeNode {
  const operands: SpannedExpression[] = [];
  concatPartsOf(node, operands);
  const parts = operands.map((operand) => projectNode(operand, ctx));
  if (parts.some(blocksConcat)) return islandOf(node, 'arithmetic');
  const tokens = operands
    .slice(1)
    .map((operand, i) =>
      tokenBetween(ctx.source, extentOf(operands[i]), extentOf(operand), (t) => t === CONCAT_TOKEN),
    );
  const concat: ConcatNode = { kind: 'concat', parts, tokens, type: 'string', ...spansOf(node) };
  return concat;
}

/** Operators jsep reads that SpEL does not have. */
const JAVASCRIPT_ONLY: ReadonlySet<string> = new Set(['===', '!==']);

/** The comparisons that order their sides. */
const ORDERING_OPERATORS: ReadonlySet<string> = new Set(['gt', 'gte', 'lt', 'lte']);

/** Project a binary expression that is not a connective. */
function projectBinary(node: SpannedExpression, ctx: ProjectionContext): TreeNode {
  const binary = node as jsep.Expression as jsep.BinaryExpression;
  if (binary.operator === CONCAT_TOKEN && ctx.surface.operators.includes('concat')) {
    return projectConcat(node, ctx);
  }
  if (ctx.surface.dialect === 'oie' && JAVASCRIPT_ONLY.has(binary.operator)) {
    return islandOf(node, 'not-spel');
  }
  const operator = COMPARISON_OPERATORS.get(binary.operator);
  if (!operator) return islandOf(node, 'arithmetic');
  const left = binary.left as SpannedExpression;
  const right = binary.right as SpannedExpression;
  const leftNode = projectNode(left, ctx);
  const rightNode = projectNode(right, ctx);
  if (
    ctx.surface.dialect === 'oie' &&
    ORDERING_OPERATORS.has(operator) &&
    (leftNode.type === 'string' || rightNode.type === 'string')
  ) {
    return islandOf(node, 'string-ordering');
  }
  const compare: CompareNode = {
    kind: 'compare',
    operator,
    token: tokenBetween(ctx.source, extentOf(left), extentOf(right), (t) => t === binary.operator),
    left: leftNode,
    right: rightNode,
    type: 'boolean',
    ...spansOf(node),
  };
  return compare;
}

/** Project a unary expression: a negation, a negative number literal, or an island. */
function projectUnary(node: SpannedExpression, ctx: ProjectionContext): TreeNode {
  const unary = asUnaryExpression(node);
  if (!unary) return islandOf(node, 'other-syntax');
  if (RULE_NEGATION_OPERATORS.has(unary.operator)) {
    const not: NotNode = {
      kind: 'not',
      operand: projectNode(unary.argument as SpannedExpression, ctx),
      token: prefixTokenOf(node, unary.operator.length),
      type: 'boolean',
      ...spansOf(node),
    };
    return not;
  }
  return literalOf(node, ctx) ?? islandOf(node, 'arithmetic');
}

/** Project a ternary. Its type is its branches' when they agree. */
function projectConditional(node: SpannedExpression, ctx: ProjectionContext): ConditionalNode {
  const conditional = node as jsep.Expression as jsep.ConditionalExpression;
  const consequent = projectNode(conditional.consequent as SpannedExpression, ctx);
  const alternate = projectNode(conditional.alternate as SpannedExpression, ctx);
  const type: TreeType = consequent.type === alternate.type ? consequent.type : 'unknown';
  return {
    kind: 'conditional',
    test: projectNode(conditional.test as SpannedExpression, ctx),
    consequent,
    alternate,
    type,
    ...spansOf(node),
  };
}

/** Project an Elvis expression. Its type is its two sides' when they agree. */
function projectElvis(node: SpannedExpression, ctx: ProjectionContext): ElvisNode {
  const elvis = node as jsep.Expression as ElvisExpression;
  const value = projectNode(elvis.left as SpannedExpression, ctx);
  const fallback = projectNode(elvis.right as SpannedExpression, ctx);
  const type: TreeType = value.type === fallback.type ? value.type : 'unknown';
  return { kind: 'elvis', value, fallback, type, ...spansOf(node) };
}

/**
 * Whether a whitespace sequence is Okta's deprecated `matches` operator — the
 * bare word `matches` after the first operand (`user.title matches "^Eng"`),
 * which jsep, not knowing the operator, reads as a sequence of three.
 */
function usesMatchesOperator(node: SpannedExpression): boolean {
  const body = (node as jsep.Expression as jsep.Compound).body;
  return body.some(
    (part, i) =>
      i > 0 && part.type === 'Identifier' && (part as jsep.Identifier).name === 'matches',
  );
}

/** Project any node. */
function projectNode(node: SpannedExpression, ctx: ProjectionContext): TreeNode {
  const child = (inner: SpannedExpression): TreeNode => projectNode(inner, ctx);
  switch (node.type) {
    case 'BinaryExpression': {
      const kind = connectiveKindOf(node);
      return kind ? projectGroup(node, kind, ctx) : projectBinary(node, ctx);
    }
    case 'UnaryExpression':
      return projectUnary(node, ctx);
    case 'CallExpression':
      return ctx.surface.dialect === 'oie'
        ? projectOieCall(node, ctx, child)
        : projectCall(node, ctx, child);
    case 'MemberExpression':
      return (
        projectIndex(node, ctx, child) ??
        (ctx.surface.dialect === 'oie' ? projectOieMember(node, ctx) : projectMember(node, ctx))
      );
    case 'Literal':
      return literalOf(node, ctx) ?? islandOf(node, 'other-syntax');
    case 'ArrayExpression':
      // A `[…]` list is JavaScript's; SpEL's list literal is `{…}`.
      if (ctx.surface.dialect === 'oie' && !isBraceList(node)) return islandOf(node, 'not-spel');
      return projectList(node, child);
    case 'ConditionalExpression':
      return projectConditional(node, ctx);
    case ELVIS_EXPRESSION:
      return projectElvis(node, ctx);
    case COLLECTION_EXPRESSION:
      return islandOf(node, 'collection-operation');
    case 'Identifier':
    case 'ThisExpression':
      return islandOf(node, 'unknown-identifier');
    case 'Compound':
      return islandOf(node, usesMatchesOperator(node) ? 'matches-operator' : 'sequence');
    case 'SequenceExpression':
      return islandOf(node, 'sequence');
    default:
      return islandOf(node, 'other-syntax');
  }
}

/** The implicit root group around a non-chain clause, or around nothing. */
function implicitGroup(child: TreeNode | undefined, span: Span): GroupNode {
  return {
    kind: 'group',
    connective: 'all',
    children: child ? [child] : [],
    tokens: [],
    implicit: true,
    type: child ? child.type : 'unknown',
    span: child ? child.span : span,
    inner: child ? child.span : span,
  };
}

/** A whole-source island. */
function wholeIsland(source: string, reason: 'unparseable' | 'empty'): TreeNode {
  const whole: Span = [0, source.length];
  return { kind: 'island', reason, type: 'unknown', span: whole, inner: whole };
}

/**
 * Project a document into its typed expression tree.
 *
 * Never throws; every span lies within the source.
 *
 * @param doc - The document.
 * @param surface - The surface the expression is written for; it decides the
 *   sources and functions recognised, and whether the root is a group.
 * @param schema - Attribute types, when the org's schema is loaded. Without
 *   it every attribute is `unknown`.
 * @returns The root: an `unparseable` island when the source does not parse;
 *   otherwise, on a boolean surface, a group (`implicit` around a single clause
 *   or nothing), and on a value surface the expression itself (an `empty`
 *   island for an empty source).
 */
export function projectTree(
  doc: RuleDoc,
  surface: Surface,
  schema?: AttributeTypeLookup,
): TreeNode {
  const spec = SURFACES[surface];
  const boolean = spec.result === 'boolean';
  const { parse, source } = doc;
  if (!parse.ok) {
    if (parse.reasonCode !== 'empty') return wholeIsland(source, 'unparseable');
    return boolean ? implicitGroup(undefined, [0, source.length]) : wholeIsland(source, 'empty');
  }
  try {
    const ctx: ProjectionContext = { source, surface: spec, types: schema };
    const root = projectNode(parse.ast, ctx);
    // jsep drops a trailing `;`; SpEL has no statement separator, so on an
    // Identity Engine surface text after the expression makes it unparseable.
    if (spec.dialect === 'oie' && source.slice(root.span[1]).trim() !== '') {
      return wholeIsland(source, 'unparseable');
    }
    if (!boolean || (root.kind === 'group' && !root.implicit)) return root;
    return implicitGroup(root, root.span);
  } catch {
    // A broken span invariant (or a stack-exhausting tree) is shown as text,
    // never thrown into the editor.
    return wholeIsland(source, 'unparseable');
  }
}
