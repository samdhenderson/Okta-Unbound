/**
 * @module shared/rules/builder/sentence/groupIntents
 * @description The sentence editor's group intents: switch a group between all, any and none;
 * add a row; group a row with the next; ungroup. Each takes a {@link RuleDoc} and a path and
 * returns text patches with a status message, or a coded refusal.
 *
 * @remarks
 * - `none` is written as `!` around an `||` group, so switching to or from it re-spells the
 *   connectives (`setConnective`) and adds or removes the `!` (`toggleNot`), composed into one
 *   patch.
 * - Ungrouping a `none` group is refused: its rows moved up a level would no longer be
 *   negated.
 */

import type { RuleDoc } from '../document';
import { composeEdits } from '../tree/compose';
import type { DraftNode } from '../tree/draft';
import { isRefused, refuse, type TreeEditResult } from '../tree/editKit';
import { setConnective, toggleNot } from '../tree/edits';
import { unwrapGroup, wrapInGroup } from '../tree/groupEdits';
import type { NodePath } from '../tree/types';
import {
  findGroup,
  readDoc,
  refuseSentence,
  withStatus,
  type SentenceContext,
  type SentenceEditResult,
} from './editKit';
import { insertInto, rowAt } from './rowIntents';
import { summarizeRow } from './summary';
import type { GroupMode, SentenceGroup } from './types';

/** The tree edit that turns a group from its mode into another. */
function modeEdit(
  doc: RuleDoc,
  ctx: SentenceContext,
  group: SentenceGroup,
  mode: GroupMode,
): TreeEditResult {
  const { path, container } = group;
  if (group.mode === 'none') {
    // A `!` around an `||` group, or around one lone thing.
    if (container === undefined || mode === 'any') return toggleNot(doc, ctx, path);
    return composeEdits(doc, [
      (current) => setConnective(current, ctx, container, 'all'),
      (current) => toggleNot(current, ctx, path),
    ]);
  }
  if (group.implicit) {
    // A wrapper of one has no connective: only negating its one row changes it.
    const lone = group.children.length === 1 ? group.children[0] : undefined;
    return mode === 'none' && lone ? toggleNot(doc, ctx, lone.path) : refuse('nothing-to-join');
  }
  if (mode !== 'none') return setConnective(doc, ctx, path, mode);
  if (group.mode === 'any') return toggleNot(doc, ctx, path);
  return composeEdits(doc, [
    (current) => setConnective(current, ctx, path, 'any'),
    (current) => toggleNot(current, ctx, path),
  ]);
}

/** The group at a path, or why there is none. */
function groupAt(doc: RuleDoc, ctx: SentenceContext, path: NodePath) {
  const reading = readDoc(doc, ctx);
  if (isRefused(reading)) return reading;
  const placed = findGroup(reading.sentence, path);
  return placed ? { ...reading, placed } : refuseSentence('no-such-group');
}

/**
 * Switch a group to all, any or none.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The group.
 * @param mode - The mode it should have.
 * @returns The patch and status, or a refusal (`nothing-to-join` for a
 *   wrapper with no connective of its own).
 */
export function setGroupMode(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
  mode: GroupMode,
): SentenceEditResult {
  const found = groupAt(doc, ctx, path);
  if ('ok' in found) return found;
  const group = found.placed.item;
  if (group.mode === mode) return { ok: true, patches: [], status: { code: 'unchanged' } };
  return withStatus(modeEdit(doc, ctx, group, mode), {
    code: 'mode-changed',
    from: group.mode,
    to: mode,
  });
}

/**
 * Add a row to a group at a position (`insertInto`).
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The group.
 * @param index - Position among its rows, `0` to their count.
 * @param draft - The row to add.
 * @returns The patch and status, or a refusal.
 */
export function insertRow(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
  index: number,
  draft: DraftNode,
): SentenceEditResult {
  const found = groupAt(doc, ctx, path);
  if ('ok' in found) return found;
  const group = found.placed.item;
  if (!Number.isInteger(index) || index < 0 || index > group.children.length) {
    return refuse('index-out-of-range');
  }
  return withStatus(insertInto(doc, ctx, found.tree, group, index, draft), { code: 'added' });
}

/**
 * Group a row with the next one in a new group of the opposite mode to their
 * group's: all → any, any or none → all. When the two are the group's only
 * rows, the new group would be a group of one, which collapses as every
 * group of one does, so the group's own connective changes instead:
 * `a && b` becomes `a || b`, and `!(a || b)` becomes `!(a && b)` (none of
 * [all of [a, b]]), never `((a && b))`.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The row.
 * @returns The patches and status, or a refusal (`too-few-to-wrap` for the last row).
 */
export function groupWithNext(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
): SentenceEditResult {
  const found = rowAt(doc, ctx, path);
  if ('ok' in found) return found;
  const { item, parent, index } = found.placed;
  const next = parent.children[index + 1];
  if (!next) return refuse('too-few-to-wrap');
  const mode = parent.mode === 'all' ? 'any' : 'all';
  // The two are the whole group: a new group of them would be the parent's
  // only row, a group of one, so the parent's own connective changes instead.
  const whole = parent.container !== undefined && parent.children.length === 2;
  const edit = whole
    ? setConnective(doc, ctx, parent.container ?? [], mode)
    : wrapInGroup(doc, ctx, [item.path, next.path], mode);
  return withStatus(edit, {
    code: 'grouped',
    first: summarizeRow(item),
    second: summarizeRow(next),
    mode,
  });
}

/**
 * Ungroup a group: its rows move up into the group holding it, joined with
 * that group's connective. Into a `none` group of one, that makes them the
 * `none` group's own rows.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The group.
 * @returns The patches and status, or a refusal (`ungroup-none`; `no-parent-group` at the top).
 */
export function ungroup(doc: RuleDoc, ctx: SentenceContext, path: NodePath): SentenceEditResult {
  const found = groupAt(doc, ctx, path);
  if ('ok' in found) return found;
  const { item: group, parent } = found.placed;
  if (group.mode === 'none') return refuseSentence('ungroup-none');
  if (!parent || group.implicit) return refuse('no-parent-group');
  const status = { code: 'ungrouped', mode: group.mode, count: group.children.length } as const;
  if (parent.container === undefined) {
    return withStatus(setConnective(doc, ctx, group.path, 'any'), status);
  }
  return withStatus(unwrapGroup(doc, ctx, group.path), status);
}
