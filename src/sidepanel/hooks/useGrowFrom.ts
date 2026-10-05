/**
 * @module sidepanel/hooks/useGrowFrom
 * @description Grows a panel out of the control that opened it: the panel's
 * clip starts as the opener's own column along its top edge and widens and
 * deepens to the whole panel, so the opener reads as the panel's top rather
 * than as a separate box with a list dropped under it.
 *
 * Driven by the Web Animations API on `clip-path`, timed by the motion tokens
 * (`--dur-move`, `--ease-entrance`) read through `sidepanel/theme/motion`. The
 * reader opening the control is the cause, so it is response-layer motion
 * (`docs/motion.md`). Under reduced motion, `[data-motion='off']`, or without the
 * stylesheet the panel is simply there. Opening only: a closing panel leaves at
 * once, which is the brisker exit the motion rules ask for.
 */
import { useLayoutEffect, type RefObject } from 'react';
import { motionAvailable, readDurationMs, readEasing } from '../theme/motion';
import { useReducedMotion } from './useReducedMotion';

/**
 * Grow `panel` out of `from` each time `open` turns true.
 *
 * @param panel - The panel that appears.
 * @param from - The control it grows from, laid out above it.
 * @param open - Whether the panel is showing.
 */
export function useGrowFrom(
  panel: RefObject<HTMLElement | null>,
  from: RefObject<HTMLElement | null>,
  open: boolean,
): void {
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const target = panel.current;
    const source = from.current;
    if (!open || reduced || !target || !source || !motionAvailable()) return;
    if (typeof target.animate !== 'function') return;
    const duration = readDurationMs('--dur-move');
    const easing = readEasing('--ease-entrance');
    if (duration === null || easing === null) return;

    const box = target.getBoundingClientRect();
    const opener = source.getBoundingClientRect();
    const left = Math.max(0, opener.left - box.left);
    const right = Math.max(0, box.right - opener.right);
    const radius = getComputedStyle(target).borderTopLeftRadius || '0px';
    const animation = target.animate(
      [
        {
          clipPath: `inset(0 ${right}px calc(100% - 1px) ${left}px round ${radius})`,
          opacity: 0.6,
        },
        { clipPath: `inset(0 0 0 0 round ${radius})`, opacity: 1 },
      ],
      { duration, easing },
    );
    return () => animation.cancel();
  }, [panel, from, open, reduced]);
}
