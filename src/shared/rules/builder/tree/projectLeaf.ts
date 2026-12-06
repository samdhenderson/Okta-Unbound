/**
 * @module shared/rules/builder/tree/projectLeaf
 * @description Projects the value-shaped nodes of a spanned parse (attribute reads, calls,
 * literals and lists) into tree nodes, for `projectTree`.
 *
 * @remarks
 * - Recognition is exact or an island: a shape the surface does not know is kept as written
 *   with a reason code, never approximated.
 * - Attribute types come from the supplied schema lookup and call types from the catalog;
 *   neither is ever guessed.
 *
 * @see docs/rule-expression.md
 */

import type jsep from 'jsep';
import {
  asCallExpression,
  asIdentifier,
  asLiteral,
  asMemberExpression,
  calleeNameOf,
} from '../../clauseShape';
import {
  catalogNameOf,
  FUNCTION_CATALOG,
  SOURCE_IDS,
  type CatalogName,
  type CatalogValueType,
  type RefusalReason,
  type SourceId,
  type SurfaceSpec,
} from '../../dialect/catalog';
import { isBraceList, spanOf, type Span, type SpannedExpression } from '../../ruleParser';
import type {
  AttributeNode,
  AttributeTypeLookup,
  CallNode,
  IslandNode,
  IndexNode,
  IslandReason,
  ListNode,
  LiteralNode,
  TreeNode,
  TreeType,
} from './types';

/** What projection reads besides the node: the source text, the surface, the schema. */
export interface ProjectionContext {
  readonly source: string;
  readonly surface: SurfaceSpec;
  readonly types?: AttributeTypeLookup;
}

/** Projects a child node: the dispatcher in `project.ts`, passed in to keep imports acyclic. */
export type ProjectChild = (node: SpannedExpression) => TreeNode;

/** A spanned node's extent, parentheses included. */
export function extentOf(node: SpannedExpression): Span {
  return node.outer ?? node.span;
}

/** The two spans every node carries. */
export function spansOf(node: SpannedExpression): { readonly span: Span; readonly inner: Span } {
  return { span: extentOf(node), inner: node.span };
}

/** An island over a node. */
export function islandOf(node: SpannedExpression, reason: IslandReason): IslandNode {
  return { kind: 'island', reason, type: 'unknown', ...spansOf(node) };
}

/** A catalog type as a tree type: `any` pins nothing. */
function treeTypeOf(type: CatalogValueType): TreeType {
  return type === 'any' ? 'unknown' : type;
}

/** Whether a name is one of the catalog's source ids. */
function isSourceId(name: string): name is SourceId {
  return (SOURCE_IDS as readonly string[]).includes(name);
}

/** The surface source a member read starts from, or why it has none. */
function sourceOf(
  object: jsep.Expression,
  ctx: ProjectionContext,
): SourceId | 'outside-sources' | 'unsupported-member' {
  const identifier = asIdentifier(object);
  if (!identifier) return 'unsupported-member';
  const name = identifier.name;
  return isSourceId(name) && ctx.surface.sources.includes(name) ? name : 'outside-sources';
}

/** An attribute read's type from the schema lookup. */
function attributeType(source: SourceId, path: string, ctx: ProjectionContext): TreeType {
  return ctx.types?.(source, path) ?? 'unknown';
}

/**
 * A member read: `source.name` or `source["key"]`, from a source the surface
 * offers. Anything deeper or stranger is an island.
 *
 * @param node - A `MemberExpression`.
 * @param ctx - The projection context.
 * @returns The attribute node, or an island saying why it is not one.
 */
export function projectMember(node: SpannedExpression, ctx: ProjectionContext): TreeNode {
  const member = asMemberExpression(node);
  if (!member) return islandOf(node, 'other-syntax');
  if (member.optional === true) return islandOf(node, 'unsupported-member');
  const source = sourceOf(member.object, ctx);
  if (source === 'outside-sources' || source === 'unsupported-member') {
    return islandOf(node, source);
  }
  let path: string | undefined;
  if (member.computed) {
    const key = asLiteral(member.property)?.value;
    path = typeof key === 'string' ? key : undefined;
  } else {
    path = asIdentifier(member.property)?.name;
  }
  if (path === undefined) return islandOf(node, 'unsupported-member');
  const attribute: AttributeNode = {
    kind: 'attribute',
    source,
    path,
    ...(member.computed ? { computed: true as const } : {}),
    type: attributeType(source, path, ctx),
    ...spansOf(node),
  };
  return attribute;
}

/**
 * `<source>.<accessor>("<name>")` for an internal property the surface
 * declares, as an attribute; the same accessor with anything else as an
 * island; `undefined` when the call is not an accessor call at all.
 */
function internalPropertyOf(
  node: SpannedExpression,
  call: jsep.CallExpression,
  ctx: ProjectionContext,
): TreeNode | undefined {
  const callee = asMemberExpression(call.callee);
  if (!callee || callee.computed) return undefined;
  const object = asIdentifier(callee.object)?.name;
  const accessor = asIdentifier(callee.property)?.name;
  if (object === undefined || accessor === undefined || !isSourceId(object)) return undefined;
  if (!ctx.surface.sources.includes(object)) return undefined;
  const declared = ctx.surface.internalProperties.filter(
    (property) => property.source === object && property.accessor === accessor,
  );
  if (declared.length === 0) return undefined;
  const argument = call.arguments.length === 1 ? asLiteral(call.arguments[0])?.value : undefined;
  const property = declared.find((candidate) => candidate.name === argument);
  if (!property) return islandOf(node, 'unknown-internal-property');
  // The catalog gives an internal property no value type, so none is claimed.
  return {
    kind: 'attribute',
    source: object,
    internal: property.name,
    type: 'unknown',
    ...spansOf(node),
  };
}

