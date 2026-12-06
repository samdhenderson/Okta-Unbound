/**
 * @module sidepanel/components/groups/detail/GroupUserCheckSection
 * @description The group rung's answer to "why isn't X a member?": a `DetailSection` naming
 * the subject. It holds the load status, the wait for the feeding rules, or the
 * {@link GroupUserReport}, with its own Clear.
 *
 * @remarks
 * - Mounted between the strip and the tabs. The panes are conditionally rendered, so a
 *   pane-local mount would die on a tab switch.
 */
import React from 'react';
import { Button, DetailSection, LoadingSpinner, type GroupNameResolver } from '../../shared';
import GroupUserReport from '../../qualification/GroupUserReport';
import QualificationSubjectStatus from '../../qualification/QualificationSubjectStatus';
import type { GroupUserCheck } from '../../../hooks/useGroupUserCheck';
import type { QualificationSubjectState } from '../../../hooks/useQualificationSubject';
import { userDisplayName } from '../../../../shared/utils/userDisplay';

/** Props for {@link GroupUserCheckSection}. */
export interface GroupUserCheckSectionProps {
  /** Never `idle` here. The caller mounts this only while a subject is in scope. */
  subject: QualificationSubjectState;
  check: GroupUserCheck;
  /** The group's display name. Untrusted tenant text. */
  groupName: string;
  resolveGroupName?: GroupNameResolver;
  onClear: () => void;
  /** Loads the failed subject again; the status line offers it as Retry. */
  onRetry?: () => void;
}

/** The subject's name and login, or the id being read while nothing else is known yet. */
function describe(subject: QualificationSubjectState): string | undefined {
  if (subject.status === 'loaded') {
    return `${userDisplayName(subject.user)} · ${subject.user.profile.login}`;
  }
  if (subject.status === 'idle') return undefined;
  return `User ${subject.userId}`;
}

/** The group rung's per-user section. */
const GroupUserCheckSection: React.FC<GroupUserCheckSectionProps> = ({
  subject,
  check,
  groupName,
  resolveGroupName,
  onClear,
  onRetry,
}) => (
  <DetailSection
    title="Check user"
    description={describe(subject)}
    actions={
      <Button variant="ghost" size="sm" onClick={onClear}>
        Clear
      </Button>
    }
  >
    {subject.status !== 'loaded' ? (
      <QualificationSubjectStatus state={subject} onRetry={onRetry} />
    ) : check.kind === 'verdict' ? (
      <GroupUserReport
        verdict={check.verdict}
        groupName={groupName}
        user={subject.user}
        groupContext={subject.groupContext}
        resolveGroupName={resolveGroupName}
      />
    ) : (
      <LoadingSpinner size="sm" centered message="Waiting for the feeding rules to load." />
    )}
  </DetailSection>
);

export default GroupUserCheckSection;
