/**
 * @module guide/chapters/policies/frames
 * @description The Policies chapter's framed pieces: the policy rung fed fixtures, the refused-read state, and the count line that counts up on the show's stage.
 * @see docs/guide.md
 */
import React from 'react';
import Assemble from '../../show/Assemble';
import {
  DetailSection,
  EmptyState,
  HeaderSummary,
  ListCountRow,
  TimestampFacts,
} from '../../../sidepanel/components/shared';
import PolicyRulesList from '../../../sidepanel/components/policies/PolicyRulesList';
import { policyIdentity } from '../../../sidepanel/components/policies/policyIdentity';
import { useCountUp } from '../../../sidepanel/hooks/useCountUp';
import { noop, type PolicyFixture } from './fixtures';

interface GuidePolicyRungProps {
  /** The policy and its rules, both static. */
  fixture: PolicyFixture;
  /**
   * On the show's stage the rules land one at a time; the reader scene leaves
   * this off.
   */
  cascade?: boolean;
}

/**
 * The policy rung as the panel draws it, minus the fetch: the header's summary
 * from the same `policyIdentity` builder the tab hands `PageHeader`, then the
 * real rules list in the rung's Rules section. The real `PolicyDetailView`
 * reads its rules through the entity cache, which the frame rule forbids, so
 * the rules are handed in as fixtures; everything else is the panel's own.
 */
export const GuidePolicyRung: React.FC<GuidePolicyRungProps> = ({ fixture, cascade }) => {
  const { policy, rules } = fixture;
  const list = <PolicyRulesList rules={rules} isLoading={false} failure={null} />;
  return (
    <div className="space-y-(--sp-rung)">
      <HeaderSummary summary={policyIdentity(policy).summary} />
      {(policy.description || policy.created || policy.lastUpdated) && (
        <DetailSection title="About">
          {policy.description && (
            <p className="mb-3 text-sm text-neutral-700">{policy.description}</p>
          )}
          <TimestampFacts
            facts={[
              { label: 'Created', date: policy.created },
              { label: 'Updated', date: policy.lastUpdated, recency: true },
            ]}
          />
        </DetailSection>
      )}
      <DetailSection
        title="Rules"
        description="Okta evaluates these in priority order; the first that matches applies."
      >
        {cascade ? <Assemble selector="ul > li">{list}</Assemble> : list}
      </DetailSection>
    </div>
  );
};

/**
 * The tab when Okta refuses the read, as the panel draws it: the bare
 * `EmptyState` on the canvas, which is what `PoliciesListPanel` hands to
 * `ScrollableList` for this case. No card around it, because the tab puts none
 * there. The show's last pose and the second reader scene are this one
 * component, so the two cannot drift apart.
 */
export const RefusedState: React.FC = () => (
  <EmptyState
    icon="shield"
    title="Policies are not readable by this admin role"
    description="Okta refused the read. An admin role with policy read access can list app authentication policies; this one cannot, so the panel has nothing to show."
    actions={[{ label: 'Check again', onClick: noop, variant: 'secondary' }]}
  />
);

/**
 * The count line the tab states above its cards, counting to the number of
 * policies as they land. Both figures come from the same count, so the line
 * can never say it is showing more policies than it loaded. The row owns the
 * gap below it, which is why the card stack under it carries no top margin.
 */
export const CountedPolicies: React.FC<{ total: number }> = ({ total }) => {
  const { value } = useCountUp(total);
  return <ListCountRow shown={value} of={value} />;
};
