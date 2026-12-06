/**
 * @module shared/rules/builder/tree/joinEdits
 * @description Joins a new node to an existing one by saying And or Or, and decides where the
 * parentheses go. This is the expression editor's add model.
 *
 * @remarks
 * - `joinWith(doc, ctx, path, kind, draft)` resolves to one of three placements
 *   ({@link planJoin}). **append**: the node is a group joined by `kind` (or the implicit
 *   root with nothing in it), so the draft goes at its end, in the group's own spelling.
 * - **after**: the node is a child of a group joined by `kind`, so the draft goes right
 *   after it and the two stay side by side in that group.
 * - **wrap**: anything else. The node is replaced by a new `kind` group of the node, kept
 *   byte for byte as written, and the draft.
 * - A wrap writes its parentheses for the reader as well as for the parser. A kept And/Or
 *   chain is parenthesised inside the new group, and the new group is parenthesised inside
 *   a group of the other connective, so a mixed expression always shows its grouping
 *   (`(a && b) || (c && d)`) even where precedence alone would not need it.
 * - Bytes outside the node never change, and the result is checked to parse before it is
 *   returned.
 *
 * @see docs/rule-expression.md
 */

import type { RuleDoc } from '../document';
import { bindsOfDraft, keep, type DraftNode } from './draft';
import {
  finish,
  insertion,
  isRefused,
  locate,
  refuse,
  splice,
  textOfNode,
  unprintable,
  type TreeEditContext,
  type TreeEditResult,
} from './editKit';
import { locateNode } from './navigate';
import { fit, groupPrecedence, slotNeed } from './precedence';
import { printNode } from './print';
import type { GroupKind, NodePath, TreeNode } from './types';

/**
 * Where a join puts its draft. Discriminated on `mode`; `landed` is the path
 * the new node has once the edit is applied.
 */
export type JoinPlan =
  | { readonly mode: 'empty'; readonly landed: NodePath }
  | {
      readonly mode: 'append';
      readonly groupPath: NodePath;
      readonly index: number;
      readonly landed: NodePath;
    }
  | {
      readonly mode: 'after';
      readonly groupPath: NodePath;
      readonly index: number;
      readonly landed: NodePath;
    }
  | { readonly mode: 'wrap'; readonly path: NodePath; readonly landed: NodePath };

/** Parent kinds whose child slot holds a value, not a condition: nothing joins there. */
const VALUE_PARENTS: ReadonlySet<TreeNode['kind']> = new Set([
  'call',
  'list',
  'index',
  'elvis',
  'compare',
  'concat',
  'conditional',
]);

/** Whether a node is an And/Or chain written without its own parentheses. */
function isBareChain(node: TreeNode): boolean {
  return (
    node.kind === 'group' &&
    !node.implicit &&
    node.span[0] === node.inner[0] &&
    node.span[1] === node.inner[1]
  );
}

/**
 * Where joining `kind` at a path puts the new node, read off a projected tree.
 *
 * @param tree - A root from `projectTree`.
 * @param path - The node to join to.
 * @param kind - The connective the admin chose.
 * @returns The plan, or `null` when there is no node there or it sits in a
 *   value slot (an argument, a comparison side, a ternary part, a joined-text part).
 */
export function planJoin(tree: TreeNode, path: NodePath, kind: GroupKind): JoinPlan | null {
  const found = locateNode(tree, path);
  if (!found) return null;
  const { node, parent, index } = found;
  if (node.kind === 'group' && node.implicit) {
    // The implicit root holds nothing or one clause; joining it joins that clause.
    if (node.children.length === 0) return { mode: 'empty', landed: [...path, 0] };
    return planJoin(tree, [...path, 0], kind);
  }
  if (parent && VALUE_PARENTS.has(parent.kind)) return null;
  if (node.kind === 'group' && node.connective === kind) {
    const end = node.children.length;
    return { mode: 'append', groupPath: path, index: end, landed: [...path, end] };
  }
  if (parent?.kind === 'group' && !parent.implicit && parent.connective === kind) {
    const groupPath = path.slice(0, -1);
    return { mode: 'after', groupPath, index: index + 1, landed: [...groupPath, index + 1] };
  }
  // Under the implicit root the new group becomes the root itself.
  const at = parent?.kind === 'group' && parent.implicit ? path.slice(0, -1) : path;
  return { mode: 'wrap', path, landed: [...at, 1] };
}

/**
 * Join a draft to the node at a path with a connective: appended to a group of
 * that kind, placed after the node in a parent of that kind, or wrapped
 * together with the node in a new group of that kind (see the module remarks).
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The node the draft joins.
 * @param kind - `all` for And, `any` for Or.
 * @param draft - The node to add.
 * @returns The patches, or a refusal: `not-joinable` for a node in a value slot.
 */
export function joinWith(
  doc: RuleDoc,
  ctx: TreeEditContext,
  path: NodePath,
  kind: GroupKind,
  draft: DraftNode,
): TreeEditResult {
  const root = locate(doc, ctx, []);
  if (isRefused(root)) return root;
  const plan = planJoin(root.tree, path, kind);
  if (!plan) return locateNode(root.tree, path) ? refuse('not-joinable') : refuse('no-such-node');
  const printed = printNode(draft, ctx.surface, ctx.schema);
  if (!printed.ok) return unprintable(printed);
  const { source } = doc;
  if (plan.mode === 'empty') return finish(doc, [splice(source, 0, source.length, printed.text)]);
  if (plan.mode === 'append' || plan.mode === 'after') {
    const group = locateNode(root.tree, plan.groupPath)?.node;
    if (group?.kind !== 'group') return refuse('not-a-group');
    return finish(doc, insertion(doc, group, plan.index, printed.text, bindsOfDraft(draft)));
  }
  const loc = locateNode(root.tree, plan.path);
  if (!loc) return refuse('no-such-node');
  const { node, parent } = loc;
  // A kept And/Or chain is parenthesised inside the new group, for the reader.
  const first: DraftNode = isBareChain(node)
    ? { kind: 'text', text: `(${textOfNode(node, source)})` }
    : keep(node, source);
  const grouped = printNode(
    { kind: 'group', connective: kind, children: [first, draft] },
    ctx.surface,
    ctx.schema,
  );
  if (!grouped.ok) return unprintable(grouped);
  // Inside a group of the other connective the new group is parenthesised for the reader too.
  const text =
    parent?.kind === 'group' && !parent.implicit
      ? `(${grouped.text})`
      : fit(grouped.text, groupPrecedence(kind), slotNeed(parent, loc.index));
  return finish(doc, [splice(source, node.span[0], node.span[1], text)]);
}
