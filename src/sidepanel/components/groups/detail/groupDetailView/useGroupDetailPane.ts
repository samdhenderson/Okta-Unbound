/**
 * @module sidepanel/components/groups/detail/groupDetailView/useGroupDetailPane
 * @description Which pane the group rung shows, the filter an Insights jump hands the Members
 * pane, and the working-set entry that records the open pane.
 * @see docs/state-management.md
 */
import { useCallback, useState } from 'react';
import { useWorkingSetEntry } from '../../../../hooks/useWorkingSetEntry';
import type { MemberFilter } from '../../../members/memberAnalytics';
import type { GroupSummary } from '../../../../../shared/types';
import type { GroupDetailTab } from '../groupDetailTab';
import { GROUP_DETAIL_TABS } from './groupDetailViewConfig';

interface UseGroupDetailPaneOptions {
  group: GroupSummary;
  oktaOrigin?: string | null;
  initialPane?: GroupDetailTab;
  initialMemberFilter?: MemberFilter;
  isActive: boolean;
}

export function useGroupDetailPane({
  group,
  oktaOrigin,
  initialPane,
  initialMemberFilter,
  isActive,
}: UseGroupDetailPaneOptions) {
  // The initializer runs once, so a later `initialPane` change does not
  // retroactively move a reader who is already looking at a tab.
  const [activeTab, setActiveTab] = useState<GroupDetailTab>(initialPane ?? 'members');

  /*
    The Insights → Members jump: picking an attribute row switches pane and
    arrives with the filter applied. Held here because this is the only place
    that owns both panes.

    Identified by **object reference**, not by value: `useMemberFilters` applies
    a new reference once and forgets it, so re-picking the same dimension and
    value is a fresh request rather than a no-op. Not `initialFilters` — the
    explorer stays mounted, so an initial value would be read once and silently
    dropped.
  */
  const [pendingMemberFilter, setPendingMemberFilter] = useState<MemberFilter | null>(
    initialPane === 'members' ? (initialMemberFilter ?? null) : null,
  );

  const filterMembersBy = useCallback((filter: MemberFilter) => {
    setPendingMemberFilter(filter);
    setActiveTab('members');
  }, []);

  const openInsights = useCallback(() => setActiveTab('insights'), []);

  // Here rather than in the navigation machinery: this rung is the only surface
  // that knows kind, id, name and open pane at once. Gated on `isActive` so a
  // rung hidden behind another top-level tab does not keep re-asserting itself
  // as the most recent thing the reader looked at.
  useWorkingSetEntry({
    origin: oktaOrigin,
    kind: 'group',
    id: group.id,
    name: group.name,
    pane: GROUP_DETAIL_TABS.find((tab) => tab.key === activeTab)?.label,
    enabled: isActive,
  });

  return { activeTab, setActiveTab, pendingMemberFilter, filterMembersBy, openInsights };
}
