/**
 * @module sidepanel/hooks/useCountUp
 * @description Interpolates a metric towards its new value over `--dur-tell`, so a
 * stat card counts to its number instead of snapping to it, and flags the brief
 * window right after so the card can tint the settled figure.
 *
 * It animates only when the target actually changes (mount, first resolve, an
 * explicit refresh), never on an incidental re-render. When it does not animate it
 * is instant in the same render, not one commit later: the new figure is derived
 * during render rather than in an effect, so a synchronous assertion straight after
 * the data lands reads the final number.
 */
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from './useReducedMotion';

/**
 * Count-up duration, mirroring `--dur-tell` in `tailwind.css` (500ms). Hardcoded
 * because jsdom parses no stylesheet, so the token reads back as `''` there. Keep
 * the two in step by hand.
 */
const COUNT_UP_MS = 500;

/**
 * Whether a count-up should animate in the current environment. No when the motion
 * scale is absent (jsdom) or `[data-motion='off']` is set; `prefers-reduced-motion`
 * is the caller's answer, via {@link useReducedMotion}. Every no produces an
 * instant, exact number.
 */
function motionAvailable(): boolean {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return false;
  if (document.querySelector('[data-motion="off"]')) return false;
  return getComputedStyle(document.documentElement).getPropertyValue('--dur-tell').trim() !== '';
}

/** Ease-out curve — the JS analogue of `--ease-standard`: fast start, gentle settle. */
function easeOut(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/** Options for {@link useCountUp}. */
export interface UseCountUpOptions {
  /**
   * Set `false` to bypass the animation entirely and mirror `target` exactly — for
   * a metric that is not a resolved number yet (a placeholder em dash, a status
   * string), or a surface that should never animate. Defaults to `true`.
   */
  enabled?: boolean;
}

/** What {@link useCountUp} returns each render. */
export interface UseCountUpResult {
  /** The value to display this frame. */
  value: number;
  /**
   * True for `--dur-tell` immediately after `target` changes to a new value, never
   * on the initial mount. A card renders it as a brief `text-success-text` tint.
   * Mirrors `enabled` rather than whether the digits animated, so opting out of
   * the count opts out of the tint.
   */
  justResolved: boolean;
}

/**
 * Count a metric up to `target` over `--dur-tell` on an ease-out curve, and flag
 * the brief window right after it lands.
 *
 * `value` is always an integer and always lands exactly on `target`. Render it with
 * `tabular-nums` — proportional digits change width as they count.
 *
 * @param target - The value to count towards. Intermediate frames are rounded; the
 * final frame is the exact `target`.
 * @param options - See {@link UseCountUpOptions}.
 * @returns See {@link UseCountUpResult}.
 *
 * @example
 * ```tsx
 * const { value, justResolved } = useCountUp(members.length);
 * return (
 *   <p className={`tabular-nums transition-colors duration-(--dur-tell) ${justResolved ? 'text-success-text' : ''}`}>
 *     {value.toLocaleString()}
 *   </p>
 * );
 * ```
 */
export function useCountUp(target: number, options: UseCountUpOptions = {}): UseCountUpResult {
  const { enabled = true } = options;
  const reduced = useReducedMotion();
  const animates = enabled && !reduced && motionAvailable();

  // Start at zero only when there is genuinely going to be an animation; otherwise
  // the first painted frame is already the real number.
  const [display, setDisplay] = useState(() => (animates ? 0 : target));
  const [seenTarget, setSeenTarget] = useState(target);
  const [justResolved, setJustResolved] = useState(false);

  // Mirrors `display` so the animation effect can read where the count is now
  // without depending on it — a `display` dependency would restart it every frame.
  // Written only from effects and animation frames, never during render.
  const displayRef = useRef(display);

  // Adjust state during render rather than in an effect: an effect would land the
  // new figure one commit late, which a synchronous assertion would miss.
  if (target !== seenTarget) {
    setSeenTarget(target);
    if (!animates) setDisplay(target);
    // Only a real change tells; the first render (where `seenTarget` already
    // equals `target`, so this branch never runs) has nothing to compare against.
    if (enabled) setJustResolved(true);
  }

  // Declared before the animation effect so that effect always sees the value that
  // is actually on screen this commit.
  useEffect(() => {
    displayRef.current = display;
  }, [display]);

  useEffect(() => {
    const from = displayRef.current;
    if (!animates || from === target) {
      // The render-phase adjustment above already handles a target change while
      // motion is off; this only catches motion being switched off mid-flight.
      if (from !== target) {
        displayRef.current = target;
        setDisplay(target);
      }
      return;
    }

    const start = performance.now();
    const distance = target - from;
    let frame = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / COUNT_UP_MS);
      const next = progress >= 1 ? target : Math.round(from + distance * easeOut(progress));
      displayRef.current = next;
      setDisplay(next);
      if (progress < 1) frame = requestAnimationFrame(step);
    };

    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, animates]);

  // Clears the tint `COUNT_UP_MS` after it was set, whether or not the digits
  // animated. A fresh `target` change while the window is open keeps the existing
  // timer rather than restarting it.
  useEffect(() => {
    if (!justResolved) return undefined;
    const timer = setTimeout(() => setJustResolved(false), COUNT_UP_MS);
    return () => clearTimeout(timer);
  }, [justResolved]);

  return { value: display, justResolved };
}
