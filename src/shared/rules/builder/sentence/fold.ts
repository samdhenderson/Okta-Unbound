/**
 * @module shared/rules/builder/sentence/fold
 * @description What a folded group shows. A group nested deeper than the editor indents is
 * drawn as one tile, such as "any of 3 conditions · title is “VP”, department is “Sales”,
 * 1 more", and is opened on its own.
 *
 * @remarks
 * - Plain data only: the mode, how many rows it holds, the first two as summaries, and how
 *   many more there are.
 * - The UI words it (`sentenceCopy`) and decides the depth it folds at.
 *
 * @see docs/rule-builder.md
 */

import { summarizeRow, type RowSummary } from './summary';
import type { GroupMode, SentenceGroup } from './types';

/** How many rows a folded group previews. */
export const FOLD_PREVIEWS = 2;

/** A folded group's summary. */
export interface FoldSummary {
  readonly mode: GroupMode;
  /** How many rows the group holds. */
  readonly count: number;
  /** The first {@link FOLD_PREVIEWS} rows, in order. */
  readonly previews: readonly RowSummary[];
  /** How many rows the previews leave out. */
  readonly more: number;
}

/**
 * Summarise a group for its folded tile.
 *
 * @param group - The group.
 * @returns Its mode, size, first rows and the rest's count.
 */
export function foldSummary(group: SentenceGroup): FoldSummary {
  const count = group.children.length;
  return {
    mode: group.mode,
    count,
    previews: group.children.slice(0, FOLD_PREVIEWS).map(summarizeRow),
    more: Math.max(0, count - FOLD_PREVIEWS),
  };
}
