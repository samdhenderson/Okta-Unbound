/**
 * @module sidepanel/components/apps/detail/useAppRung
 * @description The Apps tab's sub-navigation: one view stack whose pushed view
 * is an app's detail rung, the reads that rung and the tab's header share, and
 * the one-shot deep link that opens it — at a pane, when the link names one.
 *
 * Held by the tab rather than the rung because the header is the tab's: its
 * facts — the assignment counts, the certificate — come from
 * {@link module:sidepanel/components/apps/detail/useAppDetail}, so the reads live
 * where both the header and the rung can see them.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AppDestination } from '../../../contexts/NavigationContext';
import type { OktaAppListItem } from '../../../../shared/schemas/okta';
import { useViewStack, type ViewStack } from '../../../hooks/useViewStack';
import { useScrollPreservation } from '../../../hooks/useScrollPreservation';
import { appDisplayLabel } from '../appFilters';
import { useAppDetail, type AppDetailApi, type UseAppDetailResult } from './useAppDetail';
import type { AppArrival } from './useAppArrival';

/** Options for {@link useAppRung}. */
export interface UseAppRungOptions {
  /** The full app inventory — a deep link and a pushed app resolve against it. */
  apps: readonly OktaAppListItem[];
  oktaOrigin: string | null | undefined;
  targetTabId: number | null;
  /** Whether the Apps tab is the visible one. */
  isActive: boolean;
  /** The reads the rung issues. */
  api: AppDetailApi;
  /** The panel's one scroller, whose offset the list leaves behind on a push. */
  scrollRootRef?: React.RefObject<HTMLElement | null>;
  /** An app to arrive at, once; see `AppsTabProps.selectedAppId`. */
  selectedAppId?: string | null;
  /**
   * Where in {@link UseAppRungOptions.selectedAppId}'s rung to land. Read at the
   * moment the id is applied — {@link UseAppRungOptions.onAppSelected} clears it.
   */
  selectedAppDestination?: AppDestination | null;
  /** Invoked once {@link UseAppRungOptions.selectedAppId} has been applied. */
  onAppSelected?: () => void;
}

/** What {@link useAppRung} exposes. */
export interface UseAppRungResult {
  /** The tab's view stack; at the root, the list is on screen. */
  nav: ViewStack<OktaAppListItem>;
  /** The pushed rung's container — focus moves here on a push. */
  detailViewRef: React.RefObject<HTMLDivElement | null>;
  /** The open app, re-resolved against the live inventory; `undefined` at the root. */
  detailApp: OktaAppListItem | undefined;
  /** The open app's reads and header descriptor. */
  detail: UseAppDetailResult;
  /**
   * The latest deep-link landing, for the rung to honour once; `null` when the
   * rung was opened from a row.
   */
  arrival: AppArrival | null;
  /** Push an app's rung from a row, banking the list's scroll first. */
  openDetail: (app: OktaAppListItem) => void;
}

/** Stable breadcrumb key for an app pushed onto the view stack. */
const appCrumbKey = (app: OktaAppListItem): string => app.id;

/**
 * Own the Apps tab's rung navigation.
 *
 * @param options - See {@link UseAppRungOptions}.
 */
export function useAppRung({
  apps,
  oktaOrigin,
  targetTabId,
  isActive,
  api,
  scrollRootRef,
  selectedAppId,
  selectedAppDestination,
  onAppSelected,
}: UseAppRungOptions): UseAppRungResult {
  // The list stays mounted (hidden) and the rung renders as its sibling, so
  // nothing the list accumulated is lost on the way back.
  const detailViewRef = useRef<HTMLDivElement>(null);
  const noScroller = useRef<HTMLElement | null>(null);
  const nav = useViewStack<OktaAppListItem>({
    rootLabel: 'Applications',
    getLabel: appDisplayLabel,
    getKey: appCrumbKey,
    viewRef: detailViewRef,
  });
  const captureListScroll = useScrollPreservation(
    scrollRootRef ?? noScroller,
    isActive && nav.isRoot,
  );

  // Re-resolve the pushed app against the live inventory, so a sync while drilled
  // in updates the rung instead of stranding it on the row that was pushed.
  const pushedApp = nav.currentEntry;
  const detailApp = pushedApp
    ? (apps.find((app) => app.id === pushedApp.id) ?? pushedApp)
    : undefined;

  const detail = useAppDetail({ app: detailApp, oktaOrigin, targetTabId, isActive, api });

  const { push: pushView, reset: resetView } = nav;
  const pushDetail = useCallback(
    (app: OktaAppListItem) => {
      // `display: none` destroys the scroll box, so bank scrollTop before the push.
      captureListScroll();
      pushView(app);
    },
    [captureListScroll, pushView],
  );

  // A new object per consumed deep link, so the same app linked twice lands twice.
  // A row press clears it: the rung that mounts then opens on Access, owing nothing.
  const [arrival, setArrival] = useState<AppArrival | null>(null);
  const openDetail = useCallback(
    (app: OktaAppListItem) => {
      setArrival(null);
      pushDetail(app);
    },
    [pushDetail],
  );

  // Arriving at one app: open its rung, one level deep — whatever rung was open
  // is popped first. An id the inventory does not contain leaves the list alone:
  // the snapshot may still be walking, so an absence here is not evidence the app
  // does not exist.
  const selectedAppHandledRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedAppId) {
      selectedAppHandledRef.current = null;
      return;
    }
    if (selectedAppHandledRef.current === selectedAppId) return;
    const match = apps.find((app) => app.id === selectedAppId);
    // Not yet loaded: wait rather than consuming the request against an empty
    // inventory. `useAppsData` fills in on activation and this effect re-runs.
    if (!match) {
      if (apps.length === 0) return;
      selectedAppHandledRef.current = selectedAppId;
      onAppSelected?.();
      return;
    }
    selectedAppHandledRef.current = selectedAppId;
    resetView();
    pushDetail(match);
    // Captured now: `onAppSelected` clears the destination along with the id.
    setArrival({ appId: match.id, destination: selectedAppDestination ?? {} });
    onAppSelected?.();
  }, [selectedAppId, selectedAppDestination, apps, onAppSelected, pushDetail, resetView]);

  return { nav, detailViewRef, detailApp, detail, arrival, openDetail };
}
