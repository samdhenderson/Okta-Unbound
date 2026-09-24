/**
 * @module guide/shell/useRevealOnView
 * @description Hold a reader scene until it scrolls into view, then let its
 * entrance play.
 *
 * The scene's heading, stage and legend each carry a lead in `guide.css`
 * that runs on mount. Below the fold that finishes off-screen, so a reader
 * scrolls down to a scene that is already still. This hook sets `data-held`
 * on the section until it first intersects, and the CSS holds the entrances
 * behind that attribute.
 *
 * Fail-safe the same way `useStaggerReveal` is: the hold is applied only once
 * the observer exists, and never at all when `motionAvailable` says no (a
 * story under `data-motion="off"`, jsdom) or the reader prefers reduced
 * motion. No path leaves a scene invisible.
 */
import { useCallback, useEffect, useState } from 'react';
import { useReducedMotion } from '../../sidepanel/hooks/useReducedMotion';
import { motionAvailable } from '../show/motion';

/** How far below the viewport a scene may be and still count as reached. */
const REACH = '0px 0px -10% 0px';

/** A callback ref for the element to hold. */
export function useRevealOnView(): (node: HTMLElement | null) => void {
  const reduced = useReducedMotion();
  const [node, setNode] = useState<HTMLElement | null>(null);
  const ref = useCallback((el: HTMLElement | null) => setNode(el), []);

  useEffect(() => {
    if (!node || reduced || !motionAvailable()) return;
    if (typeof IntersectionObserver !== 'function') return;

    // Already on screen at mount: play now, never hold.
    const rect = node.getBoundingClientRect();
    const viewport = window.innerHeight || document.documentElement.clientHeight;
    if (rect.top < viewport * 0.9 && rect.bottom > 0) return;

    node.setAttribute('data-held', '');
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        node.removeAttribute('data-held');
        observer.disconnect();
      },
      { rootMargin: REACH },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      node.removeAttribute('data-held');
    };
  }, [node, reduced]);

  return ref;
}
