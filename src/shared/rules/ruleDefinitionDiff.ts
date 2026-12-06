/**
 * @module shared/rules/ruleDefinitionDiff
 * @description What a rule condition edit changed, as structure: whether the name moved,
 * which target groups came and went, and whether the expression text differs.
 *
 * @remarks
 * - The history row and the undo confirmation both read this. "Did the expression change" is
 *   decided here once, by the same byte-for-byte comparison the edit's changed-since guard
 *   uses, rather than by each surface.
 * - Pure: no I/O and no logging.
 */
import type { RuleDefinitionState } from '../undoTypes';
import { diffGroupIds } from './ruleTargets';

/** The parts of a rule definition that differ between two moments. */
export interface RuleDefinitionDiff {
  /** Whether the name differs. */
  renamed: boolean;
  /** Group ids in `to` but not `from`. */
  addedGroupIds: string[];
  /** Group ids in `from` but not `to`. */
  removedGroupIds: string[];
  /**
   * Whether the expression text differs, compared byte-for-byte. Whitespace
   * counts: Okta stores the text as sent, so a reformatted expression is a
   * different stored value.
   */
  expressionChanged: boolean;
}

/**
 * Compare two moments of one rule's definition.
 *
 * @param from - The earlier side (for an edit, `before`; for a restore, `after`).
 * @param to - The later side.
 * @returns Which parts differ. Group order is ignored; membership is not.
 */
export function diffRuleDefinition(
  from: RuleDefinitionState,
  to: RuleDefinitionState,
): RuleDefinitionDiff {
  const { added, removed } = diffGroupIds(from.groupIds, to.groupIds);
  return {
    renamed: from.name !== to.name,
    addedGroupIds: added,
    removedGroupIds: removed,
    expressionChanged: from.expression !== to.expression,
  };
}
