/**
 * @module sidepanel/components/rules/builder/ruleBuilderSeed
 * @description A new rule's starting point when another surface asks for one: the group it
 * would feed and, only when the asking surface established them, a starting condition and a
 * name.
 *
 * @remarks
 * - A seed carries established values only. The group is the page the reader was on. An
 *   expression is one the reader built (Home's **Build**). Nothing here guesses a name or a
 *   condition.
 * - The seed is written as a fresh new-rule draft. Its envelope goes through
 *   `RuleDrafts.writeEnvelope`, and its expression becomes the draft's text. The builder's
 *   **Create** therefore reads the target from the same draft the envelope section edits.
 */
import type { DraftEnvelope } from './useRuleDrafts';

/** What a surface hands the builder to start a new rule from. */
export interface RuleBuilderSeed {
  /** The group the new rule would assign users to, as its one starting target. */
  groupId: string;
  /** A starting condition the reader already wrote or built. Trimmed; empty is none. */
  expression?: string;
  /** A starting rule name the reader already chose. Trimmed; empty is none. */
  name?: string;
}

/**
 * The seed with its text trimmed and empty fields dropped, so an all-whitespace
 * expression or name never reaches the draft as if it were one.
 *
 * @param seed - The seed as the asking surface sent it.
 * @returns The seed the builder entry carries.
 */
export function normalizeSeed(seed: RuleBuilderSeed): RuleBuilderSeed {
  const expression = seed.expression?.trim() ?? '';
  const name = seed.name?.trim() ?? '';
  return {
    groupId: seed.groupId,
    ...(expression ? { expression } : {}),
    ...(name ? { name } : {}),
  };
}

/**
 * The envelope a seed stages on its new-rule draft: the seeded group as the one
 * target, and the seeded name when there is one.
 *
 * @param seed - A normalized seed ({@link normalizeSeed}).
 * @returns The envelope to write under the new draft's key.
 */
export function seedEnvelope(seed: RuleBuilderSeed): DraftEnvelope {
  return { groupIds: [seed.groupId], ...(seed.name ? { name: seed.name } : {}) };
}