/** The refusal reason a surface gives a catalog entry, if any. */
function refusalOf(name: CatalogName, ctx: ProjectionContext): RefusalReason | undefined {
  const refused: Readonly<Partial<Record<CatalogName, RefusalReason>>> = ctx.surface.refused;
  return refused[name];
}

/** A catalog entry's result type: a namespace pins none. */
function returnTypeOf(name: CatalogName): TreeType {
  const entry = FUNCTION_CATALOG[name];
  return entry.kind === 'namespace' ? 'unknown' : treeTypeOf(entry.returns);
}

/**
 * A call: an internal-property read, a catalog function with its arguments
 * projected as value nodes, or an island `unknown-function`.
 *
 * @param node - A `CallExpression`.
 * @param ctx - The projection context.
 * @param project - Projects each argument.
 * @returns The node.
 */
export function projectCall(
  node: SpannedExpression,
  ctx: ProjectionContext,
  project: ProjectChild,
): TreeNode {
  const call = asCallExpression(node);
  if (!call) return islandOf(node, 'other-syntax');
  const internal = internalPropertyOf(node, call, ctx);
  if (internal) return internal;
  if (call.optional === true) return islandOf(node, 'unknown-function');
  const callee = calleeNameOf(call);
  const name = callee === undefined ? undefined : catalogNameOf(callee);
  if (callee === undefined || name === undefined) return islandOf(node, 'unknown-function');
  const type = returnTypeOf(name);
  const refused = refusalOf(name, ctx);
  const result: CallNode = {
    kind: 'call',
    name,
    callee,
    args: call.arguments.map((argument) => project(argument as SpannedExpression)),
    role: type === 'boolean' ? 'test' : 'value',
    type,
    ...spansOf(node),
    ...(refused ? { refused } : {}),
  };
  return result;
}

/** The tree type of a literal value. */
function literalType(value: unknown): TreeType {
  if (typeof value === 'string') return 'string';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  return 'unknown';
}

/**
 * A scalar literal. A minus applied directly to a number literal gives the negative number
 * as one literal (`-5`), which the evaluator also reads as a number.
 *
 * @param node - A `Literal`, or a unary minus over one.
 * @param ctx - The projection context.
 * @returns The literal, or `undefined` when the node is not one.
 */
export function literalOf(
  node: SpannedExpression,
  ctx: ProjectionContext,
): LiteralNode | undefined {
  const raw = ctx.source.slice(node.span[0], node.span[1]);
  const literal = asLiteral(node);
  if (literal) {
    const { value } = literal;
    if (
      typeof value !== 'string' &&
      typeof value !== 'number' &&
      typeof value !== 'boolean' &&
      value !== null
    ) {
      return undefined;
    }
    return { kind: 'literal', value, raw, type: literalType(value), ...spansOf(node) };
  }
  if (node.type !== 'UnaryExpression') return undefined;
  const unary = node as jsep.Expression as jsep.UnaryExpression;
  const argument = unary.argument as SpannedExpression;
  const magnitude = asLiteral(argument)?.value;
  if (unary.operator !== '-' || argument.outer || typeof magnitude !== 'number') return undefined;
  return { kind: 'literal', value: -magnitude, raw, type: 'number', ...spansOf(node) };
}

/**
 * An array literal, in braces (`{1, 2}`) or square brackets (`[1, 2]`), with
 * which one was written. A hole (`[1,,2]`) makes the whole list an island.
 *
 * @param node - An `ArrayExpression`.
 * @param project - Projects each item.
 * @returns The list, or an island.
 */
export function projectList(node: SpannedExpression, project: ProjectChild): TreeNode {
  const elements = (node as jsep.Expression as jsep.ArrayExpression).elements;
  if (elements.some((element) => !element)) return islandOf(node, 'other-syntax');
  const list: ListNode = {
    kind: 'list',
    items: elements.map((element) => project(element as SpannedExpression)),
    brace: isBraceList(node),
    type: 'array',
    ...spansOf(node),
  };
  return list;
}

/**
 * An index read (`user.roles[0]`, `{"a", "b"}[1]`), or `undefined` when the member is not
 * one. Its key must be a number literal and its object not a bare identifier (`user[0]`
 * reads a source by position, which no rule does, so {@link projectMember} islands it). The
 * evaluator draws the same line.
 *
 * Its type is the list's item type when the list is a literal whose items all
 * share one known type; otherwise nothing pins it.
 *
 * @param node - A `MemberExpression`.
 * @param ctx - The projection context.
 * @param project - Projects the list read from.
 * @returns The index node, or `undefined`.
 */
export function projectIndex(
  node: SpannedExpression,
  ctx: ProjectionContext,
  project: ProjectChild,
): IndexNode | undefined {
  const member = asMemberExpression(node);
  if (!member || !member.computed || member.optional === true) return undefined;
  if (asIdentifier(member.object)) return undefined;
  const position = literalOf(member.property as SpannedExpression, ctx);
  if (!position || typeof position.value !== 'number') return undefined;
  const target = project(member.object as SpannedExpression);
  return { kind: 'index', target, position, type: itemTypeOf(target), ...spansOf(node) };
}

/** The one known type every item of a list literal shares, else `unknown`. */
function itemTypeOf(target: TreeNode): TreeType {
  if (target.kind !== 'list' || target.items.length === 0) return 'unknown';
  const first = target.items[0].type;
  return target.items.every((item) => item.type === first) ? first : 'unknown';
}

/** The span of a token of `length` characters starting a node (a prefix operator). */
export function prefixTokenOf(node: SpannedExpression, length: number): Span {
  const [start] = spanOf(node);
  return [start, start + length];
}
