/**
 * @module sidepanel/components/policies/PolicyDetailView
 * @description The Auth Policies tab's detail rung: one app authentication policy's rules, in
 * evaluation order.
 *
 * @remarks
 * - The tab's `PageHeader` states the policy (status, kind, priority, timestamps) from
 *   {@link policyIdentity}, and the body never repeats them. It holds what a fact cell cannot:
 *   the description, then the rules.
 * - The strip is {@link PolicyActionBar}, which holds no verb on a read-only rung.
 * - The rules are read through {@link useEntityQuery} keyed `cacheKeys.policyRules(id)`: one
 *   request, gated on the tab being on screen, and served from the session cache on a return
 *   visit.
 * - Policy and rule names are end-user-controlled Okta data, rendered as text through React's
 *   escaping.
 *
 * @see docs/page-shell.md
 */
import React from 'react';
import { DetailSection } from '../shared';
import PolicyActionBar from './PolicyActionBar';
import PolicyRulesList from './PolicyRulesList';
import { useCustomExpressionSchema } from './customExpressionSchema';
import { cacheKeys } from '../../cache/keys';
import { useEntityQuery } from '../../cache/useEntityQuery';
import {
  extractAccessPolicyKind,
  extractPolicyRuleCustomExpression,
  type OktaPolicyListItem,
  type OktaPolicyRule,
} from '../../../shared/schemas/okta';

/** Props for {@link PolicyDetailView}. */
export interface PolicyDetailViewProps {
  /** The validated policy the rung describes. */
  policy: OktaPolicyListItem;
  /** Fetches a policy's rules (the tab passes `api.getPolicyRules`). */
  loadRules: (policyId: string) => Promise<OktaPolicyRule[]>;
  /** `false` while the tab is hidden: the read waits. */
  isActive: boolean;
}

/** Renders one policy's rung body: its strip, its description, and its rules. */
const PolicyDetailView: React.FC<PolicyDetailViewProps> = ({ policy, loadRules, isActive }) => {
  const {
    data: rules,
    isLoading,
    failure,
    refetch,
  } = useEntityQuery<OktaPolicyRule[]>(
    cacheKeys.policyRules(policy.id),
    () => loadRules(policy.id),
    { enabled: isActive },
  );

  // The profile schema is fetched only once a rule on screen carries a custom expression.
  const showsExpression = (rules ?? []).some(
    (rule) => extractPolicyRuleCustomExpression(rule.conditions).kind === 'expression',
  );
  const expressionSchema = useCustomExpressionSchema(showsExpression);

  return (
    <div className="space-y-(--sp-rung)" data-testid="policy-detail-view">
      <PolicyActionBar policyName={policy.name ?? policy.id} />
      {/* Admin-written prose: the header's fact cells would truncate it. */}
      {policy.description && (
        <DetailSection title="About">
          <p className="text-sm text-neutral-700">{policy.description}</p>
        </DetailSection>
      )}
      <DetailSection
        title="Rules"
        description="Okta evaluates these in priority order; the first that matches applies."
      >
        <PolicyRulesList
          rules={rules}
          isLoading={isLoading}
          failure={failure}
          onRetry={() => void refetch()}
          expressionSchema={expressionSchema}
          policyKind={extractAccessPolicyKind(policy._embedded)}
        />
      </DetailSection>
    </div>
  );
};

export default PolicyDetailView;
