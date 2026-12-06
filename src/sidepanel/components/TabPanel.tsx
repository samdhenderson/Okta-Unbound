/**
 * @module sidepanel/components/TabPanel
 * @description One top-level tab's panel: its visibility, its Suspense boundary, and its
 * scroll offset.
 *
 * @remarks
 * - A tab mounts on first activation, then is hidden and never unmounted. Every
 *   root-scrolling tab shares one scroller, the `overflow-y-auto` root in
 *   `sidepanel/App`. Each panel runs its own `sidepanel/hooks/useScrollPreservation`
 *   against that shared scroller, so returning to a tab restores its own offset, not
 *   its neighbour's.
 * - The Suspense boundary is per panel. A shared one would swap the fallback in for
 *   every mounted tab while a newly activated lazy chunk loads, unmounting them.
 *
 * @see docs/page-shell.md
 */
import React, { Suspense, useLayoutEffect, useRef } from 'react';
import { LoadingSpinner } from './shared';
import { useScrollPreservation } from '../hooks/useScrollPreservation';

/** Props for {@link TabPanel}. */
export interface TabPanelProps {
  /** Whether this is the selected top-level tab. Drives visibility and scroll. */
  isActive: boolean;
  /**
   * Ref on the scrolling element the panel lives inside: the app root scroller,
   * shared with every other panel. Tolerates `null` (stories, tests), in which case
   * scroll preservation is simply inert.
   */
  scrollRef: React.RefObject<HTMLElement | null>;
  /** The tab's content. Mounted once, then kept mounted. */
  children: React.ReactNode;
}

/**
 * Render one tab panel: visibility, a private Suspense boundary, and per-tab
 * preservation of the shared root scroller's offset.
 *
 * @remarks The browser clamps the restored offset when the tab's content is shorter
 * than it was when the offset was banked, so it degrades to "near where you were".
 */
const TabPanel: React.FC<TabPanelProps> = ({ isActive, scrollRef, children }) => {
  useScrollPreservation(scrollRef, isActive);

  // A panel mounts already visible, so there is no `false → true` transition for
  // `useScrollPreservation` to restore on — but the shared scroller still holds
  // whatever the previously active tab left there. Zero it once, on mount.
  const didResetOnMount = useRef(false);
  useLayoutEffect(() => {
    if (didResetOnMount.current || !isActive) return;
    didResetOnMount.current = true;
    const node = scrollRef.current;
    if (node) node.scrollTop = 0;
  }, [isActive, scrollRef]);

  return (
    // `data-header-scope` makes this panel the publishing scope for its own header's
    // height. Per panel, not the shared scroller: every tab stays mounted, so a
    // document-scoped variable would be overwritten by whichever hidden tab measured last.
    <div
      data-header-scope
      className={isActive ? 'tab-content active' : 'tab-content'}
      hidden={!isActive}
    >
      <Suspense fallback={<LoadingSpinner size="2xl" message="Loading tab..." centered />}>
        {children}
      </Suspense>
    </div>
  );
};

export default TabPanel;
