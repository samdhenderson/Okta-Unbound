/**
 * @module shared/rules/builder/tree/concatEdits
 * @description The edits a string concatenation (`a + " " + b`) takes over its
 * parts — insert a part, remove one, move one — as pure functions from a
 * {@link RuleDoc} and the concatenation's path to text patches, or a coded
 * refusal.
 *
 * Built on the edit kit: a new part is printed through the proved printer and
 * parenthesised where a `+` operand needs it; removal takes one `+` with the
 * part, and a concatenation left with one part collapses to it
 * (`editKit.removal`); a move swaps two parts' texts exactly as written.
 */

import type { RuleDoc } from '../document';
import type { TextPatch } from '../patch';
import { bindsOfDraft, type DraftNode } from './draft';
import {
  finish,
  isRefused,
  locate,
  refuse,
  splice,
  unprintable,
  type TreeEditContext,
  type TreeEditResult,
} from './editKit';
import { deleteNode, move } from './moveEdits';
import { CONCAT_SYMBOL, fit, slotNeed } from './precedence';
import { printNode } from './print';
import type { NodePath } from './types';

/** The concatenation at a path, in a fresh projection, or why there is none. */
function concatAt(doc: RuleDoc, ctx: TreeEditContext, path: NodePath) {
  const loc = locate(doc, ctx, path);
  if (isRefused(loc)) return loc;
  return loc.node.kind === 'concat' ? { ...loc, node: loc.node } : refuse('not-a-concat');
}

/**
 * Insert a part into a concatenation at a position, joined with `+`.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The concatenation.
 * @param index - Position among its parts, `0` to `parts.length`.
 * @param part - The part to write.
 * @returns One patch, or a refusal.
 */
export function insertPart(
  doc: RuleDoc,
  ctx: TreeEditContext,
  path: NodePath,
  index: number,
  part: DraftNode,
): TreeEditResult {
  const loc = concatAt(doc, ctx, path);
  if (isRefused(loc)) return loc;
  const { parts } = loc.node;
  if (!Number.isInteger(index) || index < 0 || index > parts.length) {
    return refuse('index-out-of-range');
  }
  const printed = printNode(part, ctx.surface, ctx.schema);
  if (!printed.ok) return unprintable(printed);
  const text = fit(printed.text, bindsOfDraft(part), slotNeed(loc.node, index));
  const { source } = doc;
  let patch: TextPatch;
  if (index === parts.length) {
    const end = parts[parts.length - 1].span[1];
    patch = splice(source, end, end, ` ${CONCAT_SYMBOL} ${text}`);
  } else {
    const start = parts[index].span[0];
    patch = splice(source, start, start, `${text} ${CONCAT_SYMBOL} `);
  }
  return finish(doc, [patch]);
}

/**
 * Remove the part at `index` with one adjacent `+`. A concatenation left with
 * one part collapses to it.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The concatenation.
 * @param index - The part's position.
 * @returns The patches, or a refusal.
 */
export function removePart(
  doc: RuleDoc,
  ctx: TreeEditContext,
  path: NodePath,
  index: number,
): TreeEditResult {
  const loc = concatAt(doc, ctx, path);
  if (isRefused(loc)) return loc;
  if (!Number.isInteger(index) || index < 0 || index >= loc.node.parts.length) {
    return refuse('index-out-of-range');
  }
  return deleteNode(doc, ctx, [...path, index]);
}

/**
 * Swap the part at `index` with its neighbour before (`up`) or after (`down`).
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The concatenation.
 * @param index - The part's position.
 * @param direction - `up` (earlier) or `down` (later).
 * @returns Two patches, or a refusal.
 */
export function movePart(
  doc: RuleDoc,
  ctx: TreeEditContext,
  path: NodePath,
  index: number,
  direction: 'up' | 'down',
): TreeEditResult {
  const loc = concatAt(doc, ctx, path);
  if (isRefused(loc)) return loc;
  if (!Number.isInteger(index) || index < 0 || index >= loc.node.parts.length) {
    return refuse('index-out-of-range');
  }
  return move(doc, ctx, [...path, index], direction);
}
