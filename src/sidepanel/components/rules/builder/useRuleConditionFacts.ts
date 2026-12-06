/**
 * @module sidepanel/components/rules/builder/useRuleConditionFacts
 * @description The live-org facts the rule builder's save gate and entry labels branch on,
 * readable anywhere under the Rules tab.
 *
 * @remarks
 * - Production mounts no provider, so every reader gets `RULE_CONDITION_FACTS`. That is the
 *   one checked-in table, where a fact moves from pending to verified only after a live-org
 *   check.
 * - `RuleConditionFactsProvider` is the seam a test or a story uses to render the builder as
 *   it will behave once a fact is verified, without editing that table.
 */
import { createContext, useContext } from 'react';
import {
  RULE_CONDITION_FACTS,
  type RuleConditionFacts,
} from '../../../../shared/rules/ruleConditionFacts';

/** The context behind {@link useRuleConditionFacts}. Defaults to `RULE_CONDITION_FACTS`. */
export const RuleConditionFactsContext = createContext<RuleConditionFacts>(RULE_CONDITION_FACTS);

/** The facts in force here: an override if one is mounted, else `RULE_CONDITION_FACTS`. */
export function useRuleConditionFacts(): RuleConditionFacts {
  return useContext(RuleConditionFactsContext);
}
