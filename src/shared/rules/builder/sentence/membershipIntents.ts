/**
 * @module shared/rules/builder/sentence/membershipIntents
 * @description Membership intents: add a by-id membership row to a group, and
 * add or remove a group id on one — switching between `isMemberOfGroup` (one
 * id) and `isMemberOfAnyGroup` (several) through `membershipDraft`, so the
 * surface's refusals apply. Ids already written are kept as written. Removing
 * a whole membership row is `deleteRow`, like any other row.
 */

import type { RuleDoc } from '../document';
import { keep, type DraftNode } from '../tree/draft';
import { isRefused, refuse, type TreeEditRefused } from '../tree/editKit';
import { replaceNode, setArg } from '../tree/edits';
import { membershipDraft } from '../tree/groupEdits';
import { deleteNode } from '../tree/moveEdits';
import type { CallNode, NodePath } from '../tree/types';
import {
  findGroup,
  readDoc,
  refuseSentence,
  withStatus,
  type SentenceContext,
  type SentenceEditResult,
  type SentenceRefused,
} from './editKit';
import { insertInto, nodeOf, rowAt } from './rowIntents';
import type { SentenceMembership } from './types';

/** The by-id membership row at a path, with its call, or why there is none. */
function idMembershipAt(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
): { readonly call: CallNode; readonly item: SentenceMembership } | SentenceEditResult {
  const found = rowAt(doc, ctx, path);
  if ('ok' in found) return found;
  const { item } = found.placed;
  if (item.kind !== 'membership') return refuseSentence('not-a-membership');
  if (item.by !== 'ids') return refuseSentence('not-by-ids');
  const call = nodeOf(found.tree, item.call);
  if (call.kind !== 'call') return refuseSentence('not-a-membership');
  return { call, item };
}

/** The membership call for some ids, its arguments the given drafts. */
function membershipCall(
  ctx: SentenceContext,
  ids: readonly string[],
  args: readonly DraftNode[],
): DraftNode | TreeEditRefused | SentenceRefused {
  const draft = membershipDraft(ctx, ids);
  if (isRefused(draft)) return draft;
  if (draft.kind !== 'call') return refuseSentence('not-a-membership');
  return { kind: 'call', callee: draft.callee, args };
}

/**
 * Add a group id to a by-id membership: `isMemberOfGroup` becomes
 * `isMemberOfAnyGroup`, existing ids kept as written.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The membership row.
 * @param groupId - The Okta group id to add. **Untrusted.**
 * @returns The patch and status, or a refusal.
 */
export function addGroupId(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
  groupId: string,
): SentenceEditResult {
  const found = idMembershipAt(doc, ctx, path);
  if ('ok' in found) return found;
  const { call, item } = found;
  const ids = [...(item.groupIds ?? []), groupId];
  const added: DraftNode = { kind: 'literal', value: groupId };
  const draft = membershipCall(ctx, ids, [...call.args.map((arg) => keep(arg, doc.source)), added]);
  if ('ok' in draft) return draft;
  const status = { code: 'group-id-added', count: ids.length } as const;
  if (draft.kind === 'call' && draft.callee === call.callee) {
    return withStatus(setArg(doc, ctx, item.call, call.args.length, added), status);
  }
  return withStatus(replaceNode(doc, ctx, item.call, draft), status);
}

/**
 * Remove a group id from a by-id membership: down to one,
 * `isMemberOfAnyGroup` becomes `isMemberOfGroup`. The last id stays: delete
 * the row instead.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The membership row.
 * @param index - The id's position.
 * @returns The patch and status, or a refusal (`last-group-id`).
 */
export function removeGroupId(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
  index: number,
): SentenceEditResult {
  const found = idMembershipAt(doc, ctx, path);
  if ('ok' in found) return found;
  const { call, item } = found;
  const ids = item.groupIds ?? [];
  if (!Number.isInteger(index) || index < 0 || index >= ids.length) {
    return { ok: false, reason: 'index-out-of-range' };
  }
  if (ids.length === 1) return refuseSentence('last-group-id');
  const rest = call.args.filter((_, i) => i !== index).map((arg) => keep(arg, doc.source));
  const draft = membershipCall(
    ctx,
    ids.filter((_, i) => i !== index),
    rest,
  );
  if ('ok' in draft) return draft;
  const status = { code: 'group-id-removed', count: ids.length - 1 } as const;
  if (draft.kind === 'call' && draft.callee === call.callee) {
    return withStatus(deleteNode(doc, ctx, [...item.call, index]), status);
  }
  return withStatus(replaceNode(doc, ctx, item.call, draft), status);
}

/**
 * Add a membership row by group id to a group: `isMemberOfGroup` for one id,
 * `isMemberOfAnyGroup` for several, joined with the group's own connective.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param groupPath - The group.
 * @param index - Position among its rows, `0` to their count.
 * @param groupIds - The Okta group ids, in order. **Untrusted.**
 * @returns The patch and status, or a refusal (`no-group-ids`,
 *   `refused-on-surface`, `no-such-group`).
 */
export function addMembership(
  doc: RuleDoc,
  ctx: SentenceContext,
  groupPath: NodePath,
  index: number,
  groupIds: readonly string[],
): SentenceEditResult {
  const reading = readDoc(doc, ctx);
  if (isRefused(reading)) return reading;
  const group = findGroup(reading.sentence, groupPath)?.item;
  if (!group) return refuseSentence('no-such-group');
  if (!Number.isInteger(index) || index < 0 || index > group.children.length) {
    return refuse('index-out-of-range');
  }
  const draft = membershipDraft(ctx, groupIds);
  if (isRefused(draft)) return draft;
  return withStatus(insertInto(doc, ctx, reading.tree, group, index, draft), {
    code: 'membership-added',
    count: groupIds.length,
  });
}
