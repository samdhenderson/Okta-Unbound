/**
 * @module sidepanel/hooks/useUsersTabState
 * @description Orchestrates every piece of Users-tab state so the tab is pure composition.
 *
 * @remarks
 * - It owns the tab's shell state (selected user, merged error channel, lifecycle result
 *   banner, detected-user dismissal, compare-modal open flag) and wires together the feature
 *   hooks it coordinates: page context ({@link useUserContext}), membership loading and
 *   attribution ({@link useUserMemberships}), the debounced user search
 *   ({@link useUsersTabSearch}), the on-demand detected-user loader
 *   ({@link useDetectedUser}), the lifecycle actions ({@link useUserLifecycleActions}) and the
 *   Add-to-Group modal ({@link useAddToGroup}).
 * - It owns the post-add success flash: `recentlyAddedGroupId` names the group the membership
 *   list flashes once, and {@link UseUsersTabStateReturn.confirmAddToGroup} wraps the modal's
 *   confirm so that group is captured before the modal resets itself.
 * - {@link App} hides the Users tab rather than unmounting it, so `isActive` is threaded into
 *   the three things that can reach Okta without a click: live user-page detection, the
 *   user-search debounce and the Add-to-Group type-ahead. The search debounce is also gated on
 *   `nav.isRoot`, so a query typed just before pushing a rung cannot land after the push and
 *   clear that rung's user.
 * - `panes` is {@link sidepanel/hooks/useUserDetailPanes.useUserDetailPanes} (which of the
 *   rung's three panes is on screen, and the loads gated on it) and `profileEdit` is
 *   {@link sidepanel/hooks/useUsersTabProfileEdit.useUsersTabProfileEdit} (the draft, the
 *   blast-radius prediction and the undo). This file keeps the lift: `setSelectedUser` is
 *   handed in as `onUserUpdated`, because there is no `user` cache key and the object Okta
 *   returns after a save has nowhere else to land.
 * - It owns the tab's {@link sidepanel/hooks/useViewStack.useViewStack} stack (a user's
 *   detail, their comparison, or an org-wide report), so `isDetailOpen` and `isCompareOpen`
 *   are derived from the stack and a cross-tab deep link resets it before loading. Opening a
 *   report is {@link sidepanel/hooks/useUsersReportRung.useUsersReportRung}'s business.
 */

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import type React from 'react';
import type { GroupMembership, OktaUser } from '../../shared/types';
import type { AlertAction, AlertMessageData } from '../components/shared/AlertMessage';
import { invalidate } from '../cache/entityCache';
import { useOktaApi } from './useOktaApi';
import type { MemberRuleAttribution } from '../../shared/membership/memberRuleAttribution';
import { cacheKeys } from '../cache/keys';
import { userDisplayName } from '../../shared/utils/userDisplay';
import { useUserContext } from './useUserContext';
import { useUserMemberships } from './useUserMemberships';
import { useUsersTabSearch } from './useUsersTabSearch';
import { useDetectedUser } from './useDetectedUser';
import { useUserLifecycleActions } from './useUserLifecycleActions';
import { useAddToGroup } from './useAddToGroup';
import { useViewStack, type ViewStack } from './useViewStack';
import type { UserDestination, UsersReport } from '../contexts/NavigationContext';
import { useUserDetailPanes, type UseUserDetailPanesReturn } from './useUserDetailPanes';
import { useUserQualification, type UseUserQualificationReturn } from './useUserQualification';
import { useUsersTabProfileEdit, type UserProfileEditing } from './useUsersTabProfileEdit';
import type { ReadFailure } from '../../shared/readFailure';

