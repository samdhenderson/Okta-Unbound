/**
 * @module guide/show/useShowPlayer
 * @description Plays a show's beats once, when its stage comes into view.
 *
 * @remarks
 * - A show is a short sequence of poses. The hook holds beat 0 until half the stage is on
 *   screen, or half the viewport when the stage is taller than the viewport. Then it steps
 *   through the beats on a timer.
 * - Each beat rests for `hold` times `--dur-tell`. The last beat holds forever.
 * - Scrolling away and back does not replay: a show is watched once.
 * - Every no-motion path (`motionAvailable` false, the OS preference, no
 *   `IntersectionObserver`) lands on the last beat at once with `state: 'done'`. A reader who
 *   does not get the show still gets the finished picture, and a story under
 *   `data-motion="off"` renders deterministically.
 *
 * @see docs/motion.md
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../../sidepanel/hooks/useReducedMotion';
import { motionAvailable, readDurToken } from './motion';

/** Where the show is in its run. */
export type ShowState = 'waiting' | 'playing' | 'done';

export interface ShowPlayer {
  /** The beat to render. */
  beat: number;
  /** Whether the show is holding for the viewport, playing, or finished. */
  state: ShowState;
  /** Put this on the stage element the show watches for. */
  ref: (node: HTMLElement | null) => void;
}

/** Fraction of the stage that has to be on screen before the show starts. */
const START_RATIO = 0.5;

/**
 * Drive a show's beats.
 *
 * @param beatCount - How many beats the show has. At least one.
 * @param holds - Per-beat rest, as a multiple of `--dur-tell`. Missing entries
 *   rest two beats; the last beat's entry is never read.
 */
export function useShowPlayer(
  beatCount: number,
  holds: ReadonlyArray<number | undefined>,
): ShowPlayer {
  const reduced = useReducedMotion();
  const last = Math.max(0, beatCount - 1);
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const [beat, setBeat] = useState(0);
  const [state, setState] = useState<ShowState>('waiting');
  const started = useRef(false);
  // Read at start time, not as an effect dependency: a chapter may build its
  // beats inline, and a re-run mid-play would clear the pending timers.
  const holdsRef = useRef(holds);
  useEffect(() => {
    holdsRef.current = holds;
  });

  const ref = useCallback((node: HTMLElement | null) => setStage(node), []);

  // Timers outlive any one effect run: a re-render that re-runs the effect
  // (the OS preference flipping, say) must not cancel a show in progress.
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  useEffect(() => {
    if (started.current) return;
    const plays =
      !reduced && motionAvailable() && typeof IntersectionObserver === 'function' && last > 0;
    if (!plays) {
      started.current = true;
      setBeat(last);
      setState('done');
      return;
    }
    if (!stage) return;

    const run = () => {
      started.current = true;
      setState('playing');
      const tell = readDurToken('--dur-tell');
      let at = 0;
      for (let target = 1; target <= last; target += 1) {
        at += (holdsRef.current[target - 1] ?? 2) * tell;
        timers.current.push(
          window.setTimeout(() => {
            setBeat(target);
            if (target === last) setState('done');
          }, at),
        );
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry || !entry.isIntersecting) return;
        const visible = entry.intersectionRect.height;
        const own = entry.boundingClientRect.height;
        const root = entry.rootBounds?.height ?? own;
        // Half the stage, or as much of it as the viewport can show.
        if (visible >= START_RATIO * Math.min(own, root)) {
          observer.disconnect();
          run();
        }
      },
      { threshold: [0, START_RATIO, 1] },
    );
    observer.observe(stage);
    return () => observer.disconnect();
  }, [stage, reduced, last]);

  return { beat, state, ref };
}
