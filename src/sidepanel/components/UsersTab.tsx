/**
 * @module sidepanel/components/UsersTab
 * @description The Users tab: search users and analyse their group memberships. A debounced
 * live search over Okta users (or an auto-load of the user detected on the page) leads to a
 * detail rung of three tabbed panes (the groups the user is in, the apps they can reach and
 * the profile attributes the rules read), with an "Add to Group" flow and per-group membership
 * attribution (rule-based vs. direct) computed by `analyzeMemberships`. Security-sensitive
 * profile fields are never shown.
 *
 * @remarks
 * - Composition only. All state and hook wiring live in
 *   {@link sidepanel/hooks/useUsersTabState.useUsersTabState}, the header in
 *   {@link UserRungHeader}, the action strip in {@link UserActionBar}, the search rung in
 *   `UsersSearchRung`, the report rung in `UsersReportRung` and the selected-user surface in
 *   {@link UserDetailPanel}. The Add-to-Group modal confirms through that hook's
 *   `confirmAddToGroup` wrapper rather than `addToGroup.confirmAddToGroup`, so the group being
 *   added is captured for the membership list's one-shot success flash before the modal resets
 *   itself.
 * - A {@link sidepanel/hooks/useViewStack.useViewStack} stack runs search, then a user's
 *   detail, then their comparison; or search, then the org-wide report of who was refused or
 *   locked out today. It is instantiated inside `useUsersTabState` with this component's
 *   `compareViewRef` passed in. Every region is hidden rather than unmounted, so the search
 *   box, the selected user, their analysed memberships and each pane's filter, pills and open
 *   disclosures survive a push and pop, except the report, mounted only while it is in the
 *   stack, since what it reads is kept only while its page is open. What clears a finished
 *   comparison is `useUserComparison`'s reset effect, not an unmount. One `PageHeader` stays
 *   mounted throughout and swaps its contents. The report is opened by the search rung's strip
 *   verb and by Home's one-shot `report` request, both through
 *   {@link sidepanel/hooks/useUsersReportRung.useUsersReportRung}.
 * - `compareViewRef` rides whichever rung is on screen, because `useViewStack` focuses the
 *   first focusable descendant of that ref: one container wrapping both rungs would send focus
 *   into the hidden one.
 * - The search rung is `UserSearchPanel`, a `Rung` whose strip is `UsersListActionBar` with the
 *   search box as its sub-row. Every page-level verb of a user lives in {@link UserActionBar}
 *   on the detail rung. The account-state verbs sit one press away behind the strip's **More**
 *   disclosure; the tier's open state is owned here rather than in the strip, so it collapses
 *   whenever the rung changes. There is no Export button: the Export tab has no user-scoped
 *   descriptor to open.
 * - This tab owns no scroll box of its own. Its body scrolls the app root scroller
 *   (`scrollRootRef`), so the search rung's offset is banked before a push and put back when
 *   the search is on screen again. `App` hides this tab rather than unmounting it, so it must
 *   be inert while hidden: `isActive` suspends live user-page detection, the user-search
 *   debounce, the Add-to-Group type-ahead and the comparison's own user search, the four
 *   things here that reach Okta without a click.
 */
import React, { useCallback, useRef, useState } from 'react';
import type { RefObject } from 'react';
import AlertMessage from './shared/AlertMessage';
import Rung from './shared/Rung';
import { useRefreshSubject } from '../hooks/useRefreshSubject';
import { useReloadAfterSignIn } from '../hooks/useReloadAfterSignIn';
import {
  AddToGroupModal,
  UserActionBar,
  UserComparisonPanel,
  UserDetailPanel,
  UserQualificationSurface,
  UserRungHeader,
  UsersReportRung,
  UsersSearchRung,
} from './users';
import GroupPickerModal from './qualification/GroupPickerModal';
import RulePickerModal from './qualification/RulePickerModal';
import { useUsersTabState } from '../hooks/useUsersTabState';
import { useUsersReportRung } from '../hooks/useUsersReportRung';
import type { UserDestination, UsersReport } from '../contexts/NavigationContext';

interface UsersTabProps {
  /** Chrome tab id of the connected Okta tab; required for all user/group API calls. */
  targetTabId?: number;
  /** Id of the currently detected group; highlights that group in the membership list. */
  currentGroupId?: string;
  /**
   * One-shot request to open a specific user: the tab fetches that user and their
   * memberships, then calls {@link UsersTabProps.onUserSelected} to clear the request.
   */
  selectedUserId?: string | null;
  /** Where inside that user to land, when the request named somewhere. */
  selectedUserDestination?: UserDestination;
  /** Invoked once {@link UsersTabProps.selectedUserId} has been consumed. */
  onUserSelected?: () => void;
  /** One-shot request to open an org-wide report: pushes its rung over the search. */
  report?: UsersReport | null;
  /** Invoked once {@link UsersTabProps.report} has been consumed. */
  onReportOpened?: () => void;
  /**
   * Whether this is the selected top-level tab. The tab stays mounted while hidden, so
   * live page-context re-detection is suspended while this is `false` and a resync is
   * deferred until the tab is shown again. Defaults to `true`.
   */
  isActive?: boolean;
  /**
   * The panel's one scroller, which this tab's body scrolls: the search rung's offset
   * is banked here before a report is pushed over it.
   */
  scrollRootRef?: RefObject<HTMLElement | null>;
}

