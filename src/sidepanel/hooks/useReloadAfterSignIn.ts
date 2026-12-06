/**
 * @module sidepanel/hooks/useReloadAfterSignIn
 * @description A read that failed because the Okta session ended reloads once, on
 * its own, when the session comes back.
 *
 * @remarks
 * - A 401 suspends the session in the scheduler, and every read queued behind it settles
 *   `session-expired`. Those panes show "Waits for sign-in." and no button, because the
 *   shell carries the sign-in.
 * - This hook makes that wait true. When the scheduler stops listing an expired tab, a
 *   pane whose failure is `session-expired` re-runs its own reload, **once per failure**,
 *   and only while the pane is on screen. A hidden tab owes the reload and pays it when
 *   shown.
 * - Reads only. A write is never re-sent from here: an interrupted run offers an explicit
 *   re-run of the requests it did not send, on its own surface.
 *
 * @see docs/scheduler.md
 */

import { useEffect, useRef } from 'react';
import { useSchedulerStateIfMounted } from '../contexts/SchedulerContext';
import type { ReadFailure } from '../../shared/readFailure';

/**
 * Reload a session-expired read once the session is answering again.
 *
 * @param failure - The pane's current failure, or `null`.
 * @param reload - The pane's own reload; the same function its Retry would call.
 * @param enabled - Whether the pane is on screen. While `false` the reload is owed,
 *   not dropped. Defaults to `true`.
 */
export function useReloadAfterSignIn(
  failure: ReadFailure | null,
  reload: () => void,
  enabled = true,
): void {
  const state = useSchedulerStateIfMounted();
  const anyExpired = (state?.expiredSessionTabIds ?? []).length > 0;

  // The failure this hook has seen the suspension for, and the one it has already
  // reloaded. Keyed on the failure object: a fresh failure re-arms, a repeat does not.
  const sawExpiredFor = useRef<ReadFailure | null>(null);
  const reloadedFor = useRef<ReadFailure | null>(null);
  const reloadRef = useRef(reload);
  useEffect(() => {
    reloadRef.current = reload;
  });

  useEffect(() => {
    if (failure?.code !== 'session-expired') return;
    // Evidence first: the scheduler must have published the suspension this
    // failure came from, so a state that has not caught up yet is not read as
    // "signed back in" and spent on a request that would 401 again.
    if (anyExpired) {
      sawExpiredFor.current = failure;
      return;
    }
    if (sawExpiredFor.current !== failure || reloadedFor.current === failure) return;
    if (!enabled) return;
    reloadedFor.current = failure;
    reloadRef.current();
  }, [failure, anyExpired, enabled]);
}
