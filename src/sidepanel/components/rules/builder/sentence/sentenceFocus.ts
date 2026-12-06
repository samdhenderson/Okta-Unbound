/**
 * @module sidepanel/components/rules/builder/sentence/sentenceFocus
 * @description Where focus belongs after a sentence edit, worked out against the patched
 * text's fresh reading. A row that moved, was duplicated or was added keeps the keyboard user's
 * place, and a deleted row hands focus to the row that took its place or the one above.
 *
 * @remarks
 * - A row that moved, or a copy, is found by its text. The move's insertion patch carries the
 *   row's text verbatim (`tree/relocateEdits`), so the row's offset in the new text is where
 *   the patch landed plus where the text sits inside it. The row whose span or inner span
 *   starts there is the one.
 *
 * @see docs/rule-builder.md
 */
import {
  allPlaced,
  findGroup,
  findRow,
  type Placed,
} from '../../../../../shared/rules/builder/sentence/editKit';
import type { Sentence } from '../../../../../shared/rules/builder/sentence/types';
import type { TextPatch } from '../../../../../shared/rules/builder/patch';
import { nodeAt } from '../../../../../shared/rules/builder/tree/navigate';
import type { NodePath, TreeNode } from '../../../../../shared/rules/builder/tree/types';

/** The text an edit wrote, read afresh. */
export interface NextReading {
  readonly tree: TreeNode;
  readonly sentence: Sentence;
  readonly source: string;
  /** The edit's patches, against the text before it. */
  readonly patches: readonly TextPatch[];
}

/** Where focus goes after an edit, or `null` for nowhere in particular. */
export type FocusRule = (next: NextReading) => NodePath | null;

/** Whether a row (or a group with a parent) sits at a path. */
function rowPresent(sentence: Sentence, path: NodePath): boolean {
  return !!findRow(sentence, path) || !!findGroup(sentence, path)?.parent;
}

/**
 * The first of `paths` naming a row, else the root (`[]`), which is the empty
 * group's first control.
 *
 * @param paths - Candidates, best first.
 * @returns The rule.
 */
export const firstRow =
  (paths: readonly NodePath[]): FocusRule =>
  ({ sentence }) =>
    paths.find((path) => rowPresent(sentence, path)) ?? [];

/**
 * The row at `index` of the group at `group`, in the new reading.
 *
 * @param group - The group's path.
 * @param index - The row's position.
 * @returns The rule.
 */
export const childAt =
  (group: NodePath, index: number): FocusRule =>
  ({ sentence }) =>
    findGroup(sentence, group)?.item.children[index]?.path ?? null;

/** A patched offset: `offset` in the old text, past every patch that ends at or before it. */
function shifted(patches: readonly TextPatch[], offset: number, own: TextPatch): number {
  let shift = 0;
  for (const patch of patches) {
    if (patch !== own && patch.end <= offset)
      shift += patch.text.length - (patch.end - patch.start);
  }
  return offset + shift;
}

/** The placed rows whose node starts at `offset`, outermost first. */
function rowsStartingAt(next: NextReading, offset: number): Placed[] {
  return allPlaced(next.sentence).filter(({ item, parent }) => {
    if (!parent) return false;
    if (item.kind === 'group' && item.implicit && item.container === undefined) return false;
    const node = nodeAt(next.tree, item.path);
    return !!node && (node.span[0] === offset || node.inner[0] === offset);
  });
}

/**
 * The row whose text an edit inserted: the moved row, or the copy.
 *
 * @param text - The row's text as it was written (`fullText`), its `!` included.
 * @returns The rule; `null` when no insertion carries the text.
 */
export const insertedRow =
  (text: string): FocusRule =>
  (next) => {
    const own = next.patches.find((patch) => patch.text.includes(text));
    if (!own) return null;
    const offset = shifted(next.patches, own.start, own) + own.text.indexOf(text);
    const found = rowsStartingAt(next, offset);
    return found.length
      ? found.reduce((a, b) => (b.item.path.length < a.item.path.length ? b : a)).item.path
      : null;
  };