/** Options for {@link useUsersTabState}. */
export interface UseUsersTabStateOptions {
  /** Chrome tab id of the connected Okta tab; required for all user/group API calls. */
  targetTabId?: number;
  /**
   * One-shot request to open a specific user (e.g. from the Overview's "View all
   * groups"): the hook fetches that user + their memberships, then calls
   * {@link UseUsersTabStateOptions.onUserSelected} to clear the request.
   */
  selectedUserId?: string | null;
  /**
   * Where inside the requested user to land. Held until that user has loaded,
   * then applied once, because a pane cannot be opened on a rung that is not there yet.
   */
  selectedUserDestination?: UserDestination;
  /** Invoked once {@link UseUsersTabStateOptions.selectedUserId} has been consumed. */
  onUserSelected?: () => void;
  /**
   * Whether the Users tab is the selected top-level tab. Gates live page-context
   * re-detection, the search debounce and the Add-to-Group type-ahead so a hidden
   * tab spends no scheduler budget. Defaults to `true`.
   */
  isActive?: boolean;
  /**
   * Ref on the pushed view's container, owned by the tab. Handed to
   * {@link sidepanel/hooks/useViewStack.useViewStack} so focus moves into a pushed
   * comparison; passed **in** rather than returned, per that hook's contract.
   */
  compareViewRef?: React.RefObject<HTMLElement | null>;
}

/**
 * One pushed view of the Users tab's stack: a user's **detail** page, then a
 * **comparison** anchored on that user, or an org-wide **report**, pushed from
 * the search rung, which is about people but no one person.
 */
export type UsersViewEntry =
  | {
      kind: 'detail';
      /** Id of the user whose profile + memberships are shown. */
      userId: string;
      /** That user's display name at push time, for the breadcrumb/title. */
      userName: string;
    }
  | {
      kind: 'compare';
      /** Id of the user the comparison is anchored on (its left-hand side). */
      userId: string;
      /** That user's display name at push time, for the breadcrumb/subtitle. */
      userName: string;
    }
  | {
      kind: 'report';
      /** Which org-wide report the rung holds. */
      report: UsersReport;
    };

/**
 * What each org-wide report's rung is called: its crumb label and the header's
 * title, and the header's one-line blurb. Kept beside the stack, as
 * `useRulesTabNav` keeps its crumb labels, so the trail and the header read one
 * table and never disagree about what a report is called.
 */
export const USERS_REPORTS: Record<UsersReport, { title: string; blurb: string }> = {
  'sign-in-trouble': {
    title: 'Refused or locked out today',
    blurb:
      'Across the org: people refused at sign-in or MFA, or locked out, and what two or more of them share',
  },
};

/** The user a pushed rung is about, or `null` for a report rung (and the root). */
export const rungUserId = (entry: UsersViewEntry | undefined): string | null =>
  entry && entry.kind !== 'report' ? entry.userId : null;

/** Return shape of {@link useUsersTabState}. */
export interface UseUsersTabStateReturn {
  /** Okta org origin from the page context; used to build admin deep links. */
  oktaOrigin: string | null;
  /** The user whose profile + memberships the tab is showing, or `null`. */
  selectedUser: OktaUser | null;
  /**
   * The selected user's memberships, each classified DIRECT vs RULE_BASED, or
   * `undefined` when nobody has read them: before a user is picked, and after a
   * load that failed. See {@link useUserMemberships} for why this is not `[]`.
   */
  memberships: GroupMembership[] | undefined;
  /** True while a user's memberships are being loaded/analysed. */
  isLoadingMemberships: boolean;
  /** The tab's single merged error channel (search / load / membership failures). */
  error: string | null;
  /**
   * Why the last user search failed, as a reason code, or `null`. Rendered in
   * place of {@link error} when set, since that message can be Okta's own text.
   */
  searchFailure: ReadFailure | null;
  /** Run the user search again: the failed search's Retry and the tab's refresh subject. */
  retrySearch: () => void;
  /** Dismisses the merged error banner. */
  dismissError: () => void;
  /** Result banner for lifecycle / add-to-group / profile-save outcomes. */
  resultMessage: AlertMessageData | null;
  /**
   * The result banner's inline action, when the outcome offers one; today only
   * the `Undo` after a confirmed profile save. Written only together with the
   * message, through one setter that clears it, so a lifecycle result cannot
   * inherit the previous save's Undo button.
   */
  resultAction: AlertAction | null;
  /** Dismisses the result banner and its action. */
  dismissResultMessage: () => void;
  /** Current search box value. */
  searchQuery: string;
  /** Updates the search box, (re)arming the 600ms debounce. */
  setSearchQuery: (query: string) => void;
  /** Latest committed search results. */
  searchResults: OktaUser[];
  /** True while a debounced search is in flight. */
  isSearching: boolean;
  /**
   * Whether Okta held matches back from `searchResults`, its own answer, from the
   * search response's `Link` header. The results list needs it so one capped page
   * is never rendered as the number of people who match.
   */
  resultsTruncated: boolean;

