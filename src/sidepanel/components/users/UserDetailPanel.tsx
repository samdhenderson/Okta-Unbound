/**
 * @module sidepanel/components/users/UserDetailPanel
 * @description The Users tab's selected-user surface: four tabbed panes (Groups, Apps, Profile,
 * Activity) under one strip.
 *
 * @remarks
 * - The panes are one card, under a tab strip that sits above the card, the same chrome
 *   `GroupDetailView` uses.
 * - Panes are hidden, not unmounted, and the inactive ones carry the `hidden` attribute as well as
 *   the class. Each pane owns its filter text, source pills and open disclosures as local state,
 *   which unmounting would reset. jsdom loads no stylesheet, so a class-only hide would leave all
 *   four answering `getByRole`.
 * - It composes and does not fetch. The user, memberships, apps, schema and display configuration
 *   live in {@link sidepanel/hooks/useUsersTabState.useUsersTabState}. Reporting pane changes back
 *   is what lets the apps load be deferred until the Apps pane is first asked for.
 * - `ProfileSaveModal` is mounted at this level, since a pane owns no dialog. The display editor
 *   is not a dialog: the gear switches the Profile pane into customize mode and this rung keeps
 *   only the mode flag.
 * - Page-level verbs (Compare, Add-to-Group, account state) live in {@link UserActionBar} above
 *   this panel, and the comparison is the next rung of the tab's view stack rather than a child
 *   here.
 */
import React, { useMemo, useState } from 'react';
import type { AccessNow } from '../../activity/digest/rewind';
import { Tabs, type TabItem } from '../shared';
import GroupMembershipsList from './GroupMembershipsList';
import UserAppsList from './UserAppsList';
import UserProfilePane from './UserProfilePane';
import UserActivityPane from './UserActivityPane';
import ProfileSaveModal from './ProfileSaveModal';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import type { AttributeDescriptor } from './profileAttributes';
import type { ProfileRuleReads } from './profileRuleReads';
import type { GroupMembership, OktaUser } from '../../../shared/types';
import type { MemberRuleAttribution } from '../../../shared/membership/memberRuleAttribution';
import type { ProfileDisplayConfig } from '../../../shared/storage/profileDisplayStore';
import type { UserAppAssignment } from '../../hooks/useOktaApi/userOperations';
import type { AppsByGroupId } from '../../hooks/useUserApps';
import type { UserDetailPane } from './userDetailPane';
import type { UserProfileEditing } from '../../hooks/useUsersTabProfileEdit';

/** Props for {@link UserDetailPanel}. */
export interface UserDetailPanelProps {
  /** The selected user to render. */
  user: OktaUser;
  /**
   * The tab whose content script serves the Groups pane's group-name fallback.
   * Absent, that pane still names every group the org snapshot holds.
   */
  targetTabId?: number | null;
  /** Okta origin used to build admin-console deep links; links are hidden when absent. */
  oktaOrigin?: string | null;

  /** Which pane is on screen. Lifted, because the header and the action strip read it too. */
  pane: UserDetailPane;
  /** Selects a pane. The rung's apps / schema loads are gated on this. */
  onPaneChange: (pane: UserDetailPane) => void;

  /**
   * The user's memberships, each already classified as direct or rule-based, or
   * `undefined` when nobody has read them, before the first load or after one
   * that failed.
   */
  memberships: GroupMembership[] | undefined;
  /** True while the memberships are being loaded/analysed (row skeletons). */
  isLoadingMemberships: boolean;
  /** Id of the currently detected group; highlights that group in the membership list. */
  currentGroupId?: string;
  /**
   * Id of the group just added via the Add-to-Group flow, so that row plays its
   * one-shot success flash.
   */
  recentlyAddedGroupId?: string | null;
  /**
   * Asks Okta which rules manage one membership, replacing that row's deduction
   * with Okta's own answer. Omitted, no row offers the action.
   */
  onProveMembershipSource?: (groupId: string) => Promise<MemberRuleAttribution>;
  /**
   * Asks Okta about several memberships as one tracked operation. Omitted, the
   * Groups pane asks about nothing on its own.
   */
  onProveMembershipSources?: (
    groupIds: string[],
  ) => Promise<ReadonlyMap<string, MemberRuleAttribution>>;

  /** The user's app assignments, granting group filled in wherever it is known. */
  apps: UserAppAssignment[];
  /** True while the apps list is loading with nothing cached to show. */
  isLoadingApps: boolean;
  /** False when the app pagination walk did not finish; the Apps pane says so. */
  appsComplete: boolean;
  /**
   * Applications each group grants, keyed by group id, the Groups pane's
   * `Also grants:` line. **Absent is not empty**: a group with no entry renders
   * no line rather than claiming it grants nothing.
   */
  appsByGroupId: AppsByGroupId;
  /**
   * How many apps this user has, or `undefined` while no walk has returned. Passed
   * in rather than derived from `apps.length`, since an empty array means either
   * "not loaded" or "loaded, and there are none".
   */
  appCount?: number;

  /** Every attribute of this user's profile, empty ones included. */
  attributes: AttributeDescriptor[];
  /** True while the org's profile schema is loading with nothing cached. */
  isLoadingProfile: boolean;
  /** The admin's reconciled profile-display configuration for this org. */
  profileConfig: ProfileDisplayConfig;
  /**
   * Applies one configuration change. Record fields (`assign`, `hidden`) arrive as
   * whole maps by design. Pass them straight to the store's `update`.
   */
  onProfileConfigChange: (patch: Partial<ProfileDisplayConfig>) => void;
  /**
   * Attribute Okta name → the names of the rules that read it *and* currently
   * grant this user access. Absent attributes carry no mark, and `undefined` (no
   * rule was consulted) carries no mark anywhere; the Profile pane withholds its
   * rule-read count and filter with it.
   */
  ruleReads: ProfileRuleReads | undefined;
  /** Makes the Profile pane editable. Absent renders it read-only. */
  profileEdit?: UserProfileEditing;
  /** The Users tab is visible; gates the Groups and Activity panes' reads. */
  isActive?: boolean;
}

