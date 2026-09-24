/**
 * @module sidepanel/hooks/useTabRail
 * @description Overflow affordances for the icon-rail tab strip: edge state,
 * scroll-active-into-view, and the sliding active indicator's geometry.
 *
 * The rail scrolls horizontally with no visible scrollbar, so this hook measures
 * three things: a discrete `edge` state rendered as a `data-overflow` attribute (a
 * scroll costs a comparison, not a per-frame style write); scroll-active-into-view
 * with `block: 'nearest'`, so the panel's shared root scroller is never yanked
 * vertically; and the indicator's `left`/`width`.
 *
 * The indicator and the active label must never animate at once. `sliding` is `true`
 * only for the `--dur-move` window in which layout is frozen (the label unfurl in
 * `Tabs` carries a matching delay) and the indicator may transition; after it, the
 * indicator is measured per frame and carries no transition, staying glued to the
 * reflow.
 *
 * Measurement runs from one `ResizeObserver` whose callback is rAF-throttled. The
 * throttle is load-bearing: writing layout-affecting values synchronously from the
 * callback produces `ResizeObserver loop completed with undelivered notifications`,
 * which the Storybook browser runner fails the story on.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type React from 'react';

/** Which sides of the tab strip have content scrolled out of view and want an edge fade. */
export type TabRailEdge = 'none' | 'start' | 'end' | 'both';

/** Geometry of the sliding active-tab indicator, in pixels. */
export interface TabRailIndicator {
  /** Offset of the active tab's left edge from the strip's padding box. */
  left: number;
  /** Width of the active tab. `0` before the first measurement. */
  width: number;
}

/** Options for {@link useTabRail}. */
export interface UseTabRailOptions {
  /**
   * Ref on the scrolling tab strip. A `null` ref disables every effect, which is how
   * the non-rail `Tabs` variants opt out without a conditional hook call.
   */
  listRef: React.RefObject<HTMLElement | null>;
  /** Key of the active tab. Changing it re-measures and scrolls it into view. */
  activeKey: string;
  /** Number of tabs; re-measures when the tab set itself changes shape. */
  tabCount: number;
  /** When `true`, scroll-into-view jumps instead of animating. */
  reducedMotion: boolean;
}

/** What {@link useTabRail} hands back for rendering. */
export interface TabRailState {
  /** Discrete overflow state; render it as `data-overflow` on the strip. */
  edge: TabRailEdge;
  /** Geometry for the absolutely-positioned indicator inside the strip. */
  indicator: TabRailIndicator;
  /**
   * `true` for the `--dur-move` window after a selection change. Apply the
   * indicator's `left`/`width` transition **only** while this is set; outside it the
   * geometry tracks a live reflow. Always `false` under reduced motion.
   */
  sliding: boolean;
}

/**
 * Length of the indicator's slide, mirroring `--dur-move` in `tailwind.css`. This is
 * a `setTimeout`, not a transition, and jsdom parses no stylesheet to read the token
 * back from, so keep the two in step by hand.
 */
const SLIDE_MS = 220;

/**
 * Sub-pixel slack. Browsers report fractional `scrollWidth`/`scrollLeft`, so an exact
 * comparison leaves a strip that visually fits claiming a fractional overflow.
 */
const EPSILON = 1;

/** Classify the strip's scroll position into a discrete {@link TabRailEdge}. */
function readEdge(list: HTMLElement): TabRailEdge {
  const max = list.scrollWidth - list.clientWidth;
  if (max <= EPSILON) return 'none';
  const atStart = list.scrollLeft <= EPSILON;
  const atEnd = list.scrollLeft >= max - EPSILON;
  if (atStart) return 'end';
  if (atEnd) return 'start';
  return 'both';
}

/** Find the currently selected tab button inside the strip. */
function findActive(list: HTMLElement): HTMLElement | null {
  return list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
}

/**
 * Measure the overflow affordances for an icon-rail tab strip.
 *
 * @returns The current {@link TabRailState}. `edge` and `indicator` stay
 * referentially stable while their measured values are unchanged, so a scroll that
 * crosses no edge boundary triggers no re-render.
 */
