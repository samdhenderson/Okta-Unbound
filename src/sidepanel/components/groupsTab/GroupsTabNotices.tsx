/**
 * @module sidepanel/components/groupsTab/GroupsTabNotices
 * @description The Groups tab's one failure or error notice: a failed load, a failed search, or a plain error.
 * @see docs/ux-guidelines.md
 */
import React from 'react';
import AlertMessage from '../shared/AlertMessage';
import ReadFailureAlert from '../shared/ReadFailureAlert';
import type { ReadFailure } from '../../../shared/readFailure';

interface GroupsTabNoticesProps {
  loadFailure: ReadFailure | null;
  onRetryLoad: () => void;
  searchFailure: ReadFailure | null;
  onRetrySearch: () => void;
  onDismissSearchFailure: () => void;
  error: string | null;
  onDismissError: () => void;
}

const GroupsTabNotices: React.FC<GroupsTabNoticesProps> = ({
  loadFailure,
  onRetryLoad,
  searchFailure,
  onRetrySearch,
  onDismissSearchFailure,
  error,
  onDismissError,
}) =>
  loadFailure ? (
    <ReadFailureAlert
      subject="The groups did not load."
      failure={loadFailure}
      onRetry={onRetryLoad}
    />
  ) : searchFailure && searchFailure.code !== 'no-tab' ? (
    <ReadFailureAlert
      subject="The group search did not finish."
      failure={searchFailure}
      onRetry={onRetrySearch}
      onDismiss={onDismissSearchFailure}
    />
  ) : (
    // A failed load or search renders above from its reason code; the
    // message that came with it can be Okta's own text, so it stays unshown.
    error && <AlertMessage message={{ text: error, type: 'danger' }} onDismiss={onDismissError} />
  );

export default GroupsTabNotices;
