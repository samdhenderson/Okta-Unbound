/**
 * @module sidepanel/components/rules/useRuleSeedRequest
 * @description Opens the rule builder on a new rule when another tab asks for one, such as
 * the group page's **Create feeding rule** or Home's **Build**.
 *
 * @remarks
 * - A request is one-shot. It takes a fresh new-rule draft slot, writes the seed there
 *   ({@link seedEnvelope}, with the expression as the draft text), pushes the builder rung,
 *   then reports the request consumed so the parent can clear it.
 * - A new rule starts with empty text, so the seed is an ordinary draft. **Discard** and a
 *   landed create both empty the slot.
 * - A request seen once is never pushed again, even if the parent has not cleared it yet.
 * - Cross-tab navigation reaches it through the `ruleDraft` handler in `NavigationContext`.
 *
 * @see docs/rule-builder.md
 */
import { useEffect, useRef } from 'react';
import type { RuleDrafts } from './builder/useRuleDrafts';
import { normalizeSeed, seedEnvelope, type RuleBuilderSeed } from './builder/ruleBuilderSeed';
import type { RuleBuilderEntry } from './useRulesTabNav';

/** Options for {@link useRuleSeedRequest}. */
export interface UseRuleSeedRequestOptions {
  /** The pending request from another tab, or `null` when none. */
  request: RuleBuilderSeed | null | undefined;
  /** The tab's draft store. */
  drafts: Pick<RuleDrafts, 'nextNewKey' | 'writeEnvelope'>;
  /** Push the builder rung. */
  openBuilder: (target: Omit<RuleBuilderEntry, 'kind'>) => void;
  /** Whether the tab is on screen. A request waits until it is. */
  isActive: boolean;
  /** Called once the request has opened the builder, so the parent can clear it. */
  onConsumed?: () => void;
}

/**
 * Turn a cross-tab "draft a rule for this group" request into a seeded builder rung.
 */
export function useRuleSeedRequest({
  request,
  drafts,
  openBuilder,
  isActive,
  onConsumed,
}: UseRuleSeedRequestOptions): void {
  const handled = useRef<RuleBuilderSeed | null>(null);
  const { nextNewKey, writeEnvelope } = drafts;

  useEffect(() => {
    if (!request || !isActive || handled.current === request) return;
    handled.current = request;
    const seed = normalizeSeed(request);
    const draftKey = nextNewKey();
    // With no draft under the fresh key yet, the envelope's draft takes this text.
    writeEnvelope(draftKey, seedEnvelope(seed), seed.expression ?? '');
    openBuilder({ ruleId: null, draftKey });
    onConsumed?.();
  }, [request, isActive, nextNewKey, writeEnvelope, openBuilder, onConsumed]);
}