export function useTabRail({
  listRef,
  activeKey,
  tabCount,
  reducedMotion,
}: UseTabRailOptions): TabRailState {
  const [edge, setEdge] = useState<TabRailEdge>('none');
  const [indicator, setIndicator] = useState<TabRailIndicator>({ left: 0, width: 0 });
  const [sliding, setSliding] = useState(false);
  const frameRef = useRef(0);
  const lastKeyRef = useRef(activeKey);
  const scrolledKeyRef = useRef<string | null>(null);

  // Declared before the measuring effect and as a layout effect so the flag and the
  // freshly measured geometry land in the same pre-paint flush — applying the class
  // and the new `left` together is what makes the slide run at all. Skipped on mount
  // (`lastKeyRef` seeds to the initial key) so nothing slides in from `left: 0`.
  useLayoutEffect(() => {
    if (lastKeyRef.current === activeKey) return;
    lastKeyRef.current = activeKey;
    if (reducedMotion) return;
    setSliding(true);
    const timer = window.setTimeout(() => setSliding(false), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [activeKey, reducedMotion]);

  // Seed synchronously before paint, then keep both values current from one
  // rAF-throttled observer plus a passive scroll listener.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;

    const measure = () => {
      // Batched reads first, then bail-out setStates — never a write back into
      // layout from inside the observer callback.
      const nextEdge = readEdge(list);
      const active = findActive(list);
      const left = active ? active.offsetLeft : 0;
      const width = active ? active.offsetWidth : 0;
      setEdge((prev) => (prev === nextEdge ? prev : nextEdge));
      setIndicator((prev) => (prev.left === left && prev.width === width ? prev : { left, width }));
    };

    measure();

    // Scroll only ever changes the edge state, and only on a boundary crossing.
    const onScroll = () => {
      const next = readEdge(list);
      setEdge((prev) => (prev === next ? prev : next));
    };
    list.addEventListener('scroll', onScroll, { passive: true });

    // Coalesces a burst of resize notifications into one measure per frame, keeping
    // the observer out of a feedback loop while the active label unfurls.
    const schedule = () => {
      if (frameRef.current) return;
      frameRef.current = window.requestAnimationFrame(() => {
        frameRef.current = 0;
        measure();
      });
    };

    // Accessed off `window` so jsdom (which implements no `ResizeObserver` at all)
    // gets a defined-check rather than a ReferenceError.
    const observer =
      typeof window.ResizeObserver === 'undefined'
        ? null
        : new window.ResizeObserver(() => schedule());
    if (observer) {
      observer.observe(list);
      const active = findActive(list);
      if (active) observer.observe(active);
    }

    return () => {
      list.removeEventListener('scroll', onScroll);
      observer?.disconnect();
      if (frameRef.current) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = 0;
      }
    };
  }, [listRef, activeKey, tabCount]);

  // Bring a newly selected tab into view. `block: 'nearest'` is load-bearing: the
  // strip is sticky inside the app's shared vertical scroller, and any other value
  // scrolls that ancestor, which `TabPanel` banks as the tab's own offset. The
  // optional call covers jsdom, which does not implement `scrollIntoView`.
  //
  // Guarded on the key it last scrolled for rather than the dep list alone: `listRef`
  // identity is the caller's to control, and `sliding` schedules an extra render on
  // every selection change, so an unguarded effect fires twice per click.
  //
  // Only when the tab is actually clipped by the strip. `scrollIntoView` also
  // scrolls every scrollable ancestor, the window included, and a strip that is
  // mounted below the fold (a framed rail in the user guide) would otherwise
  // drag the page down to itself on mount.
  useEffect(() => {
    const list = listRef.current;
    if (!list || scrolledKeyRef.current === activeKey) return;
    scrolledKeyRef.current = activeKey;
    const active = findActive(list);
    if (!active) return;
    const start = active.offsetLeft;
    const end = start + active.offsetWidth;
    const clipped = start < list.scrollLeft || end > list.scrollLeft + list.clientWidth;
    if (!clipped) return;
    active.scrollIntoView?.({
      inline: 'nearest',
      block: 'nearest',
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  }, [listRef, activeKey, reducedMotion]);

  return { edge, indicator, sliding };
}