  /** Selects a user from the search results and loads their memberships. */
  selectUser: (user: OktaUser) => Promise<void>;
  /** Clears the search, selection, memberships and both banners. */
  clearSearch: () => void;
  /**
   * The tab's sub-navigation stack: search → a user's detail → their comparison,
   * or search → an org-wide report.
   */
  nav: ViewStack<UsersViewEntry>;
  /** Whether a user's detail page is the view on screen. */
  isDetailOpen: boolean;
  /** Whether a comparison is the view on screen (the stack's second rung). */
  isCompareOpen: boolean;
  /**
   * Asks Okta which rules manage one of the selected user's memberships.
   * `undefined` when there is no selected user or no connected tab, which hides
   * the per-row "Prove it" action rather than offering one that cannot work.
   * One request per call, for the row whose button was pressed.
   */
  proveMembershipSource?: (groupId: string) => Promise<MemberRuleAttribution>;
  /**
   * Asks Okta about several of the selected user's memberships as one tracked
   * operation, resolving to an answer per group id. A group with no entry was
   * not asked. `undefined` under the same conditions as the single form.
   */
  proveMembershipSources?: (groupIds: string[]) => Promise<Map<string, MemberRuleAttribution>>;
  /** Pushes the comparison view for the selected user. No-op without one. */
  openCompare: () => void;
  /** Pops the comparison view, returning to the search + profile body. */
  closeCompare: () => void;
  /**
   * The second user a forwarded comparison arrived with, for the comparison to
   * load in place of its search phase; `null` once that comparison is closed.
   */
  comparePreset: string | null;
  /**
   * Reloads the selected user's memberships in place after the comparison view
   * copies a group onto them. Deliberately does NOT touch the selected user or the
   * view stack, so adding a group never closes the comparison.
   */
  refreshSelectedUserMemberships: () => void;
  /** Lifecycle actions (suspend / unsuspend / reset password) and their confirm modal. */
  lifecycle: ReturnType<typeof useUserLifecycleActions>;
  /** The Add-to-Group modal's state machine (type-ahead, selection, add). */
  addToGroup: ReturnType<typeof useAddToGroup>;
  /**
   * The detail rung's three panes: which one is on screen, and the apps and
   * profile data each loads on first entry
   * ({@link sidepanel/hooks/useUserDetailPanes.useUserDetailPanes}).
   */
  panes: UseUserDetailPanesReturn;
  /**
   * The rung's two zero-request qualification checks (*Check rule* over the
   * inventory, *Check group* over a searched group) and the check in scope
   * ({@link sidepanel/hooks/useUserQualification.useUserQualification}).
   */
  qualification: UseUserQualificationReturn;
  /**
   * Everything that makes the Profile pane editable: the header's verbs, the
   * per-attribute cells and the save confirmation's props. Composed in
   * {@link sidepanel/hooks/useUsersTabProfileEdit.useUsersTabProfileEdit} so this
   * orchestrator gains one field rather than three hooks' worth of state.
   */
  profileEdit: UserProfileEditing;
  /**
   * Publishes a profile save made *outside* the Profile pane, today the Compare
   * rung's left column, which edits this same `selectedUser`. There is no `user`
   * cache key, so an unlifted save leaves every surface showing values Okta no
   * longer holds; the Compare view refuses to edit that column without this.
   */
  applySelectedUserUpdate: (user: OktaUser) => void;
  /**
   * The Add-to-Group modal's confirm handler. Use this in place of
   * {@link UseUsersTabStateReturn.addToGroup}'s own `confirmAddToGroup`. It snapshots
   * the group being confirmed before delegating, so the row for that group can flash
   * once the add resolves; every other `addToGroup` member is passed through unchanged.
   */
  confirmAddToGroup: () => Promise<void>;
  /**
   * Id of the group most recently added via the Add-to-Group modal, so its row in the
   * membership list can play a one-shot success flash; `null` once the flash is over.
   */
  recentlyAddedGroupId: string | null;
}

/**
 * Breadcrumb label per rung: the detail rung is named for its user, so the trail
 * reads `Users › Jane Doe › Compare users` rather than repeating the tab name; a
 * report rung is named for its report.
 */
