/**
 * @module sidepanel/components/groups/detail/groupDetailView/GroupDetailViewBody
 * @description The group rung's tab strip and its five panes, fed by the container's loads.
 * @see docs/page-shell.md
 */
import React from 'react';
import GroupMembersSection from '../GroupMembersSection';
import GroupAccessSection from '../GroupAccessSection';
import GroupRulesSection from '../GroupRulesSection';
import GroupPushSection from '../GroupPushSection';
import GroupInsightsPane from '../GroupInsightsPane';
import EntityActivitySection from '../../../entityActivity/EntityActivitySection';
import GroupFlowPicture from '../../../entityActivity/groupFlow/GroupFlowPicture';
import { Tabs } from '../../../shared';
import { GROUP_DETAIL_TABS } from './groupDetailViewConfig';
import type { MemberFilter } from '../../../members/memberAnalytics';
import type { MemberCohort } from '../../../members/useMemberCohort';
import type { UseGroupSourceReturn } from '../../../../hooks/useGroupSource';
import type { UseGroupRuleReferencesReturn } from '../../../../hooks/useGroupRuleReferences';
import type { UseGroupAccessGrantsReturn } from '../../../../hooks/useGroupAccessGrants';
import type { UseMemberMfaScanResult } from '../../../../hooks/useMemberMfaScan';
import type { UseGroupMembersSectionReturn } from '../useGroupMembersSection';
import type { MfaCoverageLanding } from '../useInsightsSectionArrival';
import type { GroupDetailTab } from '../groupDetailTab';
import type { GroupSummary } from '../../../../../shared/types';

interface GroupDetailViewBodyProps {
  group: GroupSummary;
  targetTabId: number | null;
  oktaOrigin?: string | null;
  isActive: boolean;
  onNavigateToRule?: (ruleId: string) => void;
  activeTab: GroupDetailTab;
  onTabChange: (tab: GroupDetailTab) => void;
  source: UseGroupSourceReturn;
  references: UseGroupRuleReferencesReturn;
  accessGrants: UseGroupAccessGrantsReturn;
  membersSection: UseGroupMembersSectionReturn;
  mfaScan: UseMemberMfaScanResult;
  memberCohort: MemberCohort;
  proveMemberSource: React.ComponentProps<typeof GroupMembersSection>['onProveMemberSource'];
  resolveRuleGroupName: React.ComponentProps<typeof GroupRulesSection>['resolveGroupName'];
  filterMembersBy: (filter: MemberFilter) => void;
  openInsights: () => void;
  mfaCoverageLanding: MfaCoverageLanding;
}

