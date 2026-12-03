/**
 * @module sidepanel/hooks/useHomeSearch
 * @description Home's jump bar while the panel can reach Okta, and nothing while
 * it cannot.
 *
 * The search is drawn while Home is live, and while the panel is still finding
 * its Okta tab (so the common open does not shift once the tab is found). With no
 * Okta tab, the session signed out or the tab not answering, it is not drawn:
 * every search it could run would fail, and the panel top already says why, once
 * ({@link module:sidepanel/components/panelTop/ConnectionBanner}).
 *
 * When it goes:
 * - the query goes with it, and any search still in flight is dropped, so a
 *   recovery never brings back answers from before the session ended;
 * - focus that was in it moves to Home's selected kind, rather than falling to
 *   the page.
 *
 * Focus on open: the search takes it when Home opens on screen with the search
 * drawn, and the selected kind takes it when Home opens with no search. Either
 * happens once, at mount. The search's later remount on recovery does not take
 * focus: the reader did not ask for it.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FocusEvent } from 'react';
import type { ConnectionStatus } from './useOktaTabContext';
import { useJumpResolver, type UseJumpResolverOptions } from './useJumpResolver';

/** Options for {@link useHomeSearch}. */
export interface UseHomeSearchOptions extends Omit<UseJumpResolverOptions, 'enabled'> {
  /** Whether Home is on screen. */
  isActive: boolean;
  /** Whether Home's rows can run: a tab, a live session, a tab that answers. */
  live: boolean;
  /** Whether a tab has been found. */
  connected: boolean;
  /** The probe's state; `connecting` until the first probe settles. */
  connection: ConnectionStatus;
  /** Moves focus to Home's selected kind. Stable: a new identity refocuses on open. */
  focusKind: () => void;
}

/** What {@link useHomeSearch} hands Home. */
export interface UseHomeSearchResult {
  /** The resolver behind the jump bar. */
  jump: ReturnType<typeof useJumpResolver>;
  /** Whether the jump bar is drawn. */
  shown: boolean;
  /** Whether the jump bar takes focus as it mounts. */
  autoFocus: boolean;
  /** Spread on the jump bar's wrapper, to know whether focus is inside it. */
  focusProps: {
    onFocus: () => void;
    onBlur: (event: FocusEvent) => void;
  };
}

/**
 * Wire Home's jump bar to Home's live state.
 *
 * @param options - See {@link UseHomeSearchOptions}.
 */
export function useHomeSearch({
  isActive,
  live,
  connected,
  connection,
  focusKind,
  ...resolver
}: UseHomeSearchOptions): UseHomeSearchResult {
  const shown = live || (!connected && connection === 'connecting');
  const jump = useJumpResolver({ ...resolver, enabled: isActive && live });

  // Captured once, at mount: Home takes focus when it opens on screen, and never on a
  // later return (the tab is never unmounted). Gated on visibility because an
  // open-but-hidden panel must not pull focus.
  const [opening] = useState(() =>
    isActive && document.visibilityState === 'visible' ? (shown ? 'search' : 'kinds') : null,
  );
  // The opening focus is spent once the search has gone: its remount must not take it.
  const [spent, setSpent] = useState(false);
  if (!shown && !spent) setSpent(true);

  // Whether focus is in the search. A blur with nowhere to go (the field being removed,
  // or a click on nothing) leaves it set, so focus the field held is not lost.
  const focused = useRef(false);
  const focusProps = {
    onFocus: () => {
      focused.current = true;
    },
    onBlur: (event: FocusEvent) => {
      if (event.relatedTarget !== null) focused.current = false;
    },
  };

  const clear = jump.clear;
  const refocus = useCallback(() => {
    if (!focused.current) return;
    focused.current = false;
    const active = document.activeElement;
    if (active === null || active === document.body) focusKind();
  }, [focusKind]);

  // The query goes with the search, and focus it held moves to the selected kind.
  useLayoutEffect(() => {
    if (shown) return;
    clear();
    refocus();
  }, [shown, clear, refocus]);

  useEffect(() => {
    if (opening === 'kinds') focusKind();
  }, [opening, focusKind]);

  return { jump, shown, autoFocus: opening === 'search' && !spent, focusProps };
}