const viewCrumbLabel = (entry: UsersViewEntry): string => {
  switch (entry.kind) {
    case 'detail':
      return entry.userName;
    case 'compare':
      return 'Compare users';
    case 'report':
      return USERS_REPORTS[entry.report].title;
  }
};

/** Stable breadcrumb key: the same user can appear on both rungs at once. */
const viewCrumbKey = (entry: UsersViewEntry): string =>
  entry.kind === 'report' ? `report-${entry.report}` : `${entry.kind}-${entry.userId}`;

/** Hook owning all Users-tab state and the wiring between its feature hooks. */
export function useUsersTabState({
  targetTabId,
  selectedUserId,
  selectedUserDestination,
  onUserSelected,
  isActive = true,
  compareViewRef,
}: UseUsersTabStateOptions): UseUsersTabStateReturn {
  const { oktaOrigin } = useUserContext(isActive);
  const [isLoadingMemberships, setIsLoadingMemberships] = useState(false);
  const [selectedUser, setSelectedUser] = useState<OktaUser | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchFailure, setSearchFailure] = useState<ReadFailure | null>(null);
  // The banner and its inline action are two pieces of state with one writer:
  // every publisher goes through `publishResult`, which clears the action unless
  // the caller passes a new one.
  const [resultMessage, setResultMessage] = useState<AlertMessageData | null>(null);
  const [resultAction, setResultAction] = useState<AlertAction | null>(null);
  const publishResult = useCallback((message: AlertMessageData, action?: AlertAction) => {
    setResultMessage(message);
    setResultAction(action ?? null);
  }, []);
  // A destination waits for its user: the request is cleared as soon as the load
  // starts, but the pane it names can only open once that user is on the rung.
  const [pendingDestination, setPendingDestination] = useState<
    ({ userId: string } & UserDestination) | null
  >(null);
  // The second user a forwarded comparison arrives with, handed to the pushed
  // comparison and cleared when it is popped.
  const [comparePreset, setComparePreset] = useState<string | null>(null);

  // Id of the group most recently added, so its row can play a one-shot success
  // flash. `pendingAddGroupIdRef` is set synchronously at confirm-click time,
  // before the modal resets its own state, and read once the add resolves.
  const [recentlyAddedGroupId, setRecentlyAddedGroupId] = useState<string | null>(null);
  const pendingAddGroupIdRef = useRef<string | null>(null);

  // The search + profile body stays mounted (hidden) and the comparison renders
  // as its sibling, so the selected user, their memberships and the search box
  // all survive a push→pop round trip.
  const nav = useViewStack<UsersViewEntry>({
    rootLabel: 'User Search',
    getLabel: viewCrumbLabel,
    getKey: viewCrumbKey,
    viewRef: compareViewRef,
  });
  const currentView = nav.currentEntry?.kind ?? 'search';
  const isDetailOpen = currentView === 'detail';
  const isCompareOpen = currentView === 'compare';

  // Membership loading + attribution lives in the shared hook; the orchestrator
  // keeps the merged `error` banner and the `isLoadingMemberships` flag through
  // its callbacks.
  const { memberships, rules, loadMemberships, clearMemberships } = useUserMemberships({
    targetTabId,
    oktaOrigin,
    onError: setError,
    onLoadingChange: setIsLoadingMemberships,
  });

  // Debounced user search. A fresh search clears the selected user and its
  // memberships via `onSearchStart`, and reports failures through the tab's one
  // merged `error` channel.
  const onSearchStart = useCallback(() => {
    setSelectedUser(null);
    clearMemberships();
  }, [clearMemberships]);

  // Gated on `nav.isRoot` as well as `isActive`: the search box is hidden, not
  // unmounted, once a rung is pushed, so a keystroke typed just before the push
  // would otherwise fire `onSearchStart` after it and clear that rung's user.
  const {
    searchQuery,
    setSearchQuery,
    searchResults,
    setSearchResults,
    isSearching,
    resultsTruncated,
    retrySearch,
  } = useUsersTabSearch({
    targetTabId,
    onError: setError,
    onFailure: setSearchFailure,
    onSearchStart,
    enabled: isActive && nav.isRoot,
  });

  /**
   * Put the stack on `user`'s detail rung, **idempotently**. A membership
   * reload and the comparison's group copy both re-select the same user, and
   * without the guard each would push a duplicate rung. Held in a ref rather
   * than read off `nav.currentEntry`, which `useViewStack` documents as a trap,
   * and cleared whenever the stack returns to root.
   */
  const detailUserIdRef = useRef<string | null>(null);
  const { push: pushView } = nav;
  const showUserDetail = useCallback(
    (user: OktaUser) => {
      if (detailUserIdRef.current === user.id) return;
      detailUserIdRef.current = user.id;
      pushView({ kind: 'detail', userId: user.id, userName: userDisplayName(user) });
    },
    [pushView],
  );

  // Returning to the search results ends the detail rung, so the next selection —
  // even of the same user — pushes afresh rather than being swallowed as a repeat.
  useEffect(() => {
    if (nav.isRoot) detailUserIdRef.current = null;
  }, [nav.isRoot]);

  const handleSelectUser = useCallback(
    async (user: OktaUser) => {
      if (!targetTabId) return;

      setRecentlyAddedGroupId(null);
      // The reader chose someone themselves: a destination still waiting for a
      // forwarded user no longer applies.
      setPendingDestination(null);
      setSelectedUser(user);
      showUserDetail(user);
      await loadMemberships(user);
    },
    [targetTabId, loadMemberships, showUserDetail],
  );

  // Memberships have changed, so drop the cached analysis before reloading, then
  // flash the row for the group captured in `pendingAddGroupIdRef`.
  const handleUserAddedToGroup = useCallback(
    async (user: OktaUser) => {
      invalidate(cacheKeys.userMemberships(user.id));
      await handleSelectUser(user);
      setRecentlyAddedGroupId(pendingAddGroupIdRef.current);
    },
    [handleSelectUser],
  );

  // `animate-affirm-flash`'s final keyframe holds `border-color: transparent`
  // under fill-mode `both`, so the class must come back off after its one-shot
  // duration or the row's normal border stays overridden.
  useEffect(() => {
    if (!recentlyAddedGroupId) return;
    // Mirrors `--dur-tell` (500ms), the `animate-affirm-flash` duration in
    // tailwind.css — keep the two in step if that token moves.
    const AFFIRM_FLASH_MS = 500;
    const timer = window.setTimeout(() => setRecentlyAddedGroupId(null), AFFIRM_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [recentlyAddedGroupId]);

  /**
   * Drop the cached analysis for one user and load it again from their *current*
   * profile, without touching `selectedUser` or the view stack, so copying a
   * group from the comparison never closes it.
   *
   * Takes the user rather than reading `selectedUser`, because a profile write's
   * reload must classify against the attributes it just wrote and
   * `selectedUser` is whatever this callback's render closed over.
   */
  const refreshMembershipsFor = useCallback(
    (user: OktaUser) => {
      invalidate(cacheKeys.userMemberships(user.id));
      void loadMemberships(user, { force: true });
    },
    [loadMemberships],
  );

  const refreshSelectedUserMemberships = useCallback(() => {
    if (!selectedUser) return;
    refreshMembershipsFor(selectedUser);
  }, [selectedUser, refreshMembershipsFor]);

  // Load the user detected on the page, only on an explicit press.
  const onResetSearch = useCallback(() => {
    setSearchResults([]);
    setSearchQuery('');
  }, [setSearchResults, setSearchQuery]);

  // The detected-user banner and the cross-tab deep link both select a user
  // without going through `handleSelectUser`, so they open the detail rung here.
  // `null` means the selection was cleared, which is the root's business.
  const onDetectedUserSelected = useCallback(
    (user: OktaUser | null) => {
      setSelectedUser(user);
      if (user) showUserDetail(user);
    },
    [showUserDetail],
  );

  const { loadUserById } = useDetectedUser({
    targetTabId,
    loadMemberships,
    onSelectUser: onDetectedUserSelected,
    onError: setError,
    onLoadingChange: setIsLoadingMemberships,
    onResetSearch,
  });

  // Fulfil a one-shot `selectedUserId` request exactly once, then clear it so a
  // repeat navigation can fire again.
  const requestedUserRef = useRef<string | null>(null);
  const { reset: resetNav } = nav;
  useEffect(() => {
    if (!selectedUserId) {
      requestedUserRef.current = null;
      return;
    }
    if (selectedUserId === requestedUserRef.current) return;
    requestedUserRef.current = selectedUserId;
    // The deep-link contract targets a *profile*, so pop any pushed comparison
    // first — otherwise the body it loads into is hidden behind that view.
    resetNav();
    setPendingDestination(
      selectedUserDestination ? { userId: selectedUserId, ...selectedUserDestination } : null,
    );
    loadUserById(selectedUserId);
    onUserSelected?.();
  }, [selectedUserId, selectedUserDestination, loadUserById, onUserSelected, resetNav]);

  // The panel's Back puts a rung back without the tab's state behind it
  // (`useViewStack`'s `restore`): a rung for Ada can come back while Grace is the
  // loaded user. The rung names its user, so load that one — once per arrival, and
  // without pushing a second rung, since the restored one is already there.
  const rungUser = rungUserId(nav.currentEntry);
  const rungUserMismatch = rungUser !== null && rungUser !== selectedUser?.id;
  const restoredUserRef = useRef<string | null>(null);
  useEffect(() => {
    if (!rungUserMismatch) {
      restoredUserRef.current = null;
      return;
    }
    if (!isActive || rungUser === null || restoredUserRef.current === rungUser) return;
    restoredUserRef.current = rungUser;
    detailUserIdRef.current = rungUser;
    void loadUserById(rungUser);
  }, [rungUserMismatch, rungUser, isActive, loadUserById]);

  // Clearing the selected user unmounts the comparison's host, so the stack is
  // popped too rather than leaving a pushed view with nothing behind it.
  const clearSearch = useCallback(() => {
    setSearchQuery('');
    setSearchResults([]);
    setSelectedUser(null);
    setRecentlyAddedGroupId(null);
    clearMemberships();
    setError(null);
    setResultMessage(null);
    setResultAction(null);
    resetNav();
  }, [setSearchQuery, setSearchResults, clearMemberships, resetNav]);

  // Lifecycle actions behind the confirm modal. The orchestrator keeps the result
  // banner and patches the selected user's status in place after a refresh.
  const onUserStatusRefresh = useCallback((status: OktaUser['status']) => {
    setSelectedUser((prev) => (prev ? { ...prev, status } : prev));
  }, []);

  const lifecycle = useUserLifecycleActions({
    targetTabId,
    selectedUser,
    onResult: publishResult,
    onUserStatusRefresh,
  });

  // Add-to-Group modal: debounced group type-ahead plus the add. On success it
  // refreshes memberships; failures go to the tab's result banner.
  const addToGroup = useAddToGroup({
    targetTabId,
    selectedUser,
    onResult: publishResult,
    onAdded: handleUserAddedToGroup,
    enabled: isActive,
  });

  // Captures the group being confirmed BEFORE the modal resets its own
  // `selectedGroup`, so the success handler knows which row to flash.
  const { selectedGroup, confirmAddToGroup: confirmAddToGroupInner } = addToGroup;
  const confirmAddToGroup = useCallback(() => {
    pendingAddGroupIdRef.current = selectedGroup?.id ?? null;
    return confirmAddToGroupInner();
  }, [selectedGroup, confirmAddToGroupInner]);

  const dismissError = useCallback(() => {
    setError(null);
    setSearchFailure(null);
  }, []);
  const dismissResultMessage = useCallback(() => {
    setResultMessage(null);
    setResultAction(null);
  }, []);

  // The one read this orchestrator owns: the membership proof, for one row or a
  // tracked batch, which needs both a selected user and a live tab.
  const { getMembershipRuleProof, getMembershipRuleProofs } = useOktaApi({
    targetTabId: targetTabId ?? null,
  });
  const proveMembershipSource = useMemo(
    () =>
      selectedUser && targetTabId
        ? (groupId: string) => getMembershipRuleProof(groupId, selectedUser.id)
        : undefined,
    [selectedUser, targetTabId, getMembershipRuleProof],
  );
  const proveMembershipSources = useMemo(
    () =>
      selectedUser && targetTabId
        ? (groupIds: string[]) => getMembershipRuleProofs(selectedUser.id, groupIds)
        : undefined,
    [selectedUser, targetTabId, getMembershipRuleProofs],
  );

  // The detail rung's panes. Both loads are gated on their own pane and on
  // `isActive`, so opening a user pays for Groups only.
  const panes = useUserDetailPanes({
    user: selectedUser,
    targetTabId,
    oktaOrigin,
    memberships,
    rules,
    enabled: isActive,
  });

  // The subject is the rung's own user, so both checks cost nothing beyond the
  // group picker's search; the group picker is gated on the tab like every other
  // type-ahead here.
  const qualification = useUserQualification({
    user: selectedUser,
    memberships,
    rules,
    targetTabId: targetTabId ?? null,
    oktaOrigin: oktaOrigin ?? null,
    enabled: isActive,
  });

  // Land a pending destination once its user is the one on the rung. Adjusted
  // during render, after the panes hook has reset a new user to Groups, so a
  // requested pane is the first one painted. Until then the previous user may
  // still be on screen, so a mismatch waits rather than drops; the reader picking
  // someone themselves is what drops it (see `handleSelectUser`).
  //
  // A rule check also waits for the rule inventory, since a rule is resolved by
  // id from it. A rule the inventory does not hold — deleted since the link was
  // made, or an inventory that failed to load — is dropped, never guessed at.
  const { setPane } = panes;
  const { checkGroup, pickRule } = qualification;
  if (pendingDestination && selectedUser?.id === pendingDestination.userId) {
    const { pane, check } = pendingDestination;
    if (pane) {
      setPane(pane);
      setPendingDestination(null);
    } else if (check?.kind === 'group') {
      const { id, name, groupType } = check;
      checkGroup(groupType === undefined ? { id, name } : { id, name, type: groupType });
      setPendingDestination(null);
    } else if (pendingDestination.compareWith && !isLoadingMemberships) {
      // Only once the anchor's memberships have landed — the same gate that holds
      // the Compare button disabled, since the comparison diffs against them.
      setComparePreset(pendingDestination.compareWith);
      pushView({
        kind: 'compare',
        userId: selectedUser.id,
        userName: userDisplayName(selectedUser),
      });
      setPendingDestination(null);
    } else if (check?.kind === 'rule' && rules.status !== 'unresolved') {
      const rule =
        rules.status === 'available' ? rules.rules.find((r) => r.id === check.id) : undefined;
      if (rule) pickRule(rule);
      setPendingDestination(null);
    }
  }

  // `enabled` is the pane gate as well as the tab gate: no draft is begun and no
  // write is sent from a pane nobody is looking at. `setSelectedUser` is the
  // lift — there is no `user` cache key, so the object Okta returns after a save
  // has nowhere else to land.
  const profileEdit = useUsersTabProfileEdit({
    user: selectedUser,
    attributes: panes.attributes,
    memberships,
    rules,
    oktaOrigin,
    mastering: panes.mastering,
    targetTabId,
    enabled: isActive && panes.pane === 'profile',
    onUserUpdated: setSelectedUser,
    onMembershipsChanged: refreshMembershipsFor,
    onResult: publishResult,
  });

  const { pop: popCompare } = nav;
  // A comparison closed is a preset spent: reopening it is the reader's own pick.
  useEffect(() => {
    if (!isCompareOpen) setComparePreset(null);
  }, [isCompareOpen]);
  const openCompare = useCallback(() => {
    if (!selectedUser) return;
    pushView({ kind: 'compare', userId: selectedUser.id, userName: userDisplayName(selectedUser) });
  }, [selectedUser, pushView]);
  const closeCompare = popCompare;

  return {
    oktaOrigin,
    selectedUser,
    memberships,
    isLoadingMemberships,
    error,
    searchFailure,
    retrySearch,
    dismissError,
    resultMessage,
    resultAction,
    dismissResultMessage,
    searchQuery,
    setSearchQuery,
    searchResults,
    isSearching,
    resultsTruncated,
    selectUser: handleSelectUser,
    clearSearch,
    nav,
    isDetailOpen,
    isCompareOpen,
    proveMembershipSource,
    proveMembershipSources,
    openCompare,
    closeCompare,
    comparePreset,
    refreshSelectedUserMemberships,
    lifecycle,
    addToGroup,
    panes,
    qualification,
    profileEdit,
    applySelectedUserUpdate: setSelectedUser,
    confirmAddToGroup,
    recentlyAddedGroupId,
  };
}
