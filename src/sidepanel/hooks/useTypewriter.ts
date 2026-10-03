/**
 * @module sidepanel/hooks/useTypewriter
 * @description Reveals a string one character at a time on a token-timed frame
 * clock, for the concierge's first-run greeting — the one place ADR-0012 lets
 * text type itself.
 *
 * The hook returns the visible slice; it renders nothing. The caller owns the
 * accessible half, and must do it this way so a screen reader hears the sentence
 * once rather than a character per frame:
 *
 * ```tsx
 * <p>
 *   <span className="sr-only">{text}</span>
 *   <span aria-hidden="true">{visible}{!done && <Caret />}</span>
 * </p>
 * ```
 *
 * Every path that should not animate — reduced motion, `[data-motion='off']`, no
 * stylesheet (jsdom), `start: false` turned `true` with motion off — lands on the
 * full string in the same render, so nothing is ever left half-typed.
 */
import { useCallback, useEffect, useState } from 'react';
import { useReducedMotion } from './useReducedMotion';
import { motionAvailable, readDurationMs } from '../theme/motion';

/** Options for {@link useTypewriter}. */
export interface UseTypewriterOptions {
  /**
   * Hold the reveal until this turns `true` — how a second line waits for the
   * first. While `false` nothing is visible. Defaults to `true`.
   */
  start?: boolean;
  /** The per-character step. A headline types slower than a sentence. */
  step?: '--stagger-word' | '--stagger-char';
}

/** What {@link useTypewriter} returns each render. */
export interface UseTypewriterResult {
  /** The characters revealed so far. */
  visible: string;
  /** `true` once the whole string is visible, by typing or by {@link skip}. */
  done: boolean;
  /** Reveal the rest at once — wired to Escape and a tap anywhere. */
  skip: () => void;
}

/**
 * Type `text` out at one character per `step` once `start` is true.
 *
 * A changed `text` restarts the reveal; an unchanged one never does, so a
 * re-render mid-sentence does not stutter.
 *
 * @param text - The full string. It is also what the caller announces.
 * @param options - See {@link UseTypewriterOptions}.
 * @returns See {@link UseTypewriterResult}.
 */
export function useTypewriter(
  text: string,
  { start = true, step = '--stagger-char' }: UseTypewriterOptions = {},
): UseTypewriterResult {
  const reduced = useReducedMotion();
  const animates = start && !reduced && motionAvailable();

  const [count, setCount] = useState(() => (animates ? 0 : start ? text.length : 0));
  const [seenText, setSeenText] = useState(text);
  // Keyed to the string it skipped, so a new string is never born skipped.
  const [skippedText, setSkippedText] = useState<string | null>(null);
  const skipped = skippedText === text;

  // A new string restarts; adjust during render so the old one never paints
  // against the new one's length.
  if (text !== seenText) {
    setSeenText(text);
    setCount(animates ? 0 : start ? text.length : 0);
  }
  // Motion off (or skipped) with the gate open: the whole string, this render.
  if ((!animates || skipped) && start && count !== text.length) {
    setCount(text.length);
  }

  useEffect(() => {
    if (!animates || skipped) return;
    const stepMs = readDurationMs(step);
    if (stepMs === null || stepMs <= 0) {
      setCount(text.length);
      return;
    }
    const begin = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const next = Math.min(text.length, Math.floor((now - begin) / stepMs));
      setCount(next);
      if (next < text.length) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // A skip re-runs this effect, and the cleanup is what stops a late frame
    // pulling the count back down.
    return () => cancelAnimationFrame(frame);
  }, [animates, skipped, step, text]);

  const skip = useCallback(() => setSkippedText(text), [text]);

  return { visible: text.slice(0, count), done: count >= text.length && start, skip };
}