/**
 * The Users tab's selected-user detail: one card, four panes. The groups the user is
 * in, the apps they can reach, the profile attributes the rules read, and their
 * System Log activity.
 */
const UserDetailPanel: React.FC<UserDetailPanelProps> = ({
  user,
  targetTabId,
  oktaOrigin,
  pane,
  onPaneChange,
  memberships,
  isLoadingMemberships,
  currentGroupId,
  recentlyAddedGroupId,
  onProveMembershipSource,
  onProveMembershipSources,
  apps,
  isLoadingApps,
  appsComplete,
  appsByGroupId,
  appCount,
  attributes,
  isLoadingProfile,
  profileConfig,
  onProfileConfigChange,
  ruleReads,
  profileEdit,
  isActive = true,
}) => {
  // Today's groups and apps, for the Activity pane's access rewind. A list
  // still loading, or an Apps walk that did not finish, is not loaded.
  const access = useMemo<AccessNow>(
    () => ({
      groups:
        isLoadingMemberships || !memberships
          ? null
          : memberships.map(({ group }) => ({ id: group.id, name: group.profile.name })),
      apps:
        isLoadingApps || !appsComplete || appCount === undefined
          ? null
          : apps.map((app) => ({ id: app.id, name: app.label })),
      grantsByGroup: appsByGroupId,
    }),
    [memberships, isLoadingMemberships, apps, isLoadingApps, appsComplete, appCount, appsByGroupId],
  );

  // The gear belongs to the Profile pane, so the mode it switches on does too —
  // nothing outside this card reads it.
  const [isCustomizingDisplay, setIsCustomizingDisplay] = useState(false);

  const tabs: TabItem[] = [
    // Every count is omitted rather than zeroed while its payload is
    // outstanding. Apps reads `appCount`, not `apps.length`, so a real zero shows.
    {
      key: 'groups',
      label: 'Groups',
      count: isLoadingMemberships ? undefined : memberships?.length,
    },
    { key: 'apps', label: 'Apps', count: appCount },
    { key: 'profile', label: 'Profile', count: attributes.length || undefined },
    // No count: the System Log has no total until a window is read to its end.
    { key: 'activity', label: 'Activity' },
  ];

  return (
    <div className="animate-rise-in">
      <Tabs
        tabs={tabs}
        activeKey={pane}
        onChange={(key) => onPaneChange(key as UserDetailPane)}
        ariaLabel="User detail sections"
      />

      <div className="mt-(--sp-rung) overflow-hidden rounded-md border border-neutral-200 bg-white">
        <div
          role="tabpanel"
          aria-label="Groups"
          hidden={pane !== 'groups'}
          className={pane === 'groups' ? '' : 'hidden'}
        >
          <GroupMembershipsList
            // Proofs are held per group id, so they must not outlive the user.
            key={user.id}
            memberships={memberships}
            user={user}
            targetTabId={targetTabId}
            isActive={isActive && pane === 'groups'}
            isLoading={isLoadingMemberships}
            currentGroupId={currentGroupId}
            oktaOrigin={oktaOrigin}
            recentlyAddedGroupId={recentlyAddedGroupId}
            appsByGroupId={appsByGroupId}
            onProveMembershipSource={onProveMembershipSource}
            onProveMembershipSources={onProveMembershipSources}
          />
        </div>

        <div
          role="tabpanel"
          aria-label="Apps"
          hidden={pane !== 'apps'}
          className={pane === 'apps' ? 'p-(--sp-card)' : 'hidden'}
        >
          <UserAppsList
            apps={apps}
            memberships={memberships}
            isLoading={isLoadingApps}
            complete={appsComplete}
            oktaOrigin={oktaOrigin}
          />
        </div>

        <div
          role="tabpanel"
          aria-label="Profile"
          hidden={pane !== 'profile'}
          className={pane === 'profile' ? undefined : 'hidden'}
        >
          <UserProfilePane
            attributes={attributes}
            config={profileConfig}
            ruleReads={ruleReads}
            isLoading={isLoadingProfile}
            customize={{
              isCustomizing: isCustomizingDisplay,
              onBegin: () => setIsCustomizingDisplay(true),
              // Done: one whole-config write, then out of the mode.
              onCommit: (next) => {
                onProfileConfigChange(next);
                setIsCustomizingDisplay(false);
              },
              // The draft never left the editor, so there is nothing to undo.
              onCancel: () => setIsCustomizingDisplay(false),
            }}
            edit={profileEdit?.controls}
            cells={profileEdit?.cells}
          />
        </div>

        <div
          role="tabpanel"
          aria-label="Activity"
          hidden={pane !== 'activity'}
          className={pane === 'activity' ? 'p-(--sp-card)' : 'hidden'}
        >
          <UserActivityPane
            key={user.id}
            user={user}
            targetTabId={targetTabId}
            oktaOrigin={oktaOrigin}
            isActive={isActive && pane === 'activity'}
            access={access}
          />
        </div>
      </div>

      {/* `changes` is the nullable discriminant that opens it, so it mounts
          unconditionally whenever the rung offers editing. */}
      {profileEdit && <ProfileSaveModal {...profileEdit.save} userName={userDisplayName(user)} />}
    </div>
  );
};

export default UserDetailPanel;
