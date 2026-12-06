/**
 * @module guide/show/useShowPlayer
 * @description Steps a show's beats: with the reader's scroll where the page allows it, on a
 * timer where it does not.
 *
 * @remarks
 * - Scrubbed (the guide page, motion on): the show is a tall track with its stage pinned
 *   inside it (`.guide-show-track` in `guide.css`), and the beat is where the page is in that
 *   track. Scrolling on advances the show, scrolling back reverses it, and stopping holds it.
 *   Each beat's share of the track is its `hold`.
 * - The stylesheet decides where scrubbing applies by setting `--guide-scrub: 1` on the track.
 *   This hook reads it and restates no media query.
 * - Timed (everywhere else: Storybook, which loads no `guide.css`, and any page with no
 *   track): the beat holds at 0 until the stage is half visible, then steps on a timer, each
 *   beat resting `hold` times `--dur-tell`.
 * - Every no-motion path (`motionAvailable` false, the OS preference, no
 *   `IntersectionObserver`) lands on the last beat at once with `state: 'done'`. A reader who
 *   does not get the show still gets the finished picture, and a story under
 *   `data-motion="off"` renders deterministically.
 *
 * @see docs/motion.md
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../../sidepanel/hooks/useReducedMotion';
import { trackProgress, useScrollProgress } from '../shell/useScrollProgress';
import { motionAvailable, readDurToken } from './motion';

/** One pose in a show. */
export interface Beat {
  /** One line under the stage while this beat is up. */
  caption: string;
  /** How long this beat rests, as a multiple of `--dur-tell`. Default 2. */
  hold?: number;
}

/** Where the show is in its run. */
export type ShowState = 'waiting' | 'playing' | 'done';

export interface ShowPlayer {
  /** The beat to render. */
  beat: number;
  /** Whether the show is holding for the viewport, playing, or finished. */
  state: ShowState;
  /** Put this on the stage element the show watches for. */
  ref: (node: HTMLElement | null) => void;
  /** Put this on the tall track a scrubbed show is pinned inside. */
  trackRef: (node: HTMLElement | null) => void;
  /** Whether the beat is following the scroll. */
  scrubbing: boolean;
  /** Scroll the page to the start of a beat. Only a scrubbed show moves. */
  seek: (beat: number) => void;
}

/** Fraction of the stage that has to be on screen before a timed show starts. */
const START_RATIO = 0.5;

/** The rest a beat gets when its hold is not given, in tells. */
const DEFAULT_HOLD = 2;

/** Each beat's share of a scrubbed track: its hold, the last one included. */
export function beatWeights(beatCount: number, holds: ReadonlyArray<number | undefined>) {
  return Array.from({ length: Math.max(1, beatCount) }, (_, i) =>
    Math.max(0.5, holds[i] ?? DEFAULT_HOLD),
  );
}

/**
 * The beat at a point through a scrubbed track. Each beat owns a slice of the
 * track proportional to its weight; `1` is the last beat.
 */
export function beatAt(progress: number, weights: readonly number[]): number {
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return 0;
  let edge = 0;
  for (let i = 0; i < weights.length; i += 1) {
    edge += (weights[i] ?? 0) / total;
    if (progress < edge) return i;
  }
  return weights.length - 1;
}

/** Where in a scrubbed track a beat starts, from `0` to just under `1`. */
export function beatStart(beat: number, weights: readonly number[]): number {
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return 0;
  return weights.slice(0, beat).reduce((sum, w) => sum + w, 0) / total;
}

/**
 * Where a track's pin sticks and how tall it is. The show starts when the pin
 * sticks (under the chapter's bar, not at the window's top) and ends when the
 * track has carried it to its foot, so the progress is measured against those
 * rather than the viewport: measured against the viewport, the first stretch
 * of scroll moved nothing.
 */
function pinOf(track: HTMLElement, viewport: number): { offset: number; room: number } {
  const pin = track.firstElementChild;
  if (!(pin instanceof HTMLElement)) return { offset: 0, room: viewport };
  const offset = parseFloat(window.getComputedStyle(pin).top) || 0;
  return { offset, room: pin.offsetHeight || viewport };
}

/**
 * Drive a show's beats.
 *
 * @param beatCount - How many beats the show has. At least one.
 * @param holds - Per-beat rest, as a multiple of `--dur-tell`. Missing entries
 *   rest two beats; a timed show never reads the last beat's entry.
 */
export function useShowPlayer(
  beatCount: number,
  holds: ReadonlyArray<number | undefined>,
): ShowPlayer {
  const reduced = useReducedMotion();
  const last = Math.max(0, beatCount - 1);
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const [track, setTrack] = useState<HTMLElement | null>(null);
  // Whether the stylesheet has made this track scrubbable, read once when the
  // track mounts. Whether it actually scrubs also needs motion (`plays`).
  const [scrubbable, setScrubbable] = useState(false);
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
  const trackRef = useCallback((node: HTMLElement | null) => {
    setTrack(node);
    setScrubbable(
      node !== null &&
        window.getComputedStyle(node).getPropertyValue('--guide-scrub').trim() === '1',
    );
  }, []);

  const plays =
    !reduced && motionAvailable() && typeof IntersectionObserver === 'function' && last > 0;

  const scrubbing = plays && scrubbable;

  // Before paint, so the track takes its height before the first frame shows.
  useLayoutEffect(() => {
    track?.toggleAttribute('data-scrubbing', scrubbing);
  }, [track, scrubbing]);

  // Timers outlive any one effect run: a re-render that re-runs the effect
  // (the OS preference flipping, say) must not cancel a show in progress.
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  useEffect(() => {
    if (scrubbing || started.current) return;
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
        at += (holdsRef.current[target - 1] ?? DEFAULT_HOLD) * tell;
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
  }, [stage, plays, last, scrubbing]);

  useScrollProgress(
    track,
    ({ rect, viewport }) => {
      if (!track) return;
      const { offset, room } = pinOf(track, viewport);
      const progress = trackProgress(rect.top - offset, rect.height, room);
      track.style.setProperty('--guide-show-p', progress.toFixed(4));
      const next = beatAt(progress, beatWeights(beatCount, holdsRef.current));
      setBeat(next);
      setState(progress <= 0 ? 'waiting' : next === last ? 'done' : 'playing');
    },
    scrubbing,
  );

  const seek = useCallback(
    (target: number) => {
      if (!scrubbing || !track) return;
      const rect = track.getBoundingClientRect();
      const viewport = window.innerHeight || document.documentElement.clientHeight;
      const { offset, room } = pinOf(track, viewport);
      const travel = Math.max(0, rect.height - room);
      const at = beatStart(target, beatWeights(beatCount, holdsRef.current));
      // A pixel into the beat, so rounding never lands on the one before it.
      const top = window.scrollY + rect.top - offset + travel * at + (target > 0 ? 2 : 0);
      window.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
    },
    [scrubbing, track, beatCount, reduced],
  );

  return { beat, state, ref, trackRef, scrubbing, seek };
}
