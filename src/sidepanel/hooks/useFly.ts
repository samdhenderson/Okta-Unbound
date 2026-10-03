/**
 * @module sidepanel/hooks/useFly
 * @description Flies a copy of one element to another on a short arc — a pin
 * landing in the Pinned rail, a pinned entity dropping into an Ask slot — so the
 * reader sees where the thing they pressed went.
 *
 * The flight is a **ghost**: a clone of the source, `position: fixed` and portalled
 * to `document.body`, animated with the Web Animations API and removed when it
 * lands. Nothing on the page itself moves, and because the ghost lives outside
 * every rung no transform ever sits between a sticky band and the header (the
 * sticky-stack trap in `docs/motion-recipes.md`).
 *
 * A flight is skipped — the promise resolves at once and the caller just pops
 * the destination — when motion is reduced or unavailable, when either end is
 * scrolled out of view (a flight from or to somewhere unseen explains nothing),
 * or when the browser has no `Element.animate`.
 */
import { useCallback } from 'react';
import { useReducedMotion } from './useReducedMotion';
import { motionAvailable, readDurationMs, readEasing } from '../theme/motion';

/** How far above the straight line the arc's midpoint rises, as a share of the run. */
const ARC_LIFT = 0.25;

/** Whether any part of a rect is inside the window's viewport. */
function inView(rect: DOMRect): boolean {
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.bottom > 0 &&
    rect.right > 0 &&
    rect.top < window.innerHeight &&
    rect.left < window.innerWidth
  );
}

/** A clone safe to put on the page twice: no ids, no focus, not announced. */
function ghostOf(source: Element, rect: DOMRect): HTMLElement {
  const ghost = source.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('id');
  ghost.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  ghost.setAttribute('aria-hidden', 'true');
  ghost.setAttribute('inert', '');
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    margin: '0',
    pointerEvents: 'none',
    // The overlay layer Modal and Tooltip use: above the page, never above a dialog.
    zIndex: '50',
  });
  return ghost;
}

/**
 * Bind a flight function to the reader's motion preference.
 *
 * @returns `fly(from, to)`, which resolves when the ghost has landed — or at once
 * when the flight is skipped. Either way the caller reveals the destination
 * after it resolves.
 *
 * @example
 * ```tsx
 * const fly = useFly();
 * await fly(pinButton, railToken);
 * setLanded(true); // the token's own `animate-pop` takes it from here
 * ```
 */
export function useFly(): (from: Element | null, to: Element | null) => Promise<void> {
  const reduced = useReducedMotion();

  return useCallback(
    async (from, to) => {
      if (reduced || !from || !to || !motionAvailable()) return;
      const start = from.getBoundingClientRect();
      const end = to.getBoundingClientRect();
      if (!inView(start) || !inView(end)) return;

      const duration = readDurationMs('--dur-tell');
      const easing = readEasing('--ease-entrance');
      if (duration === null || easing === null) return;

      const ghost = ghostOf(from, start);
      if (typeof ghost.animate !== 'function') return;

      const dx = end.left - start.left;
      const dy = end.top - start.top;
      const lift = -Math.hypot(dx, dy) * ARC_LIFT;
      const scale = end.width > 0 && start.width > 0 ? end.width / start.width : 1;

      document.body.appendChild(ghost);
      try {
        await ghost.animate(
          [
            { transform: 'none', opacity: 1 },
            { transform: `translate(${dx / 2}px, ${dy / 2 + lift}px)`, opacity: 1, offset: 0.5 },
            { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.4 },
          ],
          { duration, easing, fill: 'forwards' },
        ).finished;
      } catch {
        // A cancelled flight (the element left the page) is not an error the
        // reader can act on; the destination still pops.
      } finally {
        ghost.remove();
      }
    },
    [reduced],
  );
}
