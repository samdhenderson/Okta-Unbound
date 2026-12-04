/**
 * @module sidepanel/hooks/useUsersReportRung
 * @description Opens the Users tab's org-wide report rung: from the search rung's strip,
 * and from Home's one-shot request.
 *
 * The report is a rung on the Users view stack (`{ kind: 'report' }`), pushed over the
 * search the way the Rules tab pushes its Duplicates rung: the search rung is hidden,
 * never unmounted, so the query and its results are there again on the way back. The
 * report itself is mounted only while it is in the stack (`inStack`): what it read is
 * kept only while its page is open, as its own footnote says. The
 * search rung scrolls the panel's one scroller rather than a box of its own, so its
 * offset is banked before the push — only while the search is the page on screen in
 * the tab on screen — and put back on the pop
 * ({@link sidepanel/hooks/useScrollPreservation.useScrollPreservation}).
 *
 * **Home's request lands on the rung, one level deep.** A cross-tab arrival pops
 * whatever rung is open first — Groups', Rules' and Users' own deep links do the same —
 * and pushes the report over the search on the next pass, so the stack's own push is
 * what moves focus into the rung: onto the report's read, never past it. The request
 * is fulfilled once and then cleared, so a repeat can fire again.
 */
import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import type { UsersReport } from '../contexts/NavigationContext';
import type { ViewStack } from './useViewStack';
import type { UsersViewEntry } from './useUsersTabState';
import { useScrollPreservation } from './useScrollPreservation';

/** Options for {@link useUsersReportRung}. */
export interface UseUsersReportRungOptions {
  /** The Users tab's view stack. */
  nav: ViewStack<UsersViewEntry>;
  /** A one-shot request to open a report (from Home), or `null`. */
  request: UsersReport | null;
  /** Called once {@link UseUsersReportRungOptions.request} has been fulfilled, to clear it. */
  onRequestOpened?: () => void;
  /** The panel's one scroller, which the search rung scrolls. */
  scrollRootRef?: React.RefObject<HTMLElement | null>;
  /** Whether the Users tab is the one on screen; the search rung's scroll is banked only then. */
  isActive: boolean;
}

/** What {@link useUsersReportRung} returns. */
export interface UseUsersReportRung {
  /** The report the rung on screen holds, or `null` when another rung is on screen. */
  onScreen: UsersReport | null;
  /**
   * The report a rung anywhere in the stack holds, or `null`. The rung is mounted only
   * while this is set, so a read is kept only while its page is open.
   */
  inStack: UsersReport | null;
  /** Push a report's rung over the search, banking the search's scroll. No-op if it is already on top. */
  openReport: (report: UsersReport) => void;
}

/**
 * Open the Users tab's report rung on request.
 *
 * @param options - See {@link UseUsersReportRungOptions}.
 */
export function useUsersReportRung({
  nav,
  request,
  onRequestOpened,
  scrollRootRef,
  isActive,
}: UseUsersReportRungOptions): UseUsersReportRung {
  const noScroller = useRef<HTMLElement | null>(null);
  const captureSearchScroll = useScrollPreservation(
    scrollRootRef ?? noScroller,
    isActive && nav.isRoot,
  );

  const current = nav.currentEntry;
  const onScreen = current?.kind === 'report' ? current.report : null;
  const inStack = nav.entries.find((entry) => entry.kind === 'report')?.report ?? null;
  const { push, reset, isRoot } = nav;

  // Bank the search's offset only while the search is what the scroller shows: a
  // hidden tab's scroller belongs to whichever tab is on screen.
  const searchShown = isActive && isRoot;
  const bankSearchScroll = useCallback(() => {
    if (searchShown) captureSearchScroll();
  }, [searchShown, captureSearchScroll]);

  const openReport = useCallback(
    (report: UsersReport) => {
      if (onScreen === report) return;
      bankSearchScroll();
      push({ kind: 'report', report });
    },
    [onScreen, bankSearchScroll, push],
  );

  // Fulfil a one-shot request exactly once, then clear it so a repeat can fire.
  const handled = useRef<UsersReport | null>(null);
  useEffect(() => {
    if (!request) {
      handled.current = null;
      return;
    }
    if (handled.current === request) return;
    if (onScreen !== request) {
      // Pop first; the push waits for the root, so the arrival is one level deep.
      if (!isRoot) {
        reset();
        return;
      }
      bankSearchScroll();
      push({ kind: 'report', report: request });
    }
    handled.current = request;
    onRequestOpened?.();
  }, [request, onScreen, isRoot, reset, push, bankSearchScroll, onRequestOpened]);

  return { onScreen, inStack, openReport };
}
