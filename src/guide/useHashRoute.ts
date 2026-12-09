/**
 * @module guide/useHashRoute
 * @description The guide's router. `location.hash` names the current chapter.
 *
 * @remarks
 * - No router dependency. The hash is read on mount and on every `hashchange`, so the
 *   browser's back and forward buttons page through chapters, and a pasted `#/rules` opens
 *   Rules.
 * - Navigation is `location.hash = ...`, which is what the rail's plain anchors already do.
 * - A chapter change is a page transition where the browser has one
 *   (`document.startViewTransition`). The next chapter's chunk is fetched first, then the swap
 *   and the return to the top happen synchronously inside the transition's update. Its look is in
 *   `guide.css`. With no transition API, or under reduced motion, the swap is immediate.
 *
 * @see docs/guide.md
 */
import { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { type ChapterId, hashFor, parseHash } from './chapters';
import { loadChapter } from './chapters/index';

/** The current chapter and a way to move. */
export interface HashRoute {
  chapter: ChapterId;
  navigate: (id: ChapterId) => void;
}

/** Whether a chapter change may animate: the API exists and motion is welcome. */
function canTransition(): boolean {
  if (typeof document.startViewTransition !== 'function') return false;
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Reads the current chapter from the hash and returns `navigate` to change it. */
export function useHashRoute(): HashRoute {
  const [chapter, setChapter] = useState<ChapterId>(() => parseHash(window.location.hash));

  useEffect(() => {
    let cancelled = false;
    const onChange = () => {
      const next = parseHash(window.location.hash);
      const swap = () => {
        setChapter(next);
        window.scrollTo({ top: 0, behavior: 'instant' });
      };
      if (!canTransition()) {
        swap();
        return;
      }
      // Fetch first, so the swap renders the chapter itself rather than
      // suspending into its spinner (`chapters/index`). The update is synchronous on
      // purpose: the browser pauses animation frames until it returns, so
      // waiting on one there stalls the page until the transition times out.
      // A failed fetch still swaps: the boundary reports it.
      void loadChapter(next)
        .catch(() => undefined)
        .then(() => {
          if (cancelled || parseHash(window.location.hash) !== next) return;
          document.startViewTransition(() => flushSync(swap));
        });
    };
    window.addEventListener('hashchange', onChange);
    return () => {
      cancelled = true;
      window.removeEventListener('hashchange', onChange);
    };
  }, []);

  const navigate = useCallback((id: ChapterId) => {
    window.location.hash = hashFor(id);
  }, []);

  return { chapter, navigate };
}
