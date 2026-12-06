/**
 * @module shared/rules/builder/sentence/moveIntents
 * @description Moving rows: a drag's drop (`relocateRow`), and Alt+↑/↓ (`moveTargets`,
 * `moveRow`), which swap with the neighbouring row, move into a neighbouring group (at its end
 * moving up, its start moving down), or move out of the group at its edge.
 *
 * @remarks
 * - Every move carries the row's text exactly as written.
 * - Within one group the texts are re-ordered in place. Otherwise the row is inserted at its
 *   destination and then removed from where it was, so a group it leaves with one row
 *   collapses, and a `none` group it leaves empty goes too.
 */

import type { RuleDoc } from '../document';
import { composeEdits } from '../tree/compose';
import { isRefused, refuse } from '../tree/editKit';
import { deleteNode } from '../tree/moveEdits';
import { isPathPrefix, relocate, shiftedByInsert } from '../tree/relocateEdits';
import type { NodePath } from '../tree/types';
import {
  findGroup,
  findRow,
  samePath,
  readDoc,
  refuseSentence,
  withStatus,
  type SentenceContext,
  type SentenceEditResult,
  type SentenceRefusal,
  type StatusMessage,
} from './editKit';
import { insertInto, removalPath, rowText } from './rowIntents';
import { summarizeRow } from './summary';
import type { Sentence, SentenceGroup } from './types';

/**
 * Where a row's path points once another row has been inserted into `group`
 * at `index`. For a group of one lone child, that child becomes the first or
 * second of a new group in its place.
 */
function shifted(path: NodePath, group: SentenceGroup, index: number): NodePath {
  if (group.container !== undefined) return shiftedByInsert(path, group.container, index);
  const lone = group.children[0].path;
  if (!isPathPrefix(lone, path)) return path;
  return [...lone, index === 0 ? 1 : 0, ...path.slice(lone.length)];
}

/**
 * Move a row to a position in any group, as a drag drops it.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param from - The row (a group included).
 * @param to - The destination group.
 * @param index - Where among `to`'s rows as they are now, `0` to their count.
 * @param status - The status to report; a plain `moved` by default.
 * @returns The patches and status, or a refusal (`into-itself` for a group
 *   dropped inside itself).
 */
export function relocateRow(
  doc: RuleDoc,
  ctx: SentenceContext,
  from: NodePath,
  to: NodePath,
  index: number,
  status?: StatusMessage,
): SentenceEditResult {
  const reading = readDoc(doc, ctx);
  if (isRefused(reading)) return reading;
  const { sentence, tree } = reading;
  const row = findRow(sentence, from);
  if (!row?.parent) return refuseSentence('no-such-row');
  const target = findGroup(sentence, to)?.item;
  if (!target) return refuseSentence('no-such-group');
  if (isPathPrefix(from, to)) return refuse('into-itself');
  if (!Number.isInteger(index) || index < 0 || index > target.children.length) {
    return refuse('index-out-of-range');
  }
  const report = status ?? { code: 'moved', row: summarizeRow(row.item) };
  const { parent } = row;
  if (samePath(parent.path, target.path)) {
    if (target.container === undefined) return withStatus({ ok: true, patches: [] }, report);
    return withStatus(relocate(doc, ctx, from, target.container, index), report);
  }
  const text = rowText(tree, from, doc.source);
  const moved = composeEdits(doc, [
    // The first step runs on `doc` itself, so `tree` is its tree.
    (current) => insertInto(current, ctx, tree, target, index, { kind: 'text', text }),
    (current) => {
      const after = readDoc(current, ctx);
      if (isRefused(after)) return after;
      return deleteNode(current, ctx, removalPath(after.sentence, shifted(from, target, index)));
    },
  ]);
  return withStatus(moved, report);
}

/** Where Alt+↑/↓ takes a row. */
export interface MoveTarget {
  /** The destination group's path. */
  readonly group: NodePath;
  /** Where among its rows as they are now (`relocateRow`'s index). */
  readonly index: number;
  /** What the move does, for the status line. */
  readonly code: 'moved-up' | 'moved-down' | 'moved-into' | 'moved-out';
  /** The mode of the group moved into or out of. */
  readonly mode: SentenceGroup['mode'];
}

/**
 * Where Alt+↑ (`up`) or Alt+↓ (`down`) takes a row: past its neighbour; into
 * the neighbour when it is a group (at its end moving up, at its start moving
 * down); out of its group, just before or after it, at the group's edge.
 *
 * @param sentence - The sentence.
 * @param path - The row.
 * @param direction - `up` or `down`.
 * @param top - The group moves stop at (a folded view's group); defaults to the root.
 * @returns The target, or why there is none.
 */
export function moveTargets(
  sentence: Sentence,
  path: NodePath,
  direction: 'up' | 'down',
  top?: NodePath,
): MoveTarget | SentenceRefusal {
  const row = findRow(sentence, path);
  if (!row?.parent) return 'no-such-row';
  const { parent, index } = row;
  const step = direction === 'up' ? -1 : 1;
  const neighbour = parent.children[index + step];
  if (neighbour?.kind === 'group') {
    return {
      group: neighbour.path,
      index: direction === 'up' ? neighbour.children.length : 0,
      code: 'moved-into',
      mode: neighbour.mode,
    };
  }
  if (neighbour) {
    return {
      group: parent.path,
      index: direction === 'up' ? index - 1 : index + 2,
      code: direction === 'up' ? 'moved-up' : 'moved-down',
      mode: parent.mode,
    };
  }
  const outer = findGroup(sentence, parent.path);
  const atTop = top !== undefined && samePath(top, parent.path);
  if (!outer?.parent || atTop) return direction === 'up' ? 'already-first' : 'already-last';
  return {
    group: outer.parent.path,
    index: direction === 'up' ? outer.index : outer.index + 1,
    code: 'moved-out',
    mode: parent.mode,
  };
}

/**
 * Alt+↑/↓: move a row by {@link moveTargets}.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The row.
 * @param direction - `up` or `down`.
 * @param top - The group moves stop at; defaults to the root.
 * @returns The patches and status, or a refusal (`already-first`, `already-last`).
 */
export function moveRow(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
  direction: 'up' | 'down',
  top?: NodePath,
): SentenceEditResult {
  const reading = readDoc(doc, ctx);
  if (isRefused(reading)) return reading;
  const placed = findRow(reading.sentence, path);
  if (!placed) return refuseSentence('no-such-row');
  const target = moveTargets(reading.sentence, path, direction, top);
  if (typeof target === 'string') return refuseSentence(target);
  const row = summarizeRow(placed.item);
  const status: StatusMessage =
    target.code === 'moved-into'
      ? { code: 'moved-into', row, mode: target.mode, side: direction === 'up' ? 'above' : 'below' }
      : target.code === 'moved-out'
        ? { code: 'moved-out', row, mode: target.mode }
        : { code: target.code, row };
  return relocateRow(doc, ctx, path, target.group, target.index, status);
}
