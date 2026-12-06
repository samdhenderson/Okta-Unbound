/**
 * @module sidepanel/components/groupsTab/GroupsTabRungs
 * @description The Groups tab's pushed rungs: one group's detail view, or a comparison of 2-5 groups.
 * @see docs/page-shell.md
 */
import React from 'react';
import type { GroupSummary } from '../../../shared/types';
import type { ViewStackTransition } from '../../hooks/useViewStack';
import GroupComparisonView from '../groups/compare/GroupComparisonView';
import GroupDetailView from '../groups/detail/GroupDetailView';
import type { GroupsTabProps } from './GroupsTabProps';
import type { PanePush } from './groupsRung';

interface GroupsTabRungsProps extends Pick<
  GroupsTabProps,
  'targetTabId' | 'oktaOrigin' | 'onNavigateToRule' | 'onExportGroup'
> {
  detailGroup: GroupSummary | undefined;
  comparedGroups: GroupSummary[] | undefined;
  panePush: PanePush | null;
  detailViewRef: React.RefObject<HTMLDivElement | null>;
  transition: ViewStackTransition;
  isActive: boolean;
  onCompareGroups: (groups: GroupSummary[]) => void;
  compareGroups: React.ComponentProps<typeof GroupComparisonView>['compareGroups'];
  memberCache: React.ComponentProps<typeof GroupComparisonView>['memberCache'];
}

const GroupsTabRungs: React.FC<GroupsTabRungsProps> = ({
  targetTabId,
  oktaOrigin,
  onNavigateToRule,
  onExportGroup,
  detailGroup,
  comparedGroups,
  panePush,
  detailViewRef,
  transition,
  isActive,
  onCompareGroups,
  compareGroups,
  memberCache,
}) => (
  <>
    {/* Pushed detail view — a sibling of the list, never a replacement for it.
        The animation is decoration only: `useViewStack`'s focus effect runs on
        this same commit, so focus lands here before the first animated frame. */}
    {detailGroup && (
      <div
        ref={detailViewRef}
        tabIndex={-1}
        className={`focus:outline-none ${transition === 'pop' ? 'animate-pop-in' : 'animate-push-in'}`}
      >
        <GroupDetailView
          group={detailGroup}
          targetTabId={targetTabId}
          oktaOrigin={oktaOrigin}
          onNavigateToRule={onNavigateToRule}
          initialPane={panePush?.groupId === detailGroup.id ? panePush.pane : undefined}
          initialMemberFilter={
            panePush?.groupId === detailGroup.id ? panePush.memberFilter : undefined
          }
          sectionArrival={
            panePush?.groupId === detailGroup.id ? panePush.sectionArrival : undefined
          }
          isActive={isActive}
          onExportGroup={onExportGroup}
          onCompareGroups={onCompareGroups}
        />
      </div>
    )}

    {/* The pushed comparison rung — a sibling of the list, like the group rung. */}
    {comparedGroups && (
      <div
        ref={detailViewRef}
        tabIndex={-1}
        data-testid="group-comparison-view"
        className={`focus:outline-none ${transition === 'pop' ? 'animate-pop-in' : 'animate-push-in'}`}
      >
        <GroupComparisonView
          groups={comparedGroups}
          compareGroups={compareGroups}
          memberCache={memberCache}
          isActive={isActive}
        />
      </div>
    )}
  </>
);

export default GroupsTabRungs;
