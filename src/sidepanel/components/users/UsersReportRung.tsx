/**
 * @module sidepanel/components/users/UsersReportRung
 * @description The Users tab's report rung: the org-wide report of who was refused or locked
 * out today, as its own page on the Users view stack.
 *
 * @remarks
 * - A sibling of the search rung. The tab mounts it only while the report is in the view
 *   stack.
 * - What it reads is kept only while its page is open, as the report's own footnote says,
 *   so leaving the page drops it.
 * - A new tab or org starts the report over, because the report is keyed on both.
 * - It reads nothing until its own read button is pressed, so there is no fetch to gate on
 *   the tab being shown.
 * - The tab's `PageHeader` names the rung. This renders no heading of its own.
 */
import React from 'react';
import { useOktaApi } from '../../hooks/useOktaApi';
import SignInTroubleReport from '../entityActivity/trouble/SignInTroubleReport';

/** Props for {@link UsersReportRung}. */
export interface UsersReportRungProps {
  /** Chrome tab id of the connected Okta tab, or `null`; a new tab starts the report over. */
  targetTabId: number | null;
  /** The connected org; a new org starts the report over. */
  oktaOrigin: string | null;
  /** Whether this rung is the one on screen. */
  onScreen: boolean;
  /**
   * The view stack's focus target, attached only while this rung is on screen: the
   * stack moves focus into whichever rung carries it.
   */
  viewRef: React.RefObject<HTMLDivElement | null>;
}

/** The report of who was refused or locked out today, as a rung of the Users tab. */
const UsersReportRung: React.FC<UsersReportRungProps> = ({
  targetTabId,
  oktaOrigin,
  onScreen,
  viewRef,
}) => {
  const { readLogQueries } = useOktaApi({ targetTabId });
  return (
    <div
      ref={onScreen ? viewRef : undefined}
      tabIndex={-1}
      hidden={!onScreen}
      data-testid="users-report-view"
      className="animate-push-in focus:outline-none"
    >
      <SignInTroubleReport
        key={`${targetTabId ?? 'none'}|${oktaOrigin ?? 'none'}`}
        readLogQueries={targetTabId !== null ? readLogQueries : undefined}
      />
    </div>
  );
};

export default UsersReportRung;
