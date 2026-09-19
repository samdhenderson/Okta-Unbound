/**
 * @module sidepanel/components/qualification/QualificationSubjectStatus
 * @description The non-verdict states of a subject load: a spinner while the
 * two requests run, a `danger` alert naming the leg that failed. Never a
 * verdict — absent is not zero, and a subject that has not loaded has no
 * answer to show.
 */
import React from 'react';
import { AlertMessage, LoadingSpinner } from '../shared';
import type { QualificationSubjectState } from '../../hooks/useQualificationSubject';

/** Props for {@link QualificationSubjectStatus}. */
export interface QualificationSubjectStatusProps {
  /** A `loading` or `failed` state; the other states render nothing here. */
  state: QualificationSubjectState;
}

const FAILURE_TEXT = {
  'user-not-found':
    'The user could not be loaded. They may have been deleted, or the response did not validate.',
  'groups-failed': "The user's group list could not be loaded, so no verdict can be stated.",
  'no-tab': 'No Okta tab is available to read the user from.',
} as const;

/** Loading or failed, stated; nothing otherwise. */
const QualificationSubjectStatus: React.FC<QualificationSubjectStatusProps> = ({ state }) => {
  if (state.status === 'loading') {
    return <LoadingSpinner size="sm" centered message="Reading the user and their groups…" />;
  }
  if (state.status === 'failed') {
    return <AlertMessage message={{ text: FAILURE_TEXT[state.reason], type: 'danger' }} />;
  }
  return null;
};

export default QualificationSubjectStatus;
