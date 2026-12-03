/**
 * @module sidepanel/components/panelTop/usePanelTopIntro
 * @description The first-run intro's clock: the panel top's first-run show, the
 * one decorative motion ADR-0012 licenses (Home's greeting was retired in its
 * 2026-11-28 amendment, so the intro is the whole show).
 *
 * The phases run `pre → spread → gather → absorb → reveal → done` on
 * {@link INTRO_SCHEDULE}. The hook only says which phase it is; every
 * transition between phases is CSS keyed on `data-intro`, timed by the motion
 * tokens (`.intro-strip`, `.intro-reveal` in `tailwind.css`). The schedule is a
 * set of timers, not transitions, so it is written here as named offsets — the
 * same licence `TRAFFIC_HOLD_MS` takes.
 *
 * It plays only when the show has not played (`useFirstRun`'s intro flag:
 * one flag for the whole show), and only with motion on. Reduced motion,
 * `[data-motion='off']` or no stylesheet lands on `done` in the same render.
 * Escape, or {@link PanelTopIntro.skip} from a tap on the chrome, finishes it
 * at once. {@link PanelTopIntro.replay} plays it again — the "Replay the
 * welcome" command.
 *
 * While the flag is unread the intro holds at `pre` rather than guessing: the
 * chrome's row stays hidden for that window, and snaps in if the answer is
 * "played" (the hidden and resting states carry no transition).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { motionAvailable } from '../../theme/motion';
import type { PanelTopIntroPhase } from './usePanelTopMark';

/**
 * When each phase begins, in ms from the start — the handoff's "First-run
 * intro" table. Timers, not transitions: what moves inside each phase is CSS.
 */
export const INTRO_SCHEDULE: ReadonlyArray<{ at: number; phase: PanelTopIntroPhase }> = [
  { at: 80, phase: 'spread' },
  { at: 1900, phase: 'gather' },
  { at: 2450, phase: 'absorb' },
  { at: 2900, phase: 'reveal' },
  { at: 3500, phase: 'done' },
];

/** Options for {@link usePanelTopIntro}. */
export interface UsePanelTopIntroOptions {
  /**
   * Whether the first-run show is still to play: `true` plays the intro,
   * `false` rests at `done`, `null` while the flag is unread.
   */
  pending: boolean | null;
}

/** What {@link usePanelTopIntro} returns. */
export interface PanelTopIntro {
  /** The phase on screen. `done` once it has played, been skipped, or will not play. */
  phase: PanelTopIntroPhase;
  /** Finish the intro at once — Escape, or a tap on the chrome. */
  skip: () => void;
  /** Play the intro again from the start — "Replay the welcome". */
  replay: () => void;
}

/**
 * Run the first-run intro's phase clock.
 *
 * @param options - See {@link UsePanelTopIntroOptions}.
 * @returns See {@link PanelTopIntro}.
 */
export function usePanelTopIntro({ pending }: UsePanelTopIntroOptions): PanelTopIntro {
  const reduced = useReducedMotion();
  const animates = !reduced && motionAvailable();
  // `auto` until the clock or a verb has spoken: the phase is then derived from
  // `pending`, so an unread flag never commits to an answer.
  const [state, setState] = useState<PanelTopIntroPhase | 'auto'>('auto');
  const timers = useRef<number[]>([]);

  const clear = useCallback(() => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
  }, []);

  const schedule = useCallback(() => {
    clear();
    timers.current = INTRO_SCHEDULE.map(({ at, phase }) =>
      window.setTimeout(() => setState(phase), at),
    );
  }, [clear]);

  // The first-run start. Only timers are set here; the phase moves in their
  // callbacks. A show marked played before the first phase lands cancels it.
  useEffect(() => {
    if (state !== 'auto' || !animates) return;
    if (pending === true) schedule();
    else if (pending === false) clear();
  }, [state, pending, animates, schedule, clear]);

  // Unmount only: a phase change must not cancel the phases still to come.
  useEffect(() => clear, [clear]);

  const skip = useCallback(() => {
    clear();
    setState('done');
  }, [clear]);

  const replay = useCallback(() => {
    if (!animates) {
      skip();
      return;
    }
    setState('pre');
    schedule();
  }, [animates, schedule, skip]);

  let phase: PanelTopIntroPhase;
  if (!animates) phase = 'done';
  else if (state === 'auto') phase = pending === false ? 'done' : 'pre';
  else phase = state;

  const playing = phase !== 'done';
  useEffect(() => {
    if (!playing) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      // A modal that handled this Escape keeps it.
      if (event.key === 'Escape' && !event.defaultPrevented) skip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playing, skip]);

  return { phase, skip, replay };
}
