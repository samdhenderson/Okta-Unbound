/**
 * @module sidepanel/components/rules/builder/useLoadedRawRule
 * @description The builder's one read of the rule as Okta holds it, when it opens on an
 * existing rule.
 *
 * @remarks
 * - The rules list carries a formatted rule, whose `conditionExpression` is the raw text
 *   unless the rule has none. Then the formatter substitutes the display sentinel
 *   `No condition specified`, and a list restored from storage may carry no
 *   `conditionExpression` at all. Editing against either would send a guard expression Okta
 *   does not hold, and the save would refuse as changed-since.
 * - So the builder reads the raw rule (`GET /api/v1/groups/rules/{id}`) once per rule version,
 *   keyed on its `lastUpdated` so a save's reload re-reads, and takes the condition and the
 *   excluded users from it.
 * - It is one request, through the scheduler, gated on `isActive` via {@link useOwedLoad}.
 * - A read that fails leaves `raw` absent, and the builder falls back to the formatted rule.
 * - A read belongs to the version it was made for. Once the rule moves on, the old answer is
 *   not handed out.
 *
 * @see docs/rule-builder.md
 */
import { useState } from 'react';
import type { FormattedRule, OktaGroupRule } from '../../../../shared/types';
import { useOwedLoad } from '../../../hooks/useOwedLoad';
import { createLogger } from '../../../../shared/utils/logger';

const log = createLogger('useLoadedRawRule');

/** Options for {@link useLoadedRawRule}. */
export interface UseLoadedRawRuleOptions {
  /** The rule being edited; `null` for a new rule, which reads nothing. */
  rule: Pick<FormattedRule, 'id' | 'lastUpdated'> | null;
  /** The rung's read; absent when no Okta tab is connected. */
  getRawGroupRule?: (ruleId: string) => Promise<OktaGroupRule | null>;
  /** Whether the rung is on screen. */
  isActive: boolean;
}

/**
 * Read the rule being edited once per version.
 *
 * @param options - See {@link UseLoadedRawRuleOptions}.
 * @returns The raw rule for the current version, or `undefined` while unread or unreadable.
 */
export function useLoadedRawRule({
  rule,
  getRawGroupRule,
  isActive,
}: UseLoadedRawRuleOptions): OktaGroupRule | undefined {
  const [held, setHeld] = useState<{ version: string; raw: OktaGroupRule } | null>(null);
  const version = rule && getRawGroupRule ? `${rule.id}:${rule.lastUpdated}` : null;

  useOwedLoad(version, isActive, () => {
    if (!rule || !getRawGroupRule || version === null) return;
    const ruleId = rule.id;
    Promise.resolve()
      .then(() => getRawGroupRule(ruleId))
      .then((raw) => {
        if (raw && raw.id === ruleId) setHeld({ version, raw });
      })
      .catch((err: unknown) => {
        // Identifier and outcome only — never the rule body.
        log.debug('Rule read for the builder failed; using the listed rule', {
          ruleId,
          message: err instanceof Error ? err.message : String(err),
        });
      });
  });

  return held !== null && held.version === version ? held.raw : undefined;
}
