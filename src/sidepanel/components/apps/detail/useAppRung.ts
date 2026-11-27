/**
 * @module sidepanel/components/apps/detail/useAppRung
 * @description The Apps tab's sub-navigation: one view stack whose pushed view
 * is an app's detail rung, the reads that rung and the tab's header share, and
 * the one-shot deep link that opens it.
 *
 * Held by the tab rather than the rung because the header is the tab's: its
 * facts — the assignment counts, the certificate — come from
 * {@link module:sidepanel/components/apps/detail/useAppDetail}, so the reads live
 * where both the header and the rung can see them.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import type { OktaAppListItem } from '../../../../shared/schemas/okta';
import { useViewStack, type ViewStack } from '../../../hooks/useViewStack';
import { useScrollPreservation } from '../../../hooks/useScrollPreservation';
import { appDisplayLabel } from '../appFilters';
import { useAppDetail, type AppDetailApi, type UseAppDetailResult } from './useAppDetail';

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
  /** Push an app's rung, banking the list's scroll first. */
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
  const openDetail = useCallback(
    (app: OktaAppListItem) => {
      // `display: none` destroys the scroll box, so bank scrollTop before the push.
      captureListScroll();
      pushView(app);
    },
    [captureListScroll, pushView],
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
    openDetail(match);
    onAppSelected?.();
  }, [selectedAppId, apps, onAppSelected, openDetail, resetView]);

  return { nav, detailViewRef, detailApp, detail, openDetail };
}
