/**
 * @module sidepanel/components/rules/builder/ruleBuilderIdentity
 * @description Turns the builder rung's subject into the header's identity descriptor. The
 * builder edits one rule's condition, or a new rule's.
 *
 * @remarks
 * - For an existing rule, the header describes that rule exactly as {@link ruleIdentity}
 *   does: status, id and counts. The descriptor is keyed apart from the detail rung, so the
 *   header crossfades on the push. It adds one `Draft` fact saying where the draft lives.
 * - A new rule has no Okta facts to state, so its header names it as new and says only that.
 * - Pure: no JSX, no `oktaOrigin`, and no `link`, because Okta has no per-rule route.
 */
import type { FormattedRule } from '../../../../shared/types';
import type { EntityIdentityDescriptor, IdentityFact } from '../../shared/identityDescriptor';
import { ruleIdentity } from '../ruleIdentity';
import type { RuleDraftKey } from './useRuleDrafts';

/** Where a draft lives: the one fact the builder adds to a rule's identity. */
const DRAFT_FACT: IdentityFact = {
  kind: 'text',
  label: 'Draft',
  text: 'Held in this panel only',
  title: 'Drafts are kept in memory while the panel is open and are never saved to disk',
};

/**
 * Build the header identity descriptor for the builder rung.
 *
 * @param rule - The rule being drafted against, or `null` for a new rule.
 * @param draftKey - The draft's key, which keys the descriptor.
 * @returns The descriptor `PageHeader` renders.
 */
export function ruleBuilderIdentity(
  rule: FormattedRule | null,
  draftKey: RuleDraftKey,
): EntityIdentityDescriptor {
  if (!rule) {
    return { key: `builder:${draftKey}`, name: 'New rule', rows: [[DRAFT_FACT]] };
  }
  const base = ruleIdentity(rule);
  // Identity and counts are the rule's; its timestamps describe the saved rule, not
  // this draft, so they give way to the draft fact.
  const [identityRow = [], counts = []] = base.rows;
  return { ...base, key: `builder:${draftKey}`, rows: [identityRow, counts, [DRAFT_FACT]] };
}
