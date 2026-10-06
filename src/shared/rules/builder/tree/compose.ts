/**
 * @module shared/rules/builder/tree/compose
 * @description Composing tree edits: run one edit, re-project, run the next
 * against the result, and return the whole as one patch against the original
 * document.
 *
 * Paths move when text does, so a second edit is planned against the text the
 * first one produced, never against stale offsets. The combined patch is the
 * one stretch between the longest unchanged prefix and suffix, so every byte
 * neither edit touched is carried through exactly as it was.
 */

import { editDoc, type RuleDoc } from '../document';
import type { TextPatch } from '../patch';
import { finish, refuse, type TreeEditResult } from './editKit';

/**
 * The one patch turning `before` into `after`: the stretch between their
 * longest common prefix and suffix. None when they are equal.
 *
 * @param before - The original text.
 * @param after - The edited text.
 * @returns At most one patch.
 */
export function diffPatches(before: string, after: string): TextPatch[] {
  if (before === after) return [];
  const limit = Math.min(before.length, after.length);
  let start = 0;
  while (start < limit && before[start] === after[start]) start++;
  let tail = 0;
  while (
    tail < limit - start &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail++;
  }
  return [{ start, end: before.length - tail, text: after.slice(start, after.length - tail) }];
}

/** One step of a composition: an edit planned against the document so far. */
export type EditStep = (doc: RuleDoc) => TreeEditResult;

/**
 * Run edits in order, each against the document the one before produced, and
 * return them as one patch against `doc`. The first refusal is returned as is.
 *
 * @param doc - The document.
 * @param steps - The edits, in order.
 * @param allowEmpty - Whether an empty result is acceptable.
 * @returns One patch (none when nothing changed), or the first refusal.
 */
export function composeEdits(
  doc: RuleDoc,
  steps: readonly EditStep[],
  allowEmpty = false,
): TreeEditResult {
  let current = doc;
  for (const step of steps) {
    const result = step(current);
    if (!result.ok) return result;
    const edited = editDoc(current, result.patches);
    if (!edited.ok) return refuse('would-not-parse');
    current = edited.doc;
  }
  return finish(doc, diffPatches(doc.source, current.source), allowEmpty);
}
