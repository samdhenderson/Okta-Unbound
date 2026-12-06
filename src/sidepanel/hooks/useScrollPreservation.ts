/**
 * @module sidepanel/hooks/useScrollPreservation
 * @description Carries a scroll container's `scrollTop` across a hide/show cycle. The companion
 * to {@link sidepanel/hooks/useViewStack.useViewStack}.
 *
 * @remarks
 * - A tab that pushes a detail view keeps its list mounted and hidden. That preserves React
 *   state but not DOM scroll state: `display: none` destroys the scroll box, so `scrollTop`
 *   reads `0` while hidden.
 * - Scroll must be captured before the hide commits (a layout effect keyed on the visibility
 *   flag already reads `0`), so the consumer calls `capture()` in its push handler and the hook
 *   restores in a layout effect before paint.
 * - Hides the consumer does not initiate (a top-level tab switch) are covered by a passive
 *   `scroll` mirror kept while the container is visible.
 */

import { useCallback, useLayoutEffect, useRef } from 'react';
import type React from 'react';

/**
 * Preserve a scroll container's offset across a hide/show cycle.
 *
 * @param scrollRef - Ref on the scrolling element, owned by the consumer. Passed
 * **in** rather than returned so consumers can read the hook's result during
 * render without tripping React Compiler's `react-hooks/refs` rule.
 * @param visible - Whether the container is currently shown. Restoration runs on
 * every `false` → `true` transition, and the passive `scroll` mirror is attached
 * only while it is `true`.
 * @returns `capture()`, which records the current `scrollTop`. Call it immediately
 * before the state update that hides the container; it is a no-op when the ref is
 * unset, leaving the previously captured offset intact.
 *
 * @example
 * ```tsx
 * const listScrollRef = useRef<HTMLDivElement>(null);
 * const captureListScroll = useScrollPreservation(listScrollRef, nav.isRoot);
 *
 * const openDetail = (group: GroupSummary) => {
 *   captureListScroll(); // BEFORE the state update that hides the list
 *   nav.push(group);
 * };
 * ```
 */
export function useScrollPreservation(
  scrollRef: React.RefObject<HTMLElement | null>,
  visible: boolean,
): () => void {
  const savedTop = useRef(0);
  const wasVisible = useRef(visible);

  const capture = useCallback(() => {
    const node = scrollRef.current;
    if (node) savedTop.current = node.scrollTop;
  }, [scrollRef]);

  useLayoutEffect(() => {
    const becameVisible = visible && !wasVisible.current;
    wasVisible.current = visible;
    if (!becameVisible) return;
    const node = scrollRef.current;
    if (node) node.scrollTop = savedTop.current;
  }, [visible, scrollRef]);

  // Keep the saved offset current for hides the consumer does not initiate.
  // Detached the moment the container is hidden, which the commit does before any
  // `scroll` event for the destroyed box could fire, so a reset-to-zero can never
  // be mirrored over a real offset.
  useLayoutEffect(() => {
    const node = scrollRef.current;
    if (!visible || !node) return;
    const onScroll = () => {
      savedTop.current = node.scrollTop;
    };
    node.addEventListener('scroll', onScroll, { passive: true });
    return () => node.removeEventListener('scroll', onScroll);
  }, [visible, scrollRef]);

  return capture;
}
