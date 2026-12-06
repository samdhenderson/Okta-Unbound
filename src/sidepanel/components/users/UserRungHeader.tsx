/**
 * @module sidepanel/components/users/UserRungHeader
 * @description What the Users tab's one `PageHeader` says on each rung of its view stack.
 *
 * @remarks
 * - The tab keeps one `PageHeader` mounted and swaps its contents as views are pushed and popped;
 *   this is that swap. The four rungs are tabulated on {@link UserRungHeader}.
 * - The header describes a user only on the detail rung, and only once the loaded user is the one
 *   that rung is for. Otherwise the stack's push-time snapshot name still stands and the status
 *   fact would belong to somebody else.
 * - The name is re-resolved against the live selection rather than read from the snapshot,
 *   because a lifecycle action patches the selected user in place.
 * - It never falls back to the entity detected on the live Okta tab. That is the mark's and the
 *   handoff offer's subject, and the two must not converge.
 */
import React from 'react';
import { PageHeader } from '../shared';
import { userIdentity } from './userIdentity';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import type { OktaUser } from '../../../shared/types';
import type { ViewStack } from '../../hooks/useViewStack';
import { rungUserId, USERS_REPORTS, type UsersViewEntry } from '../../hooks/useUsersTabState';

/** Props for {@link UserRungHeader}. */
export interface UserRungHeaderProps {
  /**
   * The tab's sub-navigation stack: search → a user's detail → their comparison, or
   * search → an org-wide report. A report rung is read off the stack's top entry.
   */
  nav: ViewStack<UsersViewEntry>;
  /** Whether a user's detail page is the view on screen. */
  isDetailOpen: boolean;
  /** Whether a comparison is the view on screen. */
  isCompareOpen: boolean;
  /** The user the tab has loaded, or `null`. */
  selectedUser: OktaUser | null;
  /**
   * How many groups the user is in, or `undefined` when nobody has read them.
   * Absent is not zero: an unread list states no count at all rather than
   * *0 groups*.
   */
  membershipCount?: number;
  /** True while the memberships are loading, so the group count is then omitted. */
  isLoadingMemberships: boolean;
  /**
   * How many apps the user has, once the Apps pane has resolved them.
   * `undefined` omits the fact rather than rendering a zero.
   */
  appCount?: number;
  /**
   * Whether the Users tab is the visible one. Passed through to `sticky`: a hidden
   * panel is `display: none`, so its sentinel never intersects and it would
   * otherwise publish a stale `--header-h`. Also passed as `isActive`, so only the
   * visible tab publishes the panel address.
   */
  isActive: boolean;
}

/**
 * The Users tab's single page header, filled in for whichever rung is on screen.
 *
 * | Rung    | Title (hidden `<h1>`)                      | Facts                               |
 * | ------- | ------------------------------------------ | ----------------------------------- |
 * | search  | `User Search`, the stack's own `rootLabel` | the blurb                           |
 * | detail  | the user's display name                    | `userIdentity(user)`                |
 * | compare | `Compare users`                            | the blurb; the subject is two users |
 * | report  | the report's title (`USERS_REPORTS`)       | its blurb; the subject is the org   |
 */
const UserRungHeader: React.FC<UserRungHeaderProps> = ({
  nav,
  isDetailOpen,
  isCompareOpen,
  selectedUser,
  membershipCount,
  isLoadingMemberships,
  appCount,
  isActive,
}) => {
  // Re-resolve the pushed entry against the live selection: the entry is a push-time
  // snapshot, while `selectedUser` is patched in place by lifecycle actions.
  const currentEntry = nav.currentEntry;
  const report = currentEntry?.kind === 'report' ? currentEntry.report : null;
  const entryUserId = rungUserId(currentEntry);
  const isLoadedUserThisRung = entryUserId !== null && selectedUser?.id === entryUserId;
  const currentName =
    isLoadedUserThisRung && selectedUser
      ? userDisplayName(selectedUser)
      : currentEntry && currentEntry.kind !== 'report'
        ? currentEntry.userName
        : undefined;

  const detailUser =
    isDetailOpen && !isCompareOpen && isLoadedUserThisRung
      ? (selectedUser ?? undefined)
      : undefined;

  const identity = detailUser
    ? userIdentity(detailUser, {
        // Omitted until the payload lands, so the region shows no count rather
        // than a "0" the panel never asked for.
        groupCount: isLoadingMemberships ? undefined : membershipCount,
        // From the full assignment list `useUserApps` walks: a first-page count
        // would undercount any user with more than one page of apps.
        appCount,
      })
    : undefined;

  return (
    <PageHeader
      // Root title matches the stack's `rootLabel`, so the header and the
      // breadcrumb trail never disagree about what the root is called.
      title={
        report
          ? USERS_REPORTS[report].title
          : isCompareOpen
            ? 'Compare users'
            : isDetailOpen
              ? (currentName ?? 'User')
              : 'User Search'
      }
      subtitle={
        report
          ? USERS_REPORTS[report].blurb
          : isCompareOpen
            ? `${currentName} vs. another user`
            : isDetailOpen
              ? undefined
              : 'Search users and analyze their group memberships'
      }
      onBack={nav.isRoot ? undefined : nav.pop}
      sticky={isActive}
      tabId="users"
      isActive={isActive}
      descriptor={identity}
      trail={nav.trail}
    />
  );
};

export default UserRungHeader;
