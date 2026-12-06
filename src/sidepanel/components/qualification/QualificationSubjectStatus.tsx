/**
 * @module sidepanel/components/qualification/QualificationSubjectStatus
 * @description The non-verdict states of a subject load: a spinner while the two requests
 * run, and a failed-read alert naming the leg that failed, why, and a Retry when retrying
 * can change the answer.
 *
 * @remarks
 * - Never a verdict. Absent is not zero, and a subject that has not loaded has no answer
 *   to show.
 */
import React from 'react';
import { LoadingSpinner, ReadFailureAlert } from '../shared';
import type { QualificationSubjectState } from '../../hooks/useQualificationSubject';

/** Props for {@link QualificationSubjectStatus}. */
export interface QualificationSubjectStatusProps {
  /** A `loading` or `failed` state; the other states render nothing here. */
  state: QualificationSubjectState;
  /** Loads the same user again; offered as Retry when the failure is retryable. */
  onRetry?: () => void;
}

/** Which leg failed, as the alert's first line. A missing tab renders nothing here. */
const FAILED_SUBJECT = {
  'user-not-found': 'The user did not load.',
  'groups-failed': 'The user’s groups did not load, so no verdict can be stated.',
  'no-tab': 'The user did not load.',
} as const;

/** Loading or failed, stated; nothing otherwise. */
const QualificationSubjectStatus: React.FC<QualificationSubjectStatusProps> = ({
  state,
  onRetry,
}) => {
  if (state.status === 'loading') {
    return <LoadingSpinner size="sm" centered message="Reading the user and their groups…" />;
  }
  if (state.status === 'failed') {
    return (
      <ReadFailureAlert
        subject={FAILED_SUBJECT[state.reason]}
        failure={state.failure}
        onRetry={onRetry}
      />
    );
  }
  return null;
};

export default QualificationSubjectStatus;
