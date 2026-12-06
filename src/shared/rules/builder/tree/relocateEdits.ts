/**
 * @module shared/rules/builder/tree/relocateEdits
 * @description Relocates a node to any position of any group, which is what a drag
 * drops. A pure function: a document and node paths in, text patches or a coded
 * refusal out.
 *
 * @remarks
 * - The moved node's text is carried as written, its own parentheses included.
 * - Within one group the children are re-ordered in place, so every connective token
 *   stays where it was.
 * - Across groups the node is inserted at its destination (joined with that group's
 *   own connective, parenthesised where precedence needs it), then removed from where
 *   it was, taking one connective with it.
 * - A group left with one child collapses exactly as `deleteNode` collapses it, so no
 *   group is left empty.
 *
 * @see docs/rule-builder.md
 */

import type { RuleDoc } from '../document';
import type { TextPatch } from '../patch';
import { composeEdits } from './compose';
import {
  finish,
  isRefused,
  locate,
  refuse,
  splice,
  textOfNode,
  type TreeEditContext,
  type TreeEditResult,
} from './editKit';
import { insertChild } from './groupEdits';
import { deleteNode } from './moveEdits';
import type { NodePath } from './types';

/** Whether `prefix` is `path` or one of its ancestors. */
export function isPathPrefix(prefix: NodePath, path: NodePath): boolean {
  return prefix.length <= path.length && prefix.every((step, i) => path[i] === step);
}

/**
 * Where a path points once a node has been inserted at `index` of the group at
 * `group`: a later sibling of the insertion, or anything inside one, moves one
 * place on.
 *
 * @param path - A path before the insertion.
 * @param group - The group inserted into.
 * @param index - The insertion position.
 * @returns The path after it.
 */
export function shiftedByInsert(path: NodePath, group: NodePath, index: number): NodePath {
  if (path.length <= group.length || !isPathPrefix(group, path)) return path;
  const at = path[group.length];
  if (at < index) return path;
  return [...path.slice(0, group.length), at + 1, ...path.slice(group.length + 1)];
}

/** Re-order one group's children in place: the child at `from` lands at `to`. */
function reorder(
  doc: RuleDoc,
  children: readonly { span: readonly [number, number] }[],
  from: number,
  to: number,
): TextPatch[] {
  const texts = children.map((child) => doc.source.slice(child.span[0], child.span[1]));
  const order = texts.map((_, i) => i);
  order.splice(to, 0, ...order.splice(from, 1));
  const patches: TextPatch[] = [];
  order.forEach((was, k) => {
    if (was !== k)
      patches.push(splice(doc.source, children[k].span[0], children[k].span[1], texts[was]));
  });
  return patches;
}

/**
 * Move a group's child to a position in any group: re-ordered in place within
 * its own group, otherwise inserted at the destination and removed from where
 * it was (see the module remarks).
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param from - The node to move: a child of a group.
 * @param to - The destination group (the implicit root included).
 * @param index - Where among `to`'s children as they are now: `0` before the
 *   first, `children.length` after the last. Within its own group, the node's
 *   own position and the one after it leave it where it is.
 * @returns The patches, or a refusal: `into-itself` for a destination inside
 *   the node, `cannot-move` for a node that is not a group's child.
 */
export function relocate(
  doc: RuleDoc,
  ctx: TreeEditContext,
  from: NodePath,
  to: NodePath,
  index: number,
): TreeEditResult {
  const loc = locate(doc, ctx, from);
  if (isRefused(loc)) return loc;
  if (from.length === 0 || loc.parent?.kind !== 'group') return refuse('cannot-move');
  const target = locate(doc, ctx, to);
  if (isRefused(target)) return target;
  if (target.node.kind !== 'group') return refuse('not-a-group');
  if (isPathPrefix(from, to)) return refuse('into-itself');
  const { children } = target.node;
  if (!Number.isInteger(index) || index < 0 || index > children.length) {
    return refuse('index-out-of-range');
  }
  const own = from.length === to.length + 1 && isPathPrefix(to, from);
  if (own) {
    const at = from[from.length - 1];
    const landing = index > at ? index - 1 : index;
    if (landing === at) return { ok: true, patches: [] };
    return finish(doc, reorder(doc, children, at, landing));
  }
  const text = textOfNode(loc.node, doc.source);
  return composeEdits(doc, [
    (current) => insertChild(current, ctx, to, index, { kind: 'text', text }),
    (current) => deleteNode(current, ctx, shiftedByInsert(from, to, index)),
  ]);
}