const GroupDetailViewBody: React.FC<GroupDetailViewBodyProps> = ({
  group,
  targetTabId,
  oktaOrigin,
  isActive,
  onNavigateToRule,
  activeTab,
  onTabChange,
  source,
  references,
  accessGrants,
  membersSection,
  mfaScan,
  memberCohort,
  proveMemberSource,
  resolveRuleGroupName,
  filterMembersBy,
  openInsights,
  mfaCoverageLanding,
}) => (
  <div>
    <Tabs
      tabs={GROUP_DETAIL_TABS}
      activeKey={activeTab}
      onChange={(key) => onTabChange(key as GroupDetailTab)}
      variant="underline"
      ariaLabel="Group detail sections"
    />

    <div className="mt-(--sp-rung)">
      {/* Hidden, not unmounted: the read and any open investigation
          survive a tab switch, and are discarded with the rung. */}
      <div
        role="tabpanel"
        aria-label="Activity"
        hidden={activeTab !== 'activity'}
        className={activeTab === 'activity' ? undefined : 'hidden'}
      >
        <EntityActivitySection
          key={group.id}
          scope={{ by: 'group', id: group.id }}
          viewpoint="group"
          subjectLabel={group.name}
          targetTabId={targetTabId}
          oktaOrigin={oktaOrigin}
          isActive={isActive && activeTab === 'activity'}
          emptyTitle={(since) => `No changes to ${group.name} since ${since}`}
          scopeNote="Membership, app assignment and group changes."
          picture={({ state, ruleNames }) => (
            <GroupFlowPicture
              groupId={group.id}
              name={group.name}
              state={state}
              ruleNames={ruleNames}
            />
          )}
        />
      </div>

      {activeTab === 'members' && (
        <div role="tabpanel" aria-label="Members">
          <GroupMembersSection
            oktaOrigin={oktaOrigin}
            groupType={group.type}
            groupName={group.name}
            memberCount={group.memberCount}
            members={membersSection.members}
            provisional={source.provisionalRoster}
            status={source.memberStatus}
            failure={source.memberFailure}
            onAnalyze={source.analyzeMembers}
            canAnalyze={targetTabId !== null}
            breakdown={source.breakdown}
            memberSourceIndex={source.memberSourceIndex}
            onNavigateToRule={onNavigateToRule}
            onProveMemberSource={proveMemberSource}
            mfaResults={mfaScan.mfaResults}
            scanStatus={mfaScan.scanStatus}
            onRunScan={mfaScan.runScan}
            onRequestConfirm={mfaScan.requestConfirm}
            onCancelConfirm={mfaScan.cancelConfirm}
            removeTarget={membersSection.removeTarget}
            onRequestRemove={membersSection.requestRemove}
            onCancelRemove={membersSection.cancelRemove}
            onConfirmRemove={membersSection.confirmRemove}
            removeStatus={membersSection.removeStatus}
            removeFailure={membersSection.removeFailure}
            onDismissRemoveFailure={membersSection.dismissRemoveFailure}
            onOpenInsights={openInsights}
            cohort={memberCohort}
          />
        </div>
      )}

      {activeTab === 'access' && (
        <div className="space-y-(--sp-rung)" role="tabpanel" aria-label="Access">
          <GroupAccessSection
            oktaOrigin={oktaOrigin}
            apps={accessGrants.apps}
            appsStatus={accessGrants.appsStatus}
            appsFailure={accessGrants.appsFailure}
            onRetry={accessGrants.reload}
            roles={accessGrants.roles}
            rolesStatus={accessGrants.rolesStatus}
            pushMappings={group.pushMappings}
          />

          <GroupPushSection mappings={group.pushMappings} />
        </div>
      )}

      {activeTab === 'rules' && (
        <div role="tabpanel" aria-label="Rules">
          <GroupRulesSection
            assigningRules={source.feedingRules}
            assigningStatus={source.rulesStatus}
            assigningFailure={source.rulesFailure}
            onRetryAssigning={source.refreshRules}
            referencingRules={references.rules}
            referencingStatus={references.status}
            referencingFailure={references.failure}
            onRetryReferencing={references.reload}
            onNavigateToRule={onNavigateToRule}
            resolveGroupName={resolveRuleGroupName}
          />
        </div>
      )}

      {activeTab === 'insights' && (
        <div role="tabpanel" aria-label="Insights">
          <GroupInsightsPane
            onFilterMembers={filterMembersBy}
            groupId={group.id}
            memberCount={group.memberCount}
            members={membersSection.members}
            memberStatus={source.memberStatus}
            failure={source.memberFailure}
            onAnalyzeMembers={source.analyzeMembers}
            canAnalyze={targetTabId !== null}
            feedingRules={source.feedingRules}
            onNavigateToRule={onNavigateToRule}
            mfaResults={mfaScan.mfaResults}
            scanStatus={mfaScan.scanStatus}
            scanFailure={mfaScan.scanFailure}
            onRunScan={mfaScan.runScan}
            onRequestConfirm={mfaScan.requestConfirm}
            onCancelConfirm={mfaScan.cancelConfirm}
            description={group.description}
            created={group.created}
            lastUpdated={group.lastUpdated}
            lastMembershipUpdated={group.lastMembershipUpdated}
            mfaCoverageLanding={mfaCoverageLanding}
          />
        </div>
      )}
    </div>
  </div>
);

export default GroupDetailViewBody;
