/**
 * @module sidepanel/components/groupsTab/useGroupDeepLink
 * @description Opens the requested group's rung when a group link elsewhere in the panel is followed.
 * @see docs/page-shell.md
 */
import React, { useEffect, useRef } from 'react';
import type { GroupSummary } from '../../../shared/types';
import type { ViewStack } from '../../hooks/useViewStack';
import type { UseGroupsLoaderResult } from '../../hooks/useGroupsLoader';
import type { GroupDetailTab, GroupInsightsSection } from '../groups/detail/groupDetailTab';
import type { MemberFilter } from '../members/memberAnalytics';
import type { GroupsRung, PanePush } from './groupsRung';

interface UseGroupDeepLinkOptions {
  selectedGroupId?: string | null;
  selectedGroupPane?: GroupDetailTab;
  selectedGroupMemberFilter?: MemberFilter;
  selectedGroupSection?: GroupInsightsSection;
  onGroupSelected?: () => void;
  groups: GroupSummary[];
  loading: boolean;
  loadAllGroups: UseGroupsLoaderResult['loadAllGroups'];
  setSearchMode: (mode: 'live' | 'cached') => void;
  nav: ViewStack<GroupsRung>;
  pushView: (rung: GroupsRung) => void;
  setPanePush: React.Dispatch<React.SetStateAction<PanePush | null>>;
}

// Deep-link from anywhere in the panel: when a group id arrives, open that group's
// detail rung — at the named pane, or the rung's default. A group not in the loaded
// list triggers a cached load on demand, then this effect runs again.
export function useGroupDeepLink({
  selectedGroupId,
  selectedGroupPane,
  selectedGroupMemberFilter,
  selectedGroupSection,
  onGroupSelected,
  groups,
  loading,
  loadAllGroups,
  setSearchMode,
  nav,
  pushView,
  setPanePush,
}: UseGroupDeepLinkOptions): void {
  const navHandledRef = useRef<string | null>(null);
  const navLoadRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedGroupId) {
      navHandledRef.current = null;
      navLoadRef.current = null;
      return;
    }
    if (navHandledRef.current === selectedGroupId) return;
    const target = groups.find((g) => g.id === selectedGroupId);
    if (!target) {
      // Target isn't in the loaded list. Kick a cached load once so it can appear,
      // then wait for `groups`/`loading` to update and re-run this effect.
      if (!loading && navLoadRef.current !== selectedGroupId) {
        navLoadRef.current = selectedGroupId;
        setSearchMode('cached');
        void loadAllGroups();
      }
      return;
    }
    navHandledRef.current = selectedGroupId;

    // The deep-link contract targets the group's *rung*: pop whatever rung is open
    // (another group's, say) so the arrival is one level deep, then push.
    nav.reset();
    setPanePush(
      selectedGroupPane
        ? {
            groupId: target.id,
            pane: selectedGroupPane,
            memberFilter: selectedGroupMemberFilter,
            sectionArrival:
              selectedGroupPane === 'insights' && selectedGroupSection
                ? { section: selectedGroupSection }
                : undefined,
          }
        : null,
    );
    pushView({ kind: 'group', group: target });
    onGroupSelected?.();
    // Re-running only on id/groups/loading avoids churn from `nav`'s unstable
    // identity while still reacting when a load completes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedGroupId,
    selectedGroupPane,
    selectedGroupMemberFilter,
    selectedGroupSection,
    groups,
    loading,
  ]);
}
