/**
 * @module shared/rules/builder/tree/moveEdits
 * @description The expression tree's reordering and deletion edits: move a node up or down
 * among its siblings, into a sibling group, or out to the enclosing group, and delete a
 * node. Each is a pure function from a {@link RuleDoc} and node paths to text patches, or a
 * coded refusal.
 *
 * @remarks
 * - A moved node's text is carried exactly as written.
 * - Removing a node takes one adjacent separator with it, and a group left with one child
 *   collapses (`editKit.removal`), so no stray parenthesis is left behind.
 *
 * @see docs/rule-expression.md
 */

import type { RuleDoc } from '../document';
import type { TextPatch } from '../patch';
import {
  finish,
  insertion,
  isRefused,
  locate,
  refuse,
  removal,
  splice,
  textOfNode,
  tokenOf,
  type TreeEditContext,
  type TreeEditResult,
} from './editKit';
import { bindsOf, fit, groupPrecedence } from './precedence';
import type { NodePath, TreeNode } from './types';

/** A parent's reorderable children, or `undefined` when its children do not reorder. */
function reorderable(parent: TreeNode | null): readonly TreeNode[] | undefined {
  if (!parent) return undefined;
  if (parent.kind === 'group') return parent.implicit ? undefined : parent.children;
  if (parent.kind === 'call') return parent.args;
  if (parent.kind === 'list') return parent.items;
  if (parent.kind === 'concat') return parent.parts;
  return undefined;
}

/**
 * Move a node one place up or down among its siblings in a group, a call's
 * arguments, a list or a concatenation's parts, by swapping the two texts.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The node.
 * @param direction - `up` (earlier) or `down` (later).
 * @returns Two patches, or a refusal.
 */
export function move(
  doc: RuleDoc,
  ctx: TreeEditContext,
  path: NodePath,
  direction: 'up' | 'down',
): TreeEditResult {
  const loc = locate(doc, ctx, path);
  if (isRefused(loc)) return loc;
  const siblings = reorderable(loc.parent);
  const other = siblings?.[loc.index + (direction === 'up' ? -1 : 1)];
  if (!other) return refuse('cannot-move');
  const { source } = doc;
  const { node } = loc;
  return finish(doc, [
    splice(source, node.span[0], node.span[1], textOfNode(other, source)),
    splice(source, other.span[0], other.span[1], textOfNode(node, source)),
  ]);
}

/**
 * Move a node out of its group into a sibling group, at a position there
 * (its end by default). The node's old group collapses if one child is left.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The node.
 * @param targetPath - A group that is a sibling of the node.
 * @param index - Position among the target's children; defaults to its end.
 * @returns The patches, or a refusal.
 */
export function moveInto(
  doc: RuleDoc,
  ctx: TreeEditContext,
  path: NodePath,
  targetPath: NodePath,
  index?: number,
): TreeEditResult {
  const loc = locate(doc, ctx, path);
  if (isRefused(loc)) return loc;
  const parent = loc.parent;
  if (!parent || parent.kind !== 'group' || parent.implicit || path.length === 0) {
    return refuse('not-a-sibling-group');
  }
  const parentPath = path.slice(0, -1);
  const sibling =
    targetPath.length === path.length &&
    parentPath.every((step, i) => targetPath[i] === step) &&
    targetPath[targetPath.length - 1] !== loc.index;
  const target = sibling ? parent.children[targetPath[targetPath.length - 1]] : undefined;
  if (!target || target.kind !== 'group' || target.implicit) return refuse('not-a-sibling-group');
  const at = index ?? target.children.length;
  if (!Number.isInteger(at) || at < 0 || at > target.children.length) {
    return refuse('index-out-of-range');
  }
  const removed = removal(doc, loc, path);
  if (isRefused(removed)) return removed;
  const { source } = doc;
  const moved = insertion(doc, target, at, textOfNode(loc.node, source), bindsOf(loc.node, source));
  return finish(doc, [...removed.patches, ...moved]);
}

/**
 * Move a node out of its group to the enclosing group, just after the group it
 * left. That group collapses if one child is left.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The node.
 * @returns The patches, or a refusal.
 */
export function moveOut(doc: RuleDoc, ctx: TreeEditContext, path: NodePath): TreeEditResult {
  const loc = locate(doc, ctx, path);
  if (isRefused(loc)) return loc;
  if (path.length < 2) return refuse('no-parent-group');
  const group = loc.parent;
  const outer = locate(doc, ctx, path.slice(0, -2));
  if (isRefused(outer)) return outer;
  const enclosing = outer.node;
  if (!group || group.kind !== 'group' || group.implicit) return refuse('no-parent-group');
  if (enclosing.kind !== 'group' || enclosing.implicit) return refuse('no-parent-group');
  const removed = removal(doc, loc, path);
  if (isRefused(removed)) return removed;
  const { source } = doc;
  const text = fit(
    textOfNode(loc.node, source),
    bindsOf(loc.node, source),
    groupPrecedence(enclosing.connective) + 0.5,
  );
  const end = group.span[1];
  const placed: TextPatch = splice(source, end, end, ` ${tokenOf(enclosing, source)} ${text}`);
  return finish(doc, [...removed.patches, placed]);
}

/**
 * Delete a node: from a group with its one adjacent connective token, from a
 * call or list with its comma, from a concatenation with its `+`. A group or a
 * concatenation left with one child collapses, its parentheses removed when the
 * survivor fits its slot. Deleting the root, or the only clause under it, empties the
 * document.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The node.
 * @returns The patches, or a refusal.
 */
export function deleteNode(doc: RuleDoc, ctx: TreeEditContext, path: NodePath): TreeEditResult {
  const loc = locate(doc, ctx, path);
  if (isRefused(loc)) return loc;
  const removed = removal(doc, loc, path);
  if (isRefused(removed)) return removed;
  return finish(doc, removed.patches, removed.empties);
}
