/**
 * @module sidepanel/components/panelTop/useSpineReveal
 * @description Pops each of the launchpad spine's sections in the moment the spine's growing
 * edge passes its slot, and out again, lowest first, as the edge rises past it on the way back.
 *
 * @remarks
 * - The edge is the spine's own animated height, read each frame while it moves. Nothing about
 *   the spring is restated here, so a retuned `--ease-spine-*` moves the pops with it.
 * - The verdict lands as `data-pop` (`in` / `out`) straight on each section, so a frame costs
 *   no render. The CSS plays the pop. Once the spine has folded shut, `data-pop` is cleared, so
 *   the next open pops from the start.
 * - The frame loop runs only between an open or a close and the spine settling, never while
 *   the menu rests either way.
 * - Reduced motion, `[data-motion='off']` and no stylesheet skip it: every section shows the
 *   moment the menu opens.
 *
 * @see docs/motion.md
 */
import { useCallback, useLayoutEffect, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { motionAvailable, readDurationMs } from '../../theme/motion';

/** A section pops this far before the edge reaches the middle of its slot. */
const POP_LEAD_PX = 6;
/** A section pops out once the edge has risen this far above its slot's foot. */
const POP_TRAIL_PX = 18;

/** One section and where its slot sits in the spine. */
interface Slot {
  item: HTMLElement;
  /** Where the slot starts, from the spine's top edge. */
  top: number;
  height: number;
}

/** Every section in the spine, by the attribute each one carries. */
const sectionsOf = (spine: HTMLElement) =>
  Array.from(spine.querySelectorAll<HTMLElement>('[data-spine-slot]'));

/** Set every section's verdict at once: the no-motion path, and the settle. */
function settle(spine: HTMLElement, open: boolean) {
  for (const item of sectionsOf(spine)) {
    if (open) item.dataset.pop = 'in';
    else delete item.dataset.pop;
  }
}

/**
 * Drive the spine's section pops.
 *
 * @param open - Whether the menu is open.
 * @returns A callback ref for the spine, the element whose height grows.
 */
export function useSpineReveal(open: boolean): (element: HTMLElement | null) => void {
  const [spine, setSpine] = useState<HTMLElement | null>(null);
  const attach = useCallback((element: HTMLElement | null) => setSpine(element), []);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    if (!spine) return;
    const still = reduced || !motionAvailable() || spine.closest('[data-motion="off"]') !== null;
    if (still) {
      settle(spine, open);
      return;
    }

    const origin = spine.getBoundingClientRect().top;
    const slots: Slot[] = sectionsOf(spine).map((item) => {
      const box = item.getBoundingClientRect();
      return { item, top: box.top - origin, height: box.height };
    });
    // A spine that never moves (hidden, or a spring cut short) still lands.
    const budget =
      (readDurationMs(open ? '--dur-spine-open' : '--dur-spine-close') ?? 0) +
      (readDurationMs('--dur-move') ?? 0);
    const started = window.performance.now();
    let frame = 0;

    const tick = () => {
      const edge = spine.getBoundingClientRect().height;
      let pending = false;
      for (const { item, top, height } of slots) {
        if (open && item.dataset.pop !== 'in') {
          if (edge >= top + height / 2 - POP_LEAD_PX) item.dataset.pop = 'in';
          else pending = true;
        } else if (!open && item.dataset.pop === 'in') {
          if (edge < top + height + POP_TRAIL_PX) item.dataset.pop = 'out';
          else pending = true;
        }
      }
      if (pending && window.performance.now() - started < budget) {
        frame = window.requestAnimationFrame(tick);
      } else if (pending && open) {
        settle(spine, true);
      }
    };

    // Shut: the spine has folded into the button, so clear the verdicts.
    const onFolded = (event: { target: unknown; propertyName: string }) => {
      if (event.target === spine && event.propertyName === 'height' && !open) {
        settle(spine, false);
      }
    };
    spine.addEventListener('transitionend', onFolded);
    tick();
    return () => {
      window.cancelAnimationFrame(frame);
      spine.removeEventListener('transitionend', onFolded);
    };
  }, [spine, open, reduced]);

  return attach;
}
