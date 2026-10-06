/**
 * @module sidepanel/components/rules/builder/RuleConditionFactsContext
 * @description Overrides the rule-condition facts for a subtree — the seam tests and
 * stories use to render the builder as it behaves once a fact is verified. Production
 * mounts none; readers fall back to `RULE_CONDITION_FACTS` (`useRuleConditionFacts`).
 */
import React, { type ReactNode } from 'react';
import type { RuleConditionFacts } from '../../../../shared/rules/ruleConditionFacts';
import { RuleConditionFactsContext } from './useRuleConditionFacts';

/** Props for {@link RuleConditionFactsProvider}. */
export interface RuleConditionFactsProviderProps {
  /** The facts every reader beneath sees in place of `RULE_CONDITION_FACTS`. */
  facts: RuleConditionFacts;
  /** The subtree. */
  children: ReactNode;
}

/**
 * Override the rule-condition facts for a subtree. Tests and stories only; see
 * `useRuleConditionFacts` for the reader.
 *
 * @param props - See {@link RuleConditionFactsProviderProps}.
 */
const RuleConditionFactsProvider: React.FC<RuleConditionFactsProviderProps> = ({
  facts,
  children,
}) => (
  <RuleConditionFactsContext.Provider value={facts}>{children}</RuleConditionFactsContext.Provider>
);

export default RuleConditionFactsProvider;
