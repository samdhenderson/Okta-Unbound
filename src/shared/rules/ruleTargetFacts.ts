/**
 * @module shared/rules/ruleTargetFacts
 * @description What Okta does when a group rule's target groups change — as
 * typed constants, so copy branches on a fact rather than on a sentence.
 *
 * Every member here answers one question the edit, merge and move flows have to
 * state to the admin before they write. Where the question has two possible
 * answers, **both** sentences live in the code, and the one shown is chosen by
 * the constant (`docs/claims.md`: a correctness decision never reads a string
 * written for a human). Flipping a constant is the whole change once a fact is
 * verified; no sentence moves.
 *
 * **Verification.** A fact Okta documents says so and cites the source; the rest
 * are pending a live-org check (the plan's step 0) and say which question
 * settles them. Both copy variants stay in the code behind every flag either
 * way, so a live result that contradicts the docs is a one-value change.
 */

/**
 * The facts the rule-target flows rest on. `readonly` and `as const` so a flow
 * can narrow on a value, and so no caller can flip one at runtime.
 */
export const RULE_TARGET_FACTS = {
  /**
   * Removing group G from a rule's targets leaves the people the rule already
   * added to G in G. **`false`:** Okta takes them out when the rule is
   * reactivated.
   *
   * Documented by Okta: "If a group is removed from the THEN Assign to list,
   * User memberships will be removed by the Group Rule once activated."
   * (support.okta.com, "Okta group rule limitations and restrictions", read
   * 2026-10-01). Still worth confirming live (step 0, question 1). Picks
   * consequence copy (b) "are removed" over (a) "stay".
   */
  removalKeepsMembers: false,
  /**
   * Deleting a rule with `removeUsers` omitted keeps the people it added in
   * their groups.
   *
   * Pending step 0 verification, question 5. Picks the retire copy.
   */
  deleteKeepsMembers: true,
  /**
   * Okta refuses a second rule with an existing rule's name, so a rename can
   * collide.
   *
   * Pending step 0 verification, question 2. Gates the `name-taken` check in
   * `planTargetEdit`: when `false`, a duplicate name is not a block.
   */
  namesAreUnique: true,
  /**
   * `PUT /api/v1/groups/rules/{id}` replaces the rule, so its body must carry
   * the whole rule (name, type, conditions, actions), not only the changed
   * groups.
   *
   * Pending step 0 verification, question 1. `planTargetEdit` builds the full
   * body from the freshly re-read rule either way; a full body is accepted under
   * both answers, so this flag documents the choice rather than gating it.
   */
  putRequiresFullBody: true,
} as const;

/** The type of {@link RULE_TARGET_FACTS}, for a story or test that varies one. */
export type RuleTargetFacts = { readonly [K in keyof typeof RULE_TARGET_FACTS]: boolean };

/**
 * The consequence line for a group being **removed** from a rule's targets.
 *
 * @param groupName - The group's display name.
 * @param facts - The facts to branch on; defaults to {@link RULE_TARGET_FACTS}.
 * @returns Variant (a) when removal keeps members, variant (b) when it does not.
 */
export function removalConsequence(
  groupName: string,
  facts: RuleTargetFacts = RULE_TARGET_FACTS,
): string {
  return facts.removalKeepsMembers
    ? `People this rule added to ${groupName} stay in ${groupName}.`
    : `People this rule added to ${groupName} are removed from ${groupName}.`;
}

/**
 * The consequence line for a group being **added** to a rule's targets. One
 * variant: adding a target is not one of the pending facts.
 *
 * @param groupName - The group's display name.
 */
export function additionConsequence(groupName: string): string {
  return `Everyone this rule matches will be added to ${groupName}.`;
}

/**
 * The members sentence for a merge that retires one rule into a kept one.
 *
 * @param retiredName - The retired rule's name (or a joined list of names).
 * @param keptName - The kept rule's name.
 * @param facts - The facts to branch on; defaults to {@link RULE_TARGET_FACTS}.
 * @returns The keep-members variant or the remove-members variant.
 */
export function retireConsequence(
  retiredName: string,
  keptName: string,
  facts: RuleTargetFacts = RULE_TARGET_FACTS,
): string {
  return facts.deleteKeepsMembers
    ? `People ${retiredName} added stay in their groups; ${keptName} now adds them.`
    : `People ${retiredName} added are removed from their groups; ${keptName} adds them again.`;
}
