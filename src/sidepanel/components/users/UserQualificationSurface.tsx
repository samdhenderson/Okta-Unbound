/**
 * @module sidepanel/components/users/UserQualificationSurface
 * @description The user rung's answer to *Check rule* and *Check group*: a `DetailSection`
 * between the strip and the panes. It holds a `RuleUserReport` or `GroupUserReport` over the
 * rung's own user, with its own Clear.
 *
 * @remarks
 * - A rung-level verb's answer sits at rung level. A group the user is *not* in does not
 *   belong inside the list of groups they are in.
 * - The section is present only while a check is in scope. `pending` states that the input
 *   is still loading, never a verdict. `unavailable` states why a forwarded group could not
 *   be assessed.
 *
 * @see docs/claims.md
 */
import React from 'react';
import { Button, DetailSection, LoadingSpinner, type GroupNameResolver } from '../shared';
import GroupUserReport from '../qualification/GroupUserReport';
import RuleUserReport from '../qualification/RuleUserReport';
import { groupContextOf } from '../../../shared/membership/groupContext';
import type { GroupMembership, OktaUser } from '../../../shared/types';
import type { UserQualificationCheck } from '../../hooks/useUserQualification';

/** Props for {@link UserQualificationSurface}. */
export interface UserQualificationSurfaceProps {
  /** Never `none` here. The caller mounts this only while a check is in scope. */
  check: UserQualificationCheck;
  user: OktaUser;
  /** The complete membership list the verdict was computed over. */
  memberships: GroupMembership[] | undefined;
  resolveGroupName?: GroupNameResolver;
  onClear: () => void;
}

const PENDING_TEXT = {
  memberships: "Waiting for the user's memberships to load.",
  inventory: 'Waiting for the rule inventory to load.',
  group: 'Reading the group from Okta for its type.',
} as const;

const UNAVAILABLE_TEXT = {
  'group-missing': 'Okta has no group with this id in this org, so there is nothing to check.',
  'group-unread': 'The group could not be read from Okta, so the check did not run.',
  'group-type-unreported':
    'Okta did not report the group’s type, which decides how membership can arise, so the check did not run.',
} as const;

function titleOf(check: UserQualificationCheck): string {
  // The section is titled with the verb that opened it (`docs/claims.md`).
  if (check.kind === 'rule') return `Check rule: ${check.rule.name}`;
  if (check.kind === 'group') return `Check group: ${check.group.name}`;
  if ('groupName' in check) return `Check group: ${check.groupName}`;
  return 'Checking';
}

/** The user rung's qualification section. */
const UserQualificationSurface: React.FC<UserQualificationSurfaceProps> = ({
  check,
  user,
  memberships,
  resolveGroupName,
  onClear,
}) => {
  const groupContext = memberships ? groupContextOf(memberships) : undefined;
  return (
    <DetailSection
      title={titleOf(check)}
      actions={
        <Button variant="ghost" size="sm" onClick={onClear}>
          Clear
        </Button>
      }
    >
      {check.kind === 'pending' && (
        <LoadingSpinner size="sm" centered message={PENDING_TEXT[check.reason]} />
      )}
      {check.kind === 'unavailable' && (
        <p className="text-sm text-neutral-700">{UNAVAILABLE_TEXT[check.reason]}</p>
      )}
      {check.kind === 'rule' && groupContext && (
        <RuleUserReport
          verdict={check.verdict}
          user={user}
          groupContext={groupContext}
          resolveGroupName={resolveGroupName}
        />
      )}
      {check.kind === 'group' && groupContext && (
        <GroupUserReport
          verdict={check.verdict}
          groupName={check.group.name}
          user={user}
          groupContext={groupContext}
          resolveGroupName={resolveGroupName}
        />
      )}
    </DetailSection>
  );
};

export default UserQualificationSurface;
