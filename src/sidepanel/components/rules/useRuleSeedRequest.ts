/**
 * @module sidepanel/components/rules/useRuleSeedRequest
 * @description Opens the builder on a new rule when another tab asks for one — the
 * group page's **Create feeding rule**, Home's **Build** — through the app's
 * cross-tab navigation (`NavigationContext`'s `ruleDraft` handler).
 *
 * A request is one-shot: it allocates a fresh new-rule slot, writes the seed there
 * as a draft — the envelope ({@link seedEnvelope}) and the expression as its text —
 * pushes the builder on that slot, and reports the request consumed so the parent
 * clears it. A new rule's starting text is empty, so the seed is a draft like any
 * typed text: **Discard** and a landed create both empty the slot. A request seen once is never pushed again, even if the parent has not
 * cleared it yet.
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
 *
 * @param options - See {@link UseRuleSeedRequestOptions}.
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
