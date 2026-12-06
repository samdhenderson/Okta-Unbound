/**
 * @module shared/rules/builder/tree/groupEdits
 * @description The expression tree's group-structure edits: insert a child, a group or a
 * group membership; wrap siblings in a group; unwrap a group into its parent. Each is a pure
 * function from a {@link RuleDoc} and node paths to text patches, or a coded refusal.
 *
 * @remarks
 * - A group has no text of its own until it has two children, so a new group is always
 *   inserted with its children, and wrapping takes at least two siblings.
 */

import { SURFACES, type CatalogName, type RefusalReason } from '../../dialect/catalog';
import type { Span } from '../../ruleParser';
import type { RuleDoc } from '../document';
import type { TextPatch } from '../patch';
import { bindsOfDraft, type DraftNode } from './draft';
import {
  finish,
  FLIPPED_TOKEN,
  insertion,
  isRefused,
  locate,
  parenthesise,
  refuse,
  tokenOf,
  unparenthesise,
  unprintable,
  type TreeEditContext,
  type TreeEditRefused,
  type TreeEditResult,
} from './editKit';
import { bindsOf, CONNECTIVE_TOKEN, groupPrecedence } from './precedence';
import { printNode } from './print';
import type { GroupKind, GroupNode, NodePath } from './types';

/**
 * Insert a node into a group at a position, joined with the group's own
 * connective spelling and parenthesised where precedence needs it.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param groupPath - The group.
 * @param index - Position among its children, `0` to `children.length`.
 * @param draft - The node to insert.
 * @returns The patches, or a refusal.
 */
export function insertChild(
  doc: RuleDoc,
  ctx: TreeEditContext,
  groupPath: NodePath,
  index: number,
  draft: DraftNode,
): TreeEditResult {
  const loc = locate(doc, ctx, groupPath);
  if (isRefused(loc)) return loc;
  const group = loc.node;
  if (group.kind !== 'group') return refuse('not-a-group');
  if (!Number.isInteger(index) || index < 0 || index > group.children.length) {
    return refuse('index-out-of-range');
  }
  const printed = printNode(draft, ctx.surface, ctx.schema);
  if (!printed.ok) return unprintable(printed);
  return finish(doc, insertion(doc, group, index, printed.text, bindsOfDraft(draft)));
}

/**
 * Insert a new ALL/ANY group, with its children, into a group.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param groupPath - The group to insert into.
 * @param index - Position among its children.
 * @param kind - The new group's connective.
 * @param children - The new group's children, two or more.
 * @returns The patches, or a refusal (`unprintable` / `group-too-small` for
 *   fewer than two children).
 */
export function insertGroup(
  doc: RuleDoc,
  ctx: TreeEditContext,
  groupPath: NodePath,
  index: number,
  kind: GroupKind,
  children: readonly DraftNode[],
): TreeEditResult {
  return insertChild(doc, ctx, groupPath, index, { kind: 'group', connective: kind, children });
}

/**
 * A group-membership clause by id, as a draft: `isMemberOfGroup` for one id,
 * `isMemberOfAnyGroup` for several.
 *
 * @param ctx - The surface and schema.
 * @param groupIds - The Okta group ids, in order.
 * @returns The draft, or a refusal (`no-group-ids`, `refused-on-surface`).
 */
export function membershipDraft(
  ctx: TreeEditContext,
  groupIds: readonly string[],
): DraftNode | TreeEditRefused {
  if (groupIds.length === 0) return refuse('no-group-ids');
  const callee: CatalogName = groupIds.length === 1 ? 'isMemberOfGroup' : 'isMemberOfAnyGroup';
  const refused: Readonly<Partial<Record<CatalogName, RefusalReason>>> =
    SURFACES[ctx.surface].refused;
  if (refused[callee]) return refuse('refused-on-surface');
  return { kind: 'call', callee, args: groupIds.map((id) => ({ kind: 'literal', value: id })) };
}

/**
 * Insert a group-membership clause by id ({@link membershipDraft}).
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param groupPath - The group to insert into.
 * @param index - Position among its children.
 * @param groupIds - The Okta group ids, in order.
 * @returns The patches, or a refusal.
 */
