/**
 * @module shared/rules/builder/sentence/partIntents
 * @description The sentence editor's intents over the parts of a value and of a row that the
 * other intent modules leave out: negate a row; add or remove a part of joined text or an item
 * of a list; remove a fallback; change how a membership row names its groups. Each takes a
 * {@link RuleDoc} and a path and returns text patches with a status message, or a coded
 * refusal.
 *
 * @remarks
 * - Every edit goes through the tree edits, so bytes no intent touches never change.
 * - Negating a row toggles `!` on the row itself, except that the one row of a `none` group of
 *   one (`!x` read as none of [x]) is un-negated by removing that `!`: negating it again would
 *   write `!!x`.
 */

import type { RuleDoc } from '../document';
import { keep, type DraftNode } from '../tree/draft';
import { isRefused } from '../tree/editKit';
import { replaceNode, toggleNot } from '../tree/edits';
import { removePart as removeConcatPart, insertPart } from '../tree/concatEdits';
import { membershipDraft } from '../tree/groupEdits';
import { deleteNode } from '../tree/moveEdits';
import { nodeAt } from '../tree/navigate';
import type { NodePath, TreeNode } from '../tree/types';
import { MEMBERSHIP_FUNCTIONS, offeredMemberships } from './availability';
import {
  readDoc,
  refuseSentence,
  withStatus,
  type SentenceContext,
  type SentenceEditResult,
} from './editKit';
import { nodeOf, rowAt } from './rowIntents';
import { emptyOf, sentenceTypeOf } from './steps';
import { summarizeRow } from './summary';
import type { MembershipBy } from './types';

/** The node at a path in a fresh reading, or why there is none. */
function nodeIn(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
): { readonly node: TreeNode } | SentenceEditResult {
  const reading = readDoc(doc, ctx);
  if (isRefused(reading)) return reading;
  const node = nodeAt(reading.tree, path);
  return node ? { node } : refuseSentence('no-such-value');
}

/** Whether a call is `String.join`, whose first argument is its separator. */
const isJoinCall = (node: TreeNode): node is Extract<TreeNode, { kind: 'call' }> =>
  node.kind === 'call' && node.name === 'String.join';

/**
 * Negate a row, or remove its negation (see the module remarks).
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The row.
 * @returns The patch and status (`on` is whether the row is now negated), or a refusal.
 */
export function negateRow(doc: RuleDoc, ctx: SentenceContext, path: NodePath): SentenceEditResult {
  const found = rowAt(doc, ctx, path);
  if ('ok' in found) return found;
  const { item, parent } = found.placed;
  const row = summarizeRow(item);
  if (parent.mode === 'none' && parent.container === undefined && !parent.implicit) {
    return withStatus(toggleNot(doc, ctx, parent.path), { code: 'negated', row, on: false });
  }
  const on = nodeOf(found.tree, path).kind !== 'not';
  return withStatus(toggleNot(doc, ctx, path), { code: 'negated', row, on });
}

/**
 * Add an empty text part to the end of joined text (`a + b` → `a + b + ""`,
 * or one more string to a `String.join`).
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The joined text.
 * @returns The patch and status, or a refusal (`not-joined`).
 */
export function addPart(doc: RuleDoc, ctx: SentenceContext, path: NodePath): SentenceEditResult {
  const found = nodeIn(doc, ctx, path);
  if ('ok' in found) return found;
  const { node } = found;
  const empty: DraftNode = { kind: 'literal', value: '' };
  if (node.kind === 'concat') {
    return withStatus(insertPart(doc, ctx, path, node.parts.length, empty), {
      code: 'part-added',
      count: node.parts.length + 1,
    });
  }
  if (isJoinCall(node)) {
    const args = [...node.args.map((arg) => keep(arg, doc.source)), empty];
    return withStatus(replaceNode(doc, ctx, path, { kind: 'call', callee: node.callee, args }), {
      code: 'part-added',
      count: node.args.length,
    });
  }
  return refuseSentence('not-joined');
}

/**
 * Remove a part of joined text. Joined text left with one part becomes that
 * part (`tree/concatEdits`).
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The joined text.
 * @param index - The part's position among the parts (a `String.join`'s separator is not one).
 * @returns The patches and status, or a refusal (`not-joined`).
 */
