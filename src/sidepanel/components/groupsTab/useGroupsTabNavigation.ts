/**
 * @module sidepanel/components/groupsTab/useGroupsTabNavigation
 * @description The Groups tab's view stack: the pushed group or comparison rung, scroll capture, and the list's open, compare and analyze handlers.
 * @see docs/page-shell.md
 */
import React, { useState, useCallback, useRef } from 'react';
import type { GroupSummary } from '../../../shared/types';
import { useViewStack } from '../../hooks/useViewStack';
import { useScrollPreservation } from '../../hooks/useScrollPreservation';
import { groupCrumbKey, groupCrumbLabel, type GroupsRung, type PanePush } from './groupsRung';

interface UseGroupsTabNavigationOptions {
  /** The loaded list; a pushed group is re-resolved against it. */
  groups: GroupSummary[];
  isActive: boolean;
  /** The panel's one scroller; a no-op when omitted. */
  scrollRootRef?: React.RefObject<HTMLElement | null>;
}

/** Owns the Groups tab's view stack and the handlers that push rungs onto it. */
export function useGroupsTabNavigation({
  groups,
  isActive,
  scrollRootRef,
}: UseGroupsTabNavigationOptions) {
  // Sub-navigation: the list stays mounted (hidden) and the detail view renders as
  // its sibling, so nothing the list accumulated is lost on the way back.
  const detailViewRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // A stable stand-in for a caller that supplied no scroller, so the hook is never
  // called conditionally.
  const noScroller = useRef<HTMLElement | null>(null);
  const [panePush, setPanePush] = useState<PanePush | null>(null);
  const nav = useViewStack<GroupsRung>({
    rootLabel: 'Groups',
    getLabel: groupCrumbLabel,
    getKey: groupCrumbKey,
    viewRef: detailViewRef,
  });
  // Visible only when this tab is selected *and* no detail view is pushed. The
  // subject is the panel's shared scroller, which is never `display: none` — the
  // offset is clamped rather than destroyed, because the pushed detail view is a
  // different height. `TabPanel`'s preservation of the same node does not collide:
  // that one transitions on a tab switch, this one on a push or pop.
  const captureListScroll = useScrollPreservation(
    scrollRootRef ?? noScroller,
    isActive && nav.isRoot,
  );

  // Re-resolve the pushed group against the live list so a refresh while drilled in
  // updates the detail view instead of stranding it on the snapshot that was pushed.
  const pushedRung = nav.currentEntry;
  const pushedGroup = pushedRung?.kind === 'group' ? pushedRung.group : undefined;
  const detailGroup = pushedGroup
    ? (groups.find((g) => g.id === pushedGroup.id) ?? pushedGroup)
    : undefined;
  const comparedGroups = pushedRung?.kind === 'compare' ? pushedRung.groups : undefined;

  const { push: pushView } = nav;
  const handleOpenDetail = useCallback(
    (group: GroupSummary) => {
      // `display: none` destroys the scroll box, so bank scrollTop before the push.
      captureListScroll();
      setPanePush(null);
      pushView({ kind: 'group', group });
    },
    [captureListScroll, pushView],
  );

  // Compare pushes a rung, from the list's 2–5 tick or a group rung's picker. The
  // groups are the ones named at the press; the list keeps its ticks underneath.
  const handleCompare = useCallback(
    (picked: GroupSummary[]) => {
      if (picked.length < 2 || picked.length > 5) return;
      captureListScroll();
      pushView({ kind: 'compare', groups: picked });
    },
    [captureListScroll, pushView],
  );

  // A row's "Analyze member source" action: the analysis costs one paginated
  // member read, so it runs in the detail view — the one surface that can show
  // its cost, progress and failure — and banks its result for the row's meter.
  const handleAnalyzeSource = useCallback(
    (group: GroupSummary) => {
      captureListScroll();
      setPanePush({ groupId: group.id, pane: 'members' });
      pushView({ kind: 'group', group });
    },
    [captureListScroll, pushView],
  );

  return {
    nav,
    pushView,
    panePush,
    setPanePush,
    detailViewRef,
    listRef,
    detailGroup,
    comparedGroups,
    handleOpenDetail,
    handleCompare,
    handleAnalyzeSource,
  };
}
