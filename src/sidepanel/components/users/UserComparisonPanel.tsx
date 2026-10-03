/**
 * @module sidepanel/components/users/UserComparisonPanel
 * @description View-stack host for the two-user comparison — the Users tab's mount site.
 *
 * It owns the {@link sidepanel/hooks/useUserComparison.useUserComparison} instance
 * and renders the shared {@link UserComparisonView} with no dialog chrome: the tab
 * shows the comparison as a **pushed view**, under one `PageHeader`.
 *
 * It stays mounted while the tab is at the root of its view stack, so the
 * comparison's state is cleared by `useUserComparison`'s reset effect rather than
 * an unmount, and the element focus returns to on `pop` is still in the document.
 * Two props meet the obligations that creates:
 *
 * - {@link UserComparisonPanelProps.isActive} — false while popped, which drives
 *   the reset.
 * - {@link UserComparisonPanelProps.searchEnabled} — false while popped *or* while
 *   the tab is hidden, so a mounted comparison never becomes a background caller
 *   of the Okta user-search API.
 *
 * Staying mounted preserves React state but not scroll offset. The comparison owns
 * no scroll box — it scrolls the app root scroller every root-scrolling tab shares
 * — so this panel runs its own
 * {@link sidepanel/hooks/useScrollPreservation} against that scroller, as
 * {@link TabPanel} does for a top-level tab. The hook's `capture()` escape hatch is
 * unused: the state update that hides this panel is the Users tab's `nav.pop()`,
 * which this component is not told about, and the passive mirror is the hook's
 * answer for that case. A first push opens at the top.
 */
import React, { useLayoutEffect, useRef } from 'react';
import UserComparisonView from './UserComparisonView';
import { useUserComparison } from '../../hooks/useUserComparison';
import { useScrollPreservation } from '../../hooks/useScrollPreservation';
import type { OktaUser, GroupMembership } from '../../../shared/types';

/**
 * The nearest ancestor that actually scrolls, found by walking up from a node this
 * panel owns rather than by a hard-coded selector.
 *
 * @param node - The panel's own anchor element.
 * @returns The first ancestor whose computed `overflow-y` scrolls, else `null`, in
 * which case scroll preservation is inert.
 */
function findScrollContainer(node: HTMLElement | null): HTMLElement | null {
  for (let el = node?.parentElement ?? null; el; el = el.parentElement) {
    const { overflowY } = window.getComputedStyle(el);
    if (overflowY === 'auto' || overflowY === 'scroll') return el;
  }
  return null;
}

/** Props for {@link UserComparisonPanel}. */
export interface UserComparisonPanelProps {
  /**
   * Whether a comparison view is currently pushed. Going false resets the
   * comparison, so the next push starts from a pristine search phase.
   */
  isActive: boolean;
  /**
   * Whether the debounced user search may reach Okta — the comparison is pushed
   * *and* the Users tab is selected. That is also exactly "the comparison is on
   * screen", so it gates the scroll mirror too: the root scroller is shared, and a
   * mirror left attached while the tab is hidden would bank another tab's offset.
   */
  searchEnabled: boolean;
  /** The "context" user being compared from (the tab's selected user). */
  contextUser: OktaUser;
  /** The context user's group memberships, used as the left-hand comparison baseline. */
  /**
   * The context user's memberships, or `undefined` when the read failed. The
   * comparison blocks on the absence rather than diffing against an empty list —
   * see {@link useUserComparison}'s `contextGroups`.
   */
  contextGroups: GroupMembership[] | undefined;
  /**
   * Okta org origin. Two uses: the deep link offered for a group the user must
   * *leave*, and the cache/storage key for the org profile schema and display
   * configuration behind the Attributes tab. Absent, both degrade to defaults.
   */
  oktaOrigin?: string | null;
  /** Tab id of the Okta admin tab; API calls are scheduled against it. */
  targetTabId: number;
  /** Called after a group is copied onto the context user so the tab can refresh it. */
  onGroupsChanged: () => void;
  /**
   * Publishes a context-user profile save back to whoever owns that user. The
   * context user is the Users tab's `selectedUser`, held in React state rather than
   * the entity cache, so **without this prop the left column is read-only**.
   */
  onContextUserUpdated?: (user: OktaUser) => void;
  /** A second user chosen upstream; see {@link useUserComparison}'s `presetComparedUserId`. */
  presetComparedUserId?: string | null;
}

/** Hosts the comparison surface inside the Users tab's view stack. */
const UserComparisonPanel: React.FC<UserComparisonPanelProps> = ({
  isActive,
  searchEnabled,
  contextUser,
  contextGroups,
  oktaOrigin,
  targetTabId,
  onGroupsChanged,
  onContextUserUpdated,
  presetComparedUserId,
}) => {
  const comparison = useUserComparison({
    isActive,
    searchEnabled,
    contextUser,
    contextGroups,
    targetTabId,
    // Also what keys the org profile schema and the admin's profile display
    // config behind the Attributes tab, not only the deep link below.
    oktaOrigin,
    onGroupsChanged,
    onContextUserUpdated,
    presetComparedUserId,
  });

  // The anchor is a node this panel owns; the preserved offset is the scroller's.
  const anchorRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLElement | null>(null);
  // Declared BEFORE `useScrollPreservation` so this layout effect runs first: the
  // hook reads `scrollRef.current` in a layout effect of its own.
  useLayoutEffect(() => {
    scrollRef.current = findScrollContainer(anchorRef.current);
  }, []);
  // On screen = pushed *and* the tab shown.
  useScrollPreservation(scrollRef, isActive && searchEnabled);

  return (
    <div ref={anchorRef}>
      <UserComparisonView
        contextUser={contextUser}
        comparison={comparison}
        oktaOrigin={oktaOrigin}
      />
    </div>
  );
};

export default UserComparisonPanel;
