/**
 * @module sidepanel/hooks/useStaggerReveal
 * @description Reveals `.rise-in-stagger` rows as they scroll into view.
 *
 * @remarks
 * - The plain CSS stagger animates every child on mount, so rows below the fold finish
 *   their entrance off-screen and are static by the time you scroll to them. This hook
 *   holds rows until they first intersect the viewport, then cascades them in the order
 *   they appear.
 * - It engages only once the observer is constructed. See {@link useStaggerReveal}.
 */
import { useCallback, useEffect, useState } from 'react';
import { useReducedMotion } from './useReducedMotion';

/** Preferred step between rows, mirroring the CSS stagger, when the batch affords it. */
const STEP_MS = 24;

/**
 * Longest a whole cascade may run, hand-kept in sync with `--dur-travel` (320ms) in
 * `tailwind.css`, since jsdom never parses the stylesheet.
 *
 * The budget is on the total, not on a row count: a fixed step cap is a guess about
 * how many rows fit on screen, and every row past it would share one delay and pop
 * together. Budgeting the total lets the step shrink as the batch grows.
 */
const CASCADE_BUDGET_MS = 320;

/**
 * Hold `.rise-in-stagger` children until they scroll into view, then cascade them.
 *
 * @remarks
 * - Attach the returned **callback ref** to the element carrying `.rise-in-stagger`.
 *   Children are revealed once and never re-animated, so scrolling back up does not replay
 *   the list.
 * - A callback ref, not a `RefObject`: a stagger container is rendered conditionally, so
 *   on the commit where the consumer mounts a ref object's `.current` is still `null` and
 *   the effect bails. Its stable identity means the effect never re-runs. A callback ref
 *   puts the element in state, which is a real dependency.
 * - Failure is safe: the container is marked `data-stagger-reveal="on"`, the attribute the
 *   CSS keys its hold on, only after the `IntersectionObserver` exists. A missing API, an
 *   unrun effect or reduced motion all leave the attribute absent and fall back to the
 *   plain CSS stagger. No path leaves a row invisible.
 *
 * @param enabled - Set false to leave the CSS stagger in charge. Defaults to true.
 * @returns A ref callback to place on the `.rise-in-stagger` element.
 *
 * @example
 * ```tsx
 * const setStaggerRef = useStaggerReveal();
 * return <div ref={setStaggerRef} className="space-y-3 rise-in-stagger">{rows}</div>;
 * ```
 */
export function useStaggerReveal(enabled = true): (node: HTMLElement | null) => void {
  const reduced = useReducedMotion();
  const [container, setContainer] = useState<HTMLElement | null>(null);

  // Stable across renders so placing it on an element never detaches and
  // re-attaches the ref, which would churn `container` on every render.
  const setStaggerRef = useCallback((node: HTMLElement | null) => {
    setContainer(node);
  }, []);

  useEffect(() => {
    if (!container || !enabled || reduced) return;
    if (typeof IntersectionObserver !== 'function') return;

    const observer = new IntersectionObserver(
      (entries) => {
        // Everything that crossed in this callback is one batch; cascade it in DOM
        // order rather than observer-callback order, which is not guaranteed.
        const arrived = entries
          .filter((entry) => entry.isIntersecting)
          .map((entry) => entry.target as HTMLElement)
          .sort((a, b) =>
            a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
          );

        // Spend the preferred step when the batch is small enough to afford it,
        // and compress it when the viewport is tall enough to reveal many rows at
        // once, so the cascade always finishes inside the budget.
        const gaps = Math.max(arrived.length - 1, 1);
        const step = Math.min(STEP_MS, CASCADE_BUDGET_MS / gaps);

        arrived.forEach((el, index) => {
          el.style.setProperty('--reveal-delay', `${Math.round(index * step)}ms`);
          el.setAttribute('data-revealed', '');
          observer.unobserve(el);
        });
      },
      // Fire a little before the row's top edge clears the fold, so the entrance
      // is finishing as the row settles rather than starting after it has landed.
      { rootMargin: '0px 0px 12% 0px' },
    );

    const observeChildren = () => {
      for (const child of Array.from(container.children)) {
        if (!child.hasAttribute('data-revealed')) observer.observe(child);
      }
    };

    // Only now is the hold safe to apply — the observer that releases it exists.
    container.setAttribute('data-stagger-reveal', 'on');
    observeChildren();

    // Lists page in (50 rows at a time) and re-filter in place, so the child set
    // changes without this effect re-running.
    const mutations =
      typeof MutationObserver === 'function' ? new MutationObserver(observeChildren) : null;
    mutations?.observe(container, { childList: true });

    return () => {
      observer.disconnect();
      mutations?.disconnect();
      container.removeAttribute('data-stagger-reveal');
    };
  }, [container, enabled, reduced]);

  return setStaggerRef;
}