export function removePart(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
  index: number,
): SentenceEditResult {
  const found = nodeIn(doc, ctx, path);
  if ('ok' in found) return found;
  const { node } = found;
  if (node.kind === 'concat') {
    return withStatus(removeConcatPart(doc, ctx, path, index), {
      code: 'part-removed',
      count: node.parts.length - 1,
    });
  }
  if (isJoinCall(node)) {
    return withStatus(deleteNode(doc, ctx, [...path, index + 1]), {
      code: 'part-removed',
      count: node.args.length - 2,
    });
  }
  return refuseSentence('not-joined');
}

/**
 * Remove a fallback: `first ?: then` becomes `first`, as written.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The fallback.
 * @returns The patch and status, or a refusal (`not-a-fallback`).
 */
export function removeFallback(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
): SentenceEditResult {
  const found = nodeIn(doc, ctx, path);
  if ('ok' in found) return found;
  const { node } = found;
  if (node.kind !== 'elvis') return refuseSentence('not-a-fallback');
  return withStatus(replaceNode(doc, ctx, path, keep(node.value, doc.source)), {
    code: 'fallback-removed',
  });
}

/**
 * Add an empty item to the end of a list: empty text, or an empty value of
 * the type its first item is written as.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The list.
 * @returns The patch and status, or a refusal (`not-a-list`).
 */
export function addListItem(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
): SentenceEditResult {
  const found = nodeIn(doc, ctx, path);
  if ('ok' in found) return found;
  const { node } = found;
  if (node.kind !== 'list') return refuseSentence('not-a-list');
  const first = node.items[0];
  const type = first ? sentenceTypeOf(first.type) : 'text';
  const items = [...node.items.map((item) => keep(item, doc.source)), emptyOf(type)];
  return withStatus(replaceNode(doc, ctx, path, { kind: 'list', items }), {
    code: 'item-added',
    count: items.length,
  });
}

/**
 * Remove an item of a list. A list keeps at least one: delete the row, or
 * change its operator, instead.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The list.
 * @param index - The item's position.
 * @returns The patches and status, or a refusal (`not-a-list`, `last-list-item`).
 */
export function removeListItem(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
  index: number,
): SentenceEditResult {
  const found = nodeIn(doc, ctx, path);
  if ('ok' in found) return found;
  const { node } = found;
  if (node.kind !== 'list') return refuseSentence('not-a-list');
  if (node.items.length <= 1) return refuseSentence('last-list-item');
  return withStatus(deleteNode(doc, ctx, [...path, index]), {
    code: 'item-removed',
    count: node.items.length - 1,
  });
}

/** What a membership row is switched to: a kind, and what it names. */
export type MembershipChoice =
  | { readonly by: 'ids'; readonly groupIds: readonly string[] }
  | {
      readonly by: Exclude<MembershipBy, 'ids'>;
      /** The name or pattern to write when the row names none yet (it named ids). **Untrusted.** */
      readonly name?: string;
    };

/**
 * Change how a membership row names its groups. By ids, the row is rewritten
 * for the ids given. By name or pattern, the names it already writes are kept
 * as written (the first, for a kind that takes one), or `name` is written when
 * it named ids. A `!` around the row stays.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The membership row.
 * @param choice - The kind and what it names.
 * @returns The patch and status, or a refusal (`membership-not-offered`, `not-a-membership`).
 */
export function setMembershipBy(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
  choice: MembershipChoice,
): SentenceEditResult {
  const found = rowAt(doc, ctx, path);
  if ('ok' in found) return found;
  const { item } = found.placed;
  if (item.kind !== 'membership') return refuseSentence('not-a-membership');
  if (!offeredMemberships(ctx).includes(choice.by)) return refuseSentence('membership-not-offered');
  const status = { code: 'membership-kind-changed', by: choice.by } as const;
  if (choice.by === 'ids') {
    const draft = membershipDraft(ctx, choice.groupIds);
    if (isRefused(draft)) return draft;
    return withStatus(replaceNode(doc, ctx, item.call, draft), status);
  }
  const call = nodeOf(found.tree, item.call);
  const kept =
    item.by === 'ids' || call.kind !== 'call'
      ? [{ kind: 'literal', value: choice.name ?? '' } as const]
      : call.args.map((arg) => keep(arg, doc.source));
  const args = choice.by === 'anyName' ? kept : kept.slice(0, 1);
  const [callee] = MEMBERSHIP_FUNCTIONS[choice.by];
  return withStatus(replaceNode(doc, ctx, item.call, { kind: 'call', callee, args }), status);
}
