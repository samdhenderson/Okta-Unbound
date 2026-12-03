/**
 * @module sidepanel/components/panelTop/useExitPresence
 * @description Keeps an overlay mounted for one exit animation after it closes —
 * the launchpad surface folding back into the Menu button — instead of letting it
 * vanish on the frame its `open` flag drops.
 *
 * The same mount-hold `Modal` runs, sized for a surface that owns no focus trap:
 *
 * - **Opening** mounts at once, in the same render, so a caller that focuses
 *   into the overlay on open finds it attached. Each open bumps `generation`;
 *   keying the overlay on it remounts it, so its entrance (the growth out of the
 *   Menu button, the cascade) plays on every open — even one that interrupts a close.
 * - **Closing** holds the overlay with `closing` set until its exit's
 *   `animationend`, or until a fallback timer of the exit's duration token plus
 *   `--dur-instant` slack, whichever lands first. The timer covers an
 *   interrupted animation, a `display: none` ancestor, and an environment that
 *   runs none (jsdom). The exit is the root's own animation by default, or the
 *   named one ({@link ExitPresenceOptions.exitAnimation}) wherever it runs inside.
 * - **Reduced motion, `[data-motion='off']` and a missing stylesheet** unmount
 *   at once: there is no exit to wait for.
 *
 * It also holds the value the overlay last rendered while open (`shown`), so a
 * caller whose inputs reset on close plays its exit over what was on screen.
 */
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { motionAvailable, readDurationMs } from '../../theme/motion';

/** How {@link useExitPresence} recognises the exit, and how long to wait for it. */
export interface ExitPresenceOptions {
  /**
   * The exit's `animation-name`. Set, the hold ends when that animation ends on
   * any element inside the overlay; omitted, when any animation ends on the root.
   */
  exitAnimation?: string;
  /** The duration token the fallback timer waits out. Defaults to `--dur-quick`. */
  exitToken?: `--dur-${string}`;
}

/** What {@link useExitPresence} returns. */
export interface ExitPresence<T> {
  /** Whether the overlay is in the DOM — open, or closing. */
  present: boolean;
  /** Whether the overlay is playing its exit. Set it `inert` for the window. */
  closing: boolean;
  /** Bumped on every open. Key the overlay on it so each open remounts it. */
  generation: number;
  /** `value` while open; while closing, the last `value` seen open. */
  shown: T;
  /**
   * Hand to the overlay's root `onAnimationEnd`. Releases the hold on the exit
   * ending, and ignores every other animation bubbling up from inside.
   */
  onAnimationEnd: (event: React.AnimationEvent<HTMLElement>) => void;
}

/**
 * Hold an overlay in the DOM through its exit animation.
 *
 * @param open - Whether the overlay is open.
 * @param value - What the overlay renders from — held through the exit.
 * @param options - See {@link ExitPresenceOptions}.
 * @returns See {@link ExitPresence}.
 */
export function useExitPresence<T>(
  open: boolean,
  value: T,
  { exitAnimation, exitToken = '--dur-quick' }: ExitPresenceOptions = {},
): ExitPresence<T> {
  const reduced = useReducedMotion();
  const [present, setPresent] = useState(open);
  const [closing, setClosing] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [prevOpen, setPrevOpen] = useState(open);
  const [held, setHeld] = useState(value);
  if (open && held !== value) setHeld(value);

  // Derived during render, so an open mounts in the same commit and a close
  // with no motion to play unmounts in the same commit.
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open) {
      setPresent(true);
      setClosing(false);
      setGeneration((g) => g + 1);
    } else if (present) {
      if (reduced || !motionAvailable()) setPresent(false);
      else setClosing(true);
    }
  }

  // The fallback release. Normally `onAnimationEnd` lands first.
  useEffect(() => {
    if (!closing) return;
    const hold = readDurationMs(exitToken);
    const slack = readDurationMs('--dur-instant') ?? 0;
    const timer = window.setTimeout(
      () => {
        setPresent(false);
        setClosing(false);
      },
      hold === null ? 0 : hold + slack,
    );
    return () => window.clearTimeout(timer);
  }, [closing, exitToken]);

  const onAnimationEnd = useCallback(
    (event: React.AnimationEvent<HTMLElement>) => {
      if (!closing) return;
      const isExit =
        exitAnimation === undefined
          ? event.target === event.currentTarget
          : event.animationName === exitAnimation;
      if (!isExit) return;
      setPresent(false);
      setClosing(false);
    },
    [closing, exitAnimation],
  );

  return { present, closing, generation, shown: open ? value : held, onAnimationEnd };
}
