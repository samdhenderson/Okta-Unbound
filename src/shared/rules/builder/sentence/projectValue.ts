/**
 * @module shared/rules/builder/sentence/projectValue
 * @description Reads a value node as a sentence value: an attribute, a literal, a list, a
 * chain of steps, joined text, a fallback, a choice, a generic call, a condition standing in a
 * value slot, or text kept as written. Every value carries its node's path.
 *
 * @remarks
 * - A step chain is read outermost-in and listed innermost first, so
 *   `String.toLowerCase(String.substringAfter(user.email, "@"))` is
 *   `email ▸ part after "@" ▸ lower case`.
 * - A chain's base is any value (an attribute, joined text, a literal), never only an
 *   attribute.
 */

import { acceptsArgCount, FUNCTION_CATALOG, type SourceId } from '../../dialect/catalog';
import type { CallNode, NodePath, TreeNode } from '../tree/types';
import { readStep } from './steps';
import type { SentenceCall, SentenceGroup, SentenceStep, SentenceValue } from './types';

/** What value projection reads beside the node. */
export interface ValueContext {
  /** Whether the schema knows an attribute; absent when no schema was read. */
  readonly known?: (source: SourceId, path: string) => boolean;
  /** Reads a condition standing in a value slot as a group (`sentence/project`). */
  readonly group: (node: TreeNode, path: NodePath) => SentenceGroup;
}

/**
 * A catalog call shown generically.
 *
 * @param node - The call.
 * @param path - Its path.
 * @param ctx - The context.
 * @returns The call, its arguments read as values.
 */
export function callOf(node: CallNode, path: NodePath, ctx: ValueContext): SentenceCall {
  return {
    path,
    name: node.name,
    callee: node.callee,
    args: node.args.map((arg, i) => projectValue(arg, [...path, i], ctx)),
  };
}

/** Whether a call is `String.join` with an argument count its signature accepts. */
function isJoin(node: CallNode): boolean {
  const entry = FUNCTION_CATALOG['String.join'];
  return node.name === 'String.join' && acceptsArgCount(entry.params, node.args.length);
}

/** A step chain: the steps from outermost in, then the base they apply to. */
function chainOf(node: TreeNode, path: NodePath, ctx: ValueContext): SentenceValue | undefined {
  const steps: SentenceStep[] = [];
  let current = node;
  let at = path;
  for (let step = readStep(current); step; step = readStep(current)) {
    const stepPath = at;
    steps.unshift({
      path: stepPath,
      id: step.id,
      fn: step.fn,
      args: step.args.map((arg) => projectValue(arg.node, [...stepPath, ...arg.path], ctx)),
    });
    current = step.subject;
    at = [...at, 0];
  }
  if (steps.length === 0) return undefined;
  return { kind: 'chain', path, base: projectValue(current, at, ctx), steps };
}

/** A literal's type code. */
function literalType(
  value: string | number | boolean | null,
): 'text' | 'number' | 'boolean' | 'null' {
  if (value === null) return 'null';
  if (typeof value === 'string') return 'text';
  return typeof value === 'number' ? 'number' : 'boolean';
}

/**
 * Read a node as a sentence value.
 *
 * @param node - Any node.
 * @param path - Its path.
 * @param ctx - The context.
 * @returns The value.
 * @throws When the node is an `index`: every index is a step, so a chain has read it first.
 */
export function projectValue(node: TreeNode, path: NodePath, ctx: ValueContext): SentenceValue {
  const chain = chainOf(node, path, ctx);
  if (chain) return chain;
  const value = (child: TreeNode, at: NodePath): SentenceValue => projectValue(child, at, ctx);
  switch (node.kind) {
    case 'attribute': {
      if (node.path === undefined) {
        // A declared internal property: the projection only reads one the surface declares.
        return {
          kind: 'attribute',
          path,
          source: node.source,
          internal: node.internal,
          standing: 'known',
        };
      }
      const standing = ctx.known
        ? ctx.known(node.source, node.path)
          ? 'known'
          : 'unknown'
        : 'unchecked';
      return { kind: 'attribute', path, source: node.source, attribute: node.path, standing };
    }
    case 'literal':
      return { kind: 'literal', path, t: literalType(node.value), value: node.value };
    case 'list':
      return { kind: 'list', path, items: node.items.map((item, i) => value(item, [...path, i])) };
    case 'concat':
      return {
        kind: 'joined',
        path,
        parts: node.parts.map((part, i) => value(part, [...path, i])),
      };
    case 'elvis':
      return {
        kind: 'fallback',
        path,
        first: value(node.value, [...path, 0]),
        then: value(node.fallback, [...path, 1]),
      };
    case 'conditional':
      return {
        kind: 'choice',
        path,
        test: ctx.group(node.test, [...path, 0]),
        use: value(node.consequent, [...path, 1]),
        otherwise: value(node.alternate, [...path, 2]),
      };
    case 'call':
      if (isJoin(node)) {
        return {
          kind: 'joined',
          path,
          separator: value(node.args[0], [...path, 0]),
          parts: node.args.slice(1).map((part, i) => value(part, [...path, i + 1])),
        };
      }
      return node.role === 'test'
        ? { kind: 'condition', path, group: ctx.group(node, path) }
        : { kind: 'function', path, call: callOf(node, path, ctx) };
    case 'island':
      return { kind: 'kept', path, span: node.span, reason: node.reason };
    case 'group':
    case 'not':
    case 'compare':
      return { kind: 'condition', path, group: ctx.group(node, path) };
    case 'index':
      // Every index is a step; `chainOf` has read it.
      throw new Error('sentence: an index is a step');
  }
}
