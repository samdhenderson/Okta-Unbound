/**
 * @module sidepanel/components/policies/PolicyRulesList
 * @description Read-only list of one auth policy's rules, with the policy's own load
 * states. It is the body of a policy's rung (one screen in the detail view),
 * {@link PolicyDetailView}. Each rule shows its priority, name, status and a System badge.
 *
 * @remarks
 * - Owns the loading, error and empty states for this one policy, so the surrounding
 *   card stays simple.
 * - Renders only validated scalar fields, and one narrowed read of `conditions`: the
 *   custom expression (`extractPolicyRuleCustomExpression`), shown as sentences by
 *   {@link PolicyRuleExpression}.
 * - Names and expressions are end-user-controlled Okta data. They render as text
 *   through React's escaping.
 */
import React from 'react';
import { ListRow, ReadFailureAlert } from '../shared';
import type { ReadFailure } from '../../../shared/readFailure';
import {
  extractPolicyRuleCustomExpression,
  type AccessPolicyKind,
} from '../../../shared/schemas/okta';
import PolicyRuleExpression from './PolicyRuleExpression';
import type { CustomExpressionSchema } from './customExpressionTypes';
import LoadingSpinner from '../shared/LoadingSpinner';
import type { OktaPolicyRule } from '../../../shared/schemas/okta';
import { policyStatusClasses, policyStatusLabel } from './policyStatus';

interface PolicyRulesListProps {
  /** The policy's validated rules; `null` until the first load resolves. */
  rules: OktaPolicyRule[] | null;
  /** Whether the rules fetch is in flight with nothing yet to show. */
  isLoading: boolean;
  /** Why the rules fetch failed, or `null`. */
  failure: ReadFailure | null;
  /** Re-reads the rules; offered as Retry when the failure is retryable. */
  onRetry?: () => void;
  /** The profile schema the rules' custom expressions read by, once loaded. */
  expressionSchema?: CustomExpressionSchema;
  /** The policy's kind, which decides how its rules' custom expressions read. */
  policyKind?: AccessPolicyKind;
}

/** Renders the rules of a single auth policy (loading / error / empty / populated). */
const PolicyRulesList: React.FC<PolicyRulesListProps> = ({
  rules,
  isLoading,
  failure,
  onRetry,
  expressionSchema,
  policyKind,
}) => {
  if (isLoading) {
    return <LoadingSpinner size="sm" message="Loading rules…" centered />;
  }

  if (failure) {
    return (
      <ReadFailureAlert
        subject="This policy’s rules did not load."
        failure={failure}
        onRetry={onRetry}
      />
    );
  }

  if (!rules || rules.length === 0) {
    return <p className="text-sm text-neutral-600">This policy has no rules.</p>;
  }

  return (
    <ul className="space-y-2" data-testid="policy-rules-list">
      {rules.map((rule) => (
        <ListRow key={rule.id} as="li" density="compact" testId={`policy-rule-${rule.id}`}>
          <div className="flex items-center gap-3">
            <span
              className="shrink-0 rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 font-mono text-xs text-neutral-600"
              title="Evaluation priority"
            >
              {rule.priority ?? '—'}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm text-neutral-900">
              {rule.name ?? rule.id}
            </span>
            {rule.system && (
              <span className="shrink-0 rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-xs font-medium text-neutral-600">
                System
              </span>
            )}
            {policyStatusLabel(rule.status) && (
              <span
                className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold ${policyStatusClasses(rule.status)}`}
              >
                {policyStatusLabel(rule.status)}
              </span>
            )}
          </div>
          <div className="empty:hidden mt-2">
            <PolicyRuleExpression
              custom={extractPolicyRuleCustomExpression(rule.conditions)}
              schema={expressionSchema}
              policyKind={policyKind}
            />
          </div>
        </ListRow>
      ))}
    </ul>
  );
};

export default PolicyRulesList;
