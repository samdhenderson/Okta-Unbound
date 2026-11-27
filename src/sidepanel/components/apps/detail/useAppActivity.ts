/**
 * @module sidepanel/components/apps/detail/useAppActivity
 * @description The Activity pane's reads: the app's System Log events, a page
 * of up to 1,000 at a time.
 *
 * The first page is read the first time the pane is open while the tab is
 * visible — one request — and each later page only when the reader asks. A
 * refusal is a standing fact about the admin role and is held as `forbidden`,
 * never as an error. Events stay in this hook's state for as long as the rung
 * is open; nothing is cached or stored.
 */
import { useCallback, useRef, useState } from 'react';
import { useOwedLoad } from '../../../hooks/useOwedLoad';
import type {
  AppActivityPage,
  AppReadOutcome,
} from '../../../hooks/useOktaApi/appDetailOperations';
import { toActivityItems, type ActivityItem } from './appActivity';

/** Where the Activity read stands. */
export type AppActivityState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | {
      kind: 'ready';
      items: ActivityItem[];
      /** The next page's URL; `null` once the 90-day window is exhausted. */
      next: string | null;
      /** The window's lower bound (ISO 8601). */
      since: string;
      /** A later page is being read. */
      loadingMore: boolean;
      /** The last later-page read failed; the events already read stay. */
      moreFailed: boolean;
    }
  | { kind: 'forbidden' }
  | { kind: 'failed' };

/** Options for {@link useAppActivity}. */
export interface UseAppActivityOptions {
  appId: string;
  /** The page read. */
  getAppActivityPage: (
    appId: string,
    cursor?: string | null,
  ) => Promise<AppReadOutcome<AppActivityPage>>;
  /** The tab is visible, the Activity pane is open, and a tab is connected. */
  ready: boolean;
}

/** What {@link useAppActivity} exposes. */
export interface UseAppActivityResult {
  state: AppActivityState;
  /** Read the next page; a no-op unless one exists and none is in flight. */
  loadMore: () => void;
  /** Read the first page again, dropping what was read. */
  reload: () => void;
}

/**
 * Hold one app's System Log activity.
 *
 * @param options - See {@link UseAppActivityOptions}.
 */
export function useAppActivity({
  appId,
  getAppActivityPage,
  ready,
}: UseAppActivityOptions): UseAppActivityResult {
  const [state, setState] = useState<AppActivityState>({ kind: 'idle' });
  // Bumped per first-page read, so a stale answer for a replaced read is dropped.
  const generation = useRef(0);

  const loadFirst = useCallback(() => {
    const id = ++generation.current;
    setState({ kind: 'loading' });
    void getAppActivityPage(appId).then((outcome) => {
      if (id !== generation.current) return;
      if (outcome.outcome !== 'read') {
        setState({ kind: outcome.outcome });
        return;
      }
      setState({
        kind: 'ready',
        items: toActivityItems(outcome.value.events),
        next: outcome.value.next,
        since: outcome.value.since,
        loadingMore: false,
        moreFailed: false,
      });
    });
  }, [appId, getAppActivityPage]);

  useOwedLoad(appId, ready, loadFirst);

  const loadMore = useCallback(() => {
    if (state.kind !== 'ready' || state.next === null || state.loadingMore) return;
    const id = generation.current;
    const cursor = state.next;
    setState({ ...state, loadingMore: true, moreFailed: false });
    void getAppActivityPage(appId, cursor).then((outcome) => {
      if (id !== generation.current) return;
      setState((prev) => {
        if (prev.kind !== 'ready') return prev;
        if (outcome.outcome !== 'read') return { ...prev, loadingMore: false, moreFailed: true };
        return {
          ...prev,
          items: [...prev.items, ...toActivityItems(outcome.value.events)],
          next: outcome.value.next,
          loadingMore: false,
        };
      });
    });
  }, [state, appId, getAppActivityPage]);

  return { state, loadMore, reload: loadFirst };
}
