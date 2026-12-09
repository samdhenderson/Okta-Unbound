/**
 * @module sidepanel/components/rules/builder/ruleBuilderIdentity
 * @description Turns the builder rung's subject into the header's identity descriptor. The
 * builder edits one rule's condition, or a new rule's.
 *
 * @remarks
 * - For an existing rule, the header describes that rule exactly as {@link ruleIdentity}
 *   does: status, id and counts. The descriptor is keyed apart from the detail rung, so the
 *   header crossfades on the push. Its notice says where the draft lives, in place of a
 *   Broken rule's.
 * - A new rule has no Okta facts to state, so its header names it as new and says only that.
 * - Pure: no JSX, no `oktaOrigin`, and no `link`, because Okta has no per-rule route.
 *
 * @see docs/page-shell.md
 */
import type { FormattedRule } from '../../../../shared/types';
import type { EntityIdentityDescriptor, SummaryNotice } from '../../shared/identityDescriptor';
import { ruleIdentity } from '../ruleIdentity';
import type { RuleDraftKey } from './useRuleDrafts';

/** Where a draft lives: the notice the builder adds to a rule's summary. */
const DRAFT_NOTICE: SummaryNotice = {
  tone: 'info',
  text: 'Draft, held in this panel only and never saved to disk.',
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
    return {
      key: `builder:${draftKey}`,
      name: 'New rule',
      summary: { lead: { traits: [] }, counts: [], notice: DRAFT_NOTICE },
    };
  }
  const base = ruleIdentity(rule);
  // The lead and counts are the rule's; the notice says where this draft lives.
  return {
    ...base,
    key: `builder:${draftKey}`,
    summary: { ...base.summary, notice: DRAFT_NOTICE },
  };
}
