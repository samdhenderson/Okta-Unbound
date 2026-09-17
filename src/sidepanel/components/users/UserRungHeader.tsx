/**
 * @module sidepanel/components/users/UserRungHeader
 * @description What the Users tab's one `PageHeader` says on each rung of its view stack.
 *
 * The tab keeps **one** `PageHeader` mounted and swaps its contents as views are
 * pushed and popped; this is that swap. Three rungs, three subjects:
 *
 * | Rung | Title | Identity region |
 * | --- | --- | --- |
 * | search | `User Search` — the stack's own `rootLabel` | none |
 * | detail | the user's display name | `userIdentity(user)` |
 * | compare | `Compare users` | none — the subject is *two* users |
 *
 * The header describes a user **only** on the detail rung, and only once the
 * loaded user is the one that rung is for; otherwise the stack's push-time
 * snapshot name still stands and the status badge would belong to somebody else.
 * The name is re-resolved against the live selection rather than read from the
 * snapshot, because a lifecycle action patches the selected user in place.
 *
 * It never falls back to the entity detected on the live Okta tab: that is
 * `ContextBar`'s subject, and the two must not converge.
 */
import React from 'react';
import Breadcrumbs from '../shared/Breadcrumbs';
import PageHeader from '../shared/PageHeader';
import { EntityIdentity, OpenInOktaLink, WorkingSetPinButton } from '../shared';
import { userIdentity } from './userIdentity';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import type { OktaUser } from '../../../shared/types';
import { useWorkingSet } from '../../hooks/useWorkingSet';
import type { ViewStack } from '../../hooks/useViewStack';
import type { UsersViewEntry } from '../../hooks/useUsersTabState';

/** Props for {@link UserRungHeader}. */
export interface UserRungHeaderProps {
  /** The tab's sub-navigation stack: search → a user's detail → their comparison. */
  nav: ViewStack<UsersViewEntry>;
  /** Whether a user's detail page is the view on screen. */
  isDetailOpen: boolean;
  /** Whether a comparison is the view on screen. */
  isCompareOpen: boolean;
  /** The user the tab has loaded, or `null`. */
  selectedUser: OktaUser | null;
  /** How many groups that user is in. */
  /**
   * How many groups the user is in, or `undefined` when nobody has read them.
   * Absent is not zero: an unread list renders no badge at all rather than
   * *0 Groups*.
   */
  membershipCount?: number;
  /** True while the memberships are loading — the group count is then omitted. */
  isLoadingMemberships: boolean;
  /**
   * How many apps the user has, once the Apps pane has resolved them.
   * `undefined` omits the fact rather than rendering a zero.
   */
  appCount?: number;
  /** Okta org origin for the header's "Open in Okta" link; the link hides without one. */
  oktaOrigin: string | null;
  /**
   * Whether the Users tab is the visible one. Passed through to `sticky`: a hidden
   * panel is `display: none`, so its sentinel never intersects and it would
   * otherwise publish a stale `--header-h`.
   */
  isActive: boolean;
}

/**
 * The Users tab's single page header, filled in for whichever rung is on screen.
 *
 * @param props - See {@link UserRungHeaderProps}.
 */
const UserRungHeader: React.FC<UserRungHeaderProps> = ({
  nav,
  isDetailOpen,
  isCompareOpen,
  selectedUser,
  membershipCount,
  isLoadingMemberships,
  appCount,
  oktaOrigin,
  isActive,
}) => {
  // Re-resolve the pushed entry against the live selection: the entry is a push-time
  // snapshot, while `selectedUser` is patched in place by lifecycle actions.
  const currentEntry = nav.currentEntry;
  const isLoadedUserThisRung = Boolean(currentEntry && selectedUser?.id === currentEntry.userId);
  const currentName =
    isLoadedUserThisRung && selectedUser ? userDisplayName(selectedUser) : currentEntry?.userName;

  const detailUser =
    isDetailOpen && !isCompareOpen && isLoadedUserThisRung
      ? (selectedUser ?? undefined)
      : undefined;
  // Read only for the pin's own state; the list of pinned entities is Home's.
  const workingSet = useWorkingSet(oktaOrigin);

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
        isCompareOpen ? 'Compare users' : isDetailOpen ? (currentName ?? 'User') : 'User Search'
      }
      subtitle={
        isCompareOpen
          ? `${currentName} vs. another user`
          : isDetailOpen
            ? undefined
            : 'Search users and analyze their group memberships'
      }
      onBack={nav.isRoot ? undefined : nav.pop}
      backLabel={isCompareOpen ? 'Back to user' : 'Back to search'}
      breadcrumbs={nav.isRoot ? undefined : <Breadcrumbs items={nav.trail} />}
      sticky={isActive}
      identityKey={identity?.key}
      identity={identity ? <EntityIdentity rows={identity.rows} /> : undefined}
      badge={
        // On the detail rung `userIdentity` reserves the badge for the alarming
        // statuses (`LOCKED_OUT`, `DEPROVISIONED`) and states calmer ones as an
        // identity row. Elsewhere the group count stays the badge.
        identity
          ? identity.badge
          : selectedUser && membershipCount !== undefined
            ? { text: `${membershipCount} Groups`, variant: 'primary' }
            : undefined
      }
      actions={identity?.link && <OpenInOktaLink oktaOrigin={oktaOrigin} target={identity.link} />}
      cornerAction={
        detailUser && (
          <WorkingSetPinButton
            pinned={workingSet.isPinned('user', detailUser.id)}
            onToggle={() =>
              workingSet.togglePin({
                kind: 'user',
                id: detailUser.id,
                name: userDisplayName(detailUser),
              })
            }
          />
        )
      }
    />
  );
};

export default UserRungHeader;
