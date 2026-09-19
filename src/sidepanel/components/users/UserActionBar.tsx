/**
 * @module sidepanel/components/users/UserActionBar
 * @description The user-detail rung's action strip — which of a user's verbs are
 * one press away, and which are two.
 *
 * Every verb whose object is the whole user belongs on this strip. *Add group* and
 * *Compare* stay in the row: the worst either can do is add a membership you can
 * remove again. The account-state verbs ({@link UserLifecycleActions}) change who
 * a person is to the org with no symmetric undo, so they sit in the disclosure
 * tier, one press behind **More**. That asymmetry, not the number of buttons, is
 * why the strip has a second tier.
 *
 * `ActionBar` owns the tier itself — the **More** control, the region it opens and
 * that region's `aria-controls` target — so there is no disclosure button below.
 * The tier is `ActionBar`'s `expansion` slot, inside the strip, growing it
 * downward.
 *
 * *Add group* leads as `primary`; *Compare* overflows first. The label is *Add
 * group*, not "Add to Group": at the 360px floor both verbs plus **More** only
 * seat if the first is short, and the header already names the object.
 *
 * *Check rule* and *Check membership* are read-only checks over the user the
 * rung already holds — zero evaluation requests — so they sit in the row after
 * *Compare*, `flex`, and disable with it while memberships load. Each is offered
 * only when wired: *Check rule* needs the rule inventory, *Check membership*
 * needs a tab for the group search (ADR-0010).
 *
 * Not here: **Export**, because the Export tab has no user-scoped descriptor, and
 * **Clear sessions**, because `useUserLifecycleActions` implements
 * `suspend | unsuspend | resetPassword` and nothing else.
 */
import React from 'react';
import { ActionBar, type ActionDescriptor } from '../shared';
import UserLifecycleActions from './UserLifecycleActions';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import type { OktaUser } from '../../../shared/types';
import type { LifecycleAction, PasswordConfirmInput } from '../../hooks/useUserLifecycleActions';

/** Props for {@link UserActionBar}. */
export interface UserActionBarProps {
  /** The user every verb in the strip acts on. */
  user: OktaUser;
  /** Opens the comparison rung. */
  onCompare: () => void;
  /** Opens the Add-to-Group modal. */
  onAddToGroup: () => void;
  /** Opens the rule picker for a qualification check. Omitted until the rule inventory is available. */
  onCheckRule?: () => void;
  /** Opens the group picker for a "check membership" check. Omitted with no tab. */
  onWhyNotMember?: () => void;
  /**
   * True while the user's memberships are loading. Both row verbs need them, so
   * both disable.
   */
  isLoadingMemberships: boolean;
  /** Whether the disclosure tier is showing. Owned by the tab, so it collapses on a rung change. */
  tierOpen: boolean;
  /** Called with the tier's next open state when **More** is pressed. */
  onTierOpenChange: (open: boolean) => void;
  /** True while a confirmed lifecycle action is in flight. */
  isLifecycleLoading: boolean;
  /** The lifecycle action awaiting confirmation, or `null`. Drives the confirm modal. */
  pendingLifecycleAction: LifecycleAction | null;
  /** Arm the confirm modal for a lifecycle action. */
  onRequestLifecycleAction: (action: LifecycleAction) => void;
  /** Dismiss the lifecycle confirm modal without running the action. */
  onCancelLifecycleAction: () => void;
  /** Run the armed lifecycle action (the confirm button). */
  onConfirmLifecycleAction: (input?: PasswordConfirmInput) => void;
  /** The one-time password Okta generated, or null when there is none to read out. */
  tempPassword?: string | null;
  /** Drop the one-time password; called when its surface is dismissed. */
  onDismissTempPassword?: () => void;
  /**
   * Pin the strip below the header while the page scrolls under it. Defaults to
   * `true`; pass `false` in a story, where there is nothing to scroll.
   */
  sticky?: boolean;
}

/**
 * The user-detail rung's action strip: the everyday verbs in the row, the
 * account-state verbs behind **More**.
 */
const UserActionBar: React.FC<UserActionBarProps> = ({
  user,
  onCompare,
  onAddToGroup,
  onCheckRule,
  onWhyNotMember,
  isLoadingMemberships,
  tierOpen,
  onTierOpenChange,
  isLifecycleLoading,
  pendingLifecycleAction,
  onRequestLifecycleAction,
  onCancelLifecycleAction,
  onConfirmLifecycleAction,
  tempPassword = null,
  onDismissTempPassword,
  sticky = true,
}) => {
  // Declaration order is reading order and overflow order both: `primary` pins
  // `Add group` in the row, and `Compare` overflows first.
  const actions: ActionDescriptor[] = [
    {
      id: 'add-to-group',
      label: 'Add group',
      icon: 'plus',
      variant: 'primary',
      onClick: onAddToGroup,
      disabled: isLoadingMemberships,
    },
    {
      id: 'compare',
      label: 'Compare',
      icon: 'users',
      onClick: onCompare,
      disabled: isLoadingMemberships,
      title: 'Compare group & app access with another user',
    },
    ...(onCheckRule
      ? [
          {
            id: 'check-rule',
            label: 'Check rule',
            icon: 'search',
            priority: 'flex',
            onClick: onCheckRule,
            disabled: isLoadingMemberships,
            title: 'Pick a rule and see whether it qualifies this user. Nothing is fetched.',
          } satisfies ActionDescriptor,
        ]
      : []),
    ...(onWhyNotMember
      ? [
          {
            id: 'why-not-member',
            label: 'Check membership',
            icon: 'users',
            priority: 'flex',
            onClick: onWhyNotMember,
            disabled: isLoadingMemberships,
            title:
              'Pick a group and see which rules feed it and whether they qualify this user. Only the group search is fetched.',
          } satisfies ActionDescriptor,
        ]
      : []),
  ];

  return (
    <ActionBar
      ariaLabel={`Actions for ${userDisplayName(user)}`}
      sticky={sticky}
      actions={actions}
      tierOpen={tierOpen}
      onTierOpenChange={onTierOpenChange}
      expansion={
        /* The tier — mounted whether or not it is open, held out of the tab order
           and the accessible tree by `ActionBar`'s `inert` while closed. */
        <UserLifecycleActions
          user={user}
          isLifecycleLoading={isLifecycleLoading}
          pendingLifecycleAction={pendingLifecycleAction}
          onRequestAction={onRequestLifecycleAction}
          onCancel={onCancelLifecycleAction}
          onConfirm={onConfirmLifecycleAction}
          tempPassword={tempPassword}
          onDismissTempPassword={onDismissTempPassword}
        />
      }
    />
  );
};

export default UserActionBar;