export function insertMembership(
  doc: RuleDoc,
  ctx: TreeEditContext,
  groupPath: NodePath,
  index: number,
  groupIds: readonly string[],
): TreeEditResult {
  const draft = membershipDraft(ctx, groupIds);
  if (isRefused(draft)) return draft;
  return insertChild(doc, ctx, groupPath, index, draft);
}

/** The group holding every path as a child, and the children's indexes in order. */
function siblingsOf(
  doc: RuleDoc,
  ctx: TreeEditContext,
  paths: readonly NodePath[],
): { readonly group: GroupNode; readonly indexes: number[] } | ReturnType<typeof refuse> {
  if (paths.length < 2) return refuse('too-few-to-wrap');
  const parentPath = paths[0].slice(0, -1);
  const sameParent = paths.every(
    (path) =>
      path.length === parentPath.length + 1 && parentPath.every((step, i) => path[i] === step),
  );
  if (!sameParent) return refuse('not-siblings');
  const loc = locate(doc, ctx, parentPath);
  if (isRefused(loc)) return loc;
  if (loc.node.kind !== 'group' || loc.node.implicit) return refuse('not-siblings');
  const indexes = paths.map((path) => path[path.length - 1]).sort((a, b) => a - b);
  const contiguous = indexes.every((value, i) => i === 0 || value === indexes[i - 1] + 1);
  const inRange = indexes[indexes.length - 1] < loc.node.children.length;
  if (!contiguous || !inRange || !Number.isInteger(indexes[0]) || indexes[0] < 0) {
    return refuse('not-siblings');
  }
  return { group: loc.node, indexes };
}

/**
 * Wrap two or more contiguous siblings in a new parenthesised ALL/ANY group:
 * the tokens between them are re-spelled when the new kind differs, and a
 * child that would regroup under the new connective is parenthesised.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param paths - The siblings, any order.
 * @param kind - The new group's connective.
 * @returns The patches, or a refusal.
 */
export function wrapInGroup(
  doc: RuleDoc,
  ctx: TreeEditContext,
  paths: readonly NodePath[],
  kind: GroupKind,
): TreeEditResult {
  const found = siblingsOf(doc, ctx, paths);
  if ('ok' in found) return found;
  const { group, indexes } = found;
  const { source } = doc;
  const first = indexes[0];
  const last = indexes[indexes.length - 1];
  const patches: TextPatch[] = [];
  if (kind !== group.connective) {
    for (let i = first; i < last; i++) {
      const [start, end] = group.tokens[i];
      const flipped = FLIPPED_TOKEN[source.slice(start, end)] ?? CONNECTIVE_TOKEN[kind];
      patches.push({ start, end, text: flipped });
    }
  }
  const precedence = groupPrecedence(kind);
  const wrap: Span[] = group.children
    .slice(first, last + 1)
    .filter((child) => bindsOf(child, source) <= precedence)
    .map((child) => child.span);
  wrap.push([group.children[first].span[0], group.children[last].span[1]]);
  patches.push(...parenthesise(wrap));
  return finish(doc, patches);
}

/**
 * Unwrap a group into its parent group: its parentheses go, its children take
 * its place, and, when the two connectives differ, its tokens are
 * re-spelled to the parent's, parenthesising a child that would otherwise
 * regroup.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The group to unwrap.
 * @returns The patches, or a refusal.
 */
export function unwrapGroup(doc: RuleDoc, ctx: TreeEditContext, path: NodePath): TreeEditResult {
  const loc = locate(doc, ctx, path);
  if (isRefused(loc)) return loc;
  const group = loc.node;
  const parent = loc.parent;
  if (group.kind !== 'group' || group.implicit) return refuse('not-a-group');
  if (!parent || parent.kind !== 'group' || parent.implicit) return refuse('no-parent-group');
  const { source } = doc;
  const patches = unparenthesise(source, group);
  if (group.connective !== parent.connective) {
    const token = tokenOf(parent, source);
    for (const [start, end] of group.tokens) patches.push({ start, end, text: token });
    const precedence = groupPrecedence(parent.connective);
    patches.push(
      ...parenthesise(
        group.children
          .filter((child) => bindsOf(child, source) <= precedence)
          .map((child) => child.span),
      ),
    );
  }
  return finish(doc, patches);
}
