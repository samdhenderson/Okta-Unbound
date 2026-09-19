/**
 * @module sidepanel/components/rules/RuleUserCheckSection
 * @description The rule rung's answer to "does this user qualify?": a
 * `DetailSection` naming the subject, holding the load status or the
 * {@link RuleUserReport}, with its own Clear. Mounted only while a subject is
 * in scope, so the rung stays subjectless until asked.
 */
import React from 'react';
import { Button, DetailSection, type GroupNameResolver } from '../shared';
import QualificationSubjectStatus from '../qualification/QualificationSubjectStatus';
import RuleUserReport from '../qualification/RuleUserReport';
import type { QualificationSubjectState } from '../../hooks/useQualificationSubject';
import type { RuleUserVerdict } from '../../../shared/membership/qualificationTypes';
import { userDisplayName } from '../../../shared/utils/userDisplay';

/** Props for {@link RuleUserCheckSection}. */
export interface RuleUserCheckSectionProps {
  /** Never `idle` here — the caller mounts this only while a subject is in scope. */
  subject: QualificationSubjectState;
  /** Present exactly when `subject.status === 'loaded'`. */
  verdict: RuleUserVerdict | null;
  resolveGroupName?: GroupNameResolver;
  onClear: () => void;
}

/** The subject's name and login, or the id being read while nothing else is known yet. */
function describe(subject: QualificationSubjectState): string | undefined {
  if (subject.status === 'loaded') {
    return `${userDisplayName(subject.user)} · ${subject.user.profile.login}`;
  }
  if (subject.status === 'idle') return undefined;
  return `User ${subject.userId}`;
}

/** The rule rung's per-user section. */
const RuleUserCheckSection: React.FC<RuleUserCheckSectionProps> = ({
  subject,
  verdict,
  resolveGroupName,
  onClear,
}) => (
  <DetailSection
    title="For one user"
    description={describe(subject)}
    actions={
      <Button variant="ghost" size="sm" onClick={onClear}>
        Clear
      </Button>
    }
  >
    {subject.status === 'loaded' && verdict ? (
      <RuleUserReport
        verdict={verdict}
        user={subject.user}
        groupContext={subject.groupContext}
        resolveGroupName={resolveGroupName}
      />
    ) : (
      <QualificationSubjectStatus state={subject} />
    )}
  </DetailSection>
);

export default RuleUserCheckSection;