/**
 * Renders the Users tab: user search/auto-load, the detailed profile card and its
 * collapsible sections, lifecycle actions, the Add-to-Group modal, the analysed
 * group-membership list, and the pushed user-comparison view.
 */
const UsersTab: React.FC<UsersTabProps> = ({
  targetTabId,
  currentGroupId,
  selectedUserId,
  selectedUserDestination,
  onUserSelected,
  report = null,
  onReportOpened,
  isActive = true,
  scrollRootRef,
}) => {
  const compareViewRef = useRef<HTMLDivElement>(null);
  const state = useUsersTabState({
    targetTabId,
    selectedUserId,
    selectedUserDestination,
    onUserSelected,
    isActive,
    compareViewRef,
  });
  const {
    selectedUser,
    memberships,
    isLoadingMemberships,
    lifecycle,
    addToGroup,
    nav,
    panes,
    qualification,
    isDetailOpen,
    isCompareOpen,
  } = state;

  // The strip's disclosure tier is a property of the strip you are looking at, not of
  // the user, so it collapses whenever the rung changes. Adjusted during render rather
  // than in an effect: React re-renders immediately without committing the open frame.
  const [manageOpen, setManageOpen] = useState(false);
  const [manageRung, setManageRung] = useState(isDetailOpen);
  if (manageRung !== isDetailOpen) {
    setManageRung(isDetailOpen);
    setManageOpen(false);
  }

  // The report rung: pushed by the search rung's strip verb, and by Home's request.
  const reportRung = useUsersReportRung({
    nav,
    request: report,
    onRequestOpened: onReportOpened,
    scrollRootRef,
    isActive,
  });
  const { openReport } = reportRung;
  const openSignInTrouble = useCallback(() => openReport('sign-in-trouble'), [openReport]);

  // The search rung's answer to the app-level refresh control: re-run the search in
  // the box. Only while a search is on screen; a detail rung reads its own panes.
  useRefreshSubject(
    nav.isRoot && state.searchQuery.trim().length > 0 ? 'the user search' : null,
    state.retrySearch,
    isActive,
  );
  useReloadAfterSignIn(state.searchFailure, state.retrySearch, isActive && nav.isRoot);

  return (
    <div className="tab-content active" style={{ fontFamily: 'var(--font-primary)', padding: 0 }}>
      {/* One header for the whole tab; its contents swap as views push/pop, so it
          names the user you have open rather than the section. */}
      <UserRungHeader
        nav={nav}
        isDetailOpen={isDetailOpen}
        isCompareOpen={isCompareOpen}
        selectedUser={selectedUser}
        membershipCount={memberships?.length}
        isLoadingMemberships={isLoadingMemberships}
        appCount={panes.appCount}
        isActive={isActive}
      />

      <div className="max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung)">
        {/* The result banner sits OUTSIDE the rung switch, above both regions: every
            outcome it reports is triggered from the detail rung, and the search region
            is `hidden` the whole time a user is open. It is also where the profile
            save's inline `Undo` lands — `AlertMessage`'s action slot is the sanctioned
            place for an inline verb. */}
        {state.resultMessage && (
          <AlertMessage
            message={state.resultMessage}
            onDismiss={state.dismissResultMessage}
            {...(state.resultAction ? { action: state.resultAction } : {})}
            className="animate-rise-in"
          />
        )}

        <UsersSearchRung onScreen={nav.isRoot} search={state} onOpenReport={openSignInTrouble} />

        {/* The report rung: a sibling of the search, mounted only while the report is
            in the stack, so what it read is kept only while its page is open. */}
        {reportRung.inStack && (
          <UsersReportRung
            targetTabId={targetTabId ?? null}
            oktaOrigin={state.oktaOrigin}
            onScreen={reportRung.onScreen === reportRung.inStack}
            viewRef={compareViewRef}
          />
        )}

        {/* The pushed area. The rungs inside are hidden, never unmounted, so the
            detail page's profile-card expansion and the comparison's loaded state both
            survive a push→pop round trip. Each `data-testid` is a scoping handle for
            the navigation tests: the hidden rungs still answer `getByRole` under jsdom,
            so a query has to say which rung it means. */}
        {selectedUser && (
          <>
            {/* The ref rides the rung that is actually on screen: `useViewStack`
                focuses the first focusable descendant of `viewRef`, so one container
                wrapping both rungs would send focus into the hidden one. */}
            <Rung
              ref={isDetailOpen ? compareViewRef : undefined}
              tabIndex={-1}
              data-testid="user-detail-view"
              hidden={!isDetailOpen}
              // Every page-level verb, tiered: the everyday ones in the strip's row,
              // the account-state ones behind its **More** disclosure.
              strip={
                <UserActionBar
                  user={selectedUser}
                  onCompare={state.openCompare}
                  onAddToGroup={addToGroup.openModal}
                  onCheckRule={qualification.openRulePicker}
                  onWhyNotMember={qualification.openGroupPicker}
                  isLoadingMemberships={state.isLoadingMemberships}
                  tierOpen={manageOpen}
                  onTierOpenChange={setManageOpen}
                  isLifecycleLoading={lifecycle.isLifecycleLoading}
                  pendingLifecycleAction={lifecycle.pendingLifecycleAction}
                  onRequestLifecycleAction={lifecycle.setPendingLifecycleAction}
                  onCancelLifecycleAction={() => lifecycle.setPendingLifecycleAction(null)}
                  onConfirmLifecycleAction={lifecycle.confirmLifecycleAction}
                  tempPassword={lifecycle.tempPassword}
                  onDismissTempPassword={lifecycle.clearTempPassword}
                />
              }
            >
              {/* A rung-level verb's answer sits at rung level, above the panes: a
                  group the user is not in does not belong inside the list of groups
                  they are in. */}
              {qualification.check.kind !== 'none' && (
                <UserQualificationSurface
                  check={qualification.check}
                  user={selectedUser}
                  memberships={memberships}
                  onClear={qualification.clear}
                />
              )}

              <UserDetailPanel
                user={selectedUser}
                targetTabId={targetTabId}
                oktaOrigin={state.oktaOrigin}
                pane={panes.pane}
                onPaneChange={panes.setPane}
                memberships={memberships}
                isLoadingMemberships={state.isLoadingMemberships}
                currentGroupId={currentGroupId}
                recentlyAddedGroupId={state.recentlyAddedGroupId}
                onProveMembershipSource={state.proveMembershipSource}
                onProveMembershipSources={state.proveMembershipSources}
                apps={panes.apps}
                isLoadingApps={panes.isLoadingApps}
                appsComplete={panes.appsComplete}
                appsByGroupId={panes.appsByGroupId}
                appCount={panes.appCount}
                attributes={panes.attributes}
                isLoadingProfile={panes.isLoadingProfile}
                profileConfig={panes.profileConfig}
                onProfileConfigChange={panes.updateProfileConfig}
                ruleReads={panes.ruleReads}
                profileEdit={state.profileEdit}
                isActive={isActive && isDetailOpen}
              />
            </Rung>

            {targetTabId != null && (
              <div
                ref={isCompareOpen ? compareViewRef : undefined}
                tabIndex={-1}
                data-testid="user-comparison-view"
                className={isCompareOpen ? 'space-y-(--sp-rung) focus:outline-none' : 'hidden'}
              >
                <UserComparisonPanel
                  oktaOrigin={state.oktaOrigin}
                  isActive={isCompareOpen}
                  searchEnabled={isCompareOpen && isActive}
                  contextUser={selectedUser}
                  contextGroups={memberships}
                  targetTabId={targetTabId}
                  onGroupsChanged={state.refreshSelectedUserMemberships}
                  onContextUserUpdated={state.applySelectedUserUpdate}
                  presetComparedUserId={state.comparePreset}
                />
              </div>
            )}
          </>
        )}
      </div>

      <RulePickerModal
        isOpen={qualification.rulePicker.isOpen}
        onClose={qualification.rulePicker.close}
        rules={qualification.rulePicker.rules}
        onPick={qualification.pickRule}
      />
      <GroupPickerModal
        picker={qualification.groupPicker}
        title="Check group"
        hint="Pick a group; every rule feeding it is assessed against this user."
      />

      {/* Add to Group Modal */}
      <AddToGroupModal
        isOpen={addToGroup.isOpen}
        userFirstName={selectedUser?.profile?.firstName}
        groupSearchQuery={addToGroup.groupSearchQuery}
        onGroupSearchQueryChange={addToGroup.setGroupSearchQuery}
        groupSearchResults={addToGroup.groupSearchResults}
        isSearchingGroups={addToGroup.isSearchingGroups}
        showGroupDropdown={addToGroup.showGroupDropdown}
        selectedGroup={addToGroup.selectedGroup}
        onSelectGroup={addToGroup.selectGroup}
        onClearSelectedGroup={addToGroup.clearSelectedGroup}
        isAddingToGroup={addToGroup.isAddingToGroup}
        onClose={addToGroup.closeModal}
        onConfirm={state.confirmAddToGroup}
      />
    </div>
  );
};

export default UsersTab;
