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
 *   and the return to the top happen inside the transition's update. Its look is in
 *   `guide.css`. With no transition API, or under reduced motion, the swap is immediate.
 *
 * @see docs/guide.md
 */
import { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { type ChapterId, hashFor, parseHash } from './chapters';
import { CHAPTER_LOADERS } from './chapters/index';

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

/** Frames a page transition will wait for the new chapter before giving up. */
const RENDER_WAIT_FRAMES = 30;

/**
 * Resolves once the chapter column holds a chapter rather than its fallback,
 * or after {@link RENDER_WAIT_FRAMES} frames, so a chapter that fails to load
 * never holds the transition.
 */
function chapterRendered(id: ChapterId): Promise<void> {
  return new Promise((resolve) => {
    let frames = 0;
    const check = () => {
      frames += 1;
      if (
        document.querySelector(`.guide-article[data-chapter="${id}"]`) ||
        frames >= RENDER_WAIT_FRAMES
      ) {
        resolve();
        return;
      }
      window.requestAnimationFrame(check);
    };
    check();
  });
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
      // Fetch first, so the new snapshot is the chapter rather than its
      // loading spinner. A failed fetch still swaps: the boundary reports it.
      void CHAPTER_LOADERS[next]()
        .catch(() => undefined)
        .then(() => {
          if (cancelled || parseHash(window.location.hash) !== next) return;
          // The new snapshot waits for the chapter itself: a `lazy` component
          // suspends once on its first render even with its chunk in hand, and
          // a snapshot taken then is the loading spinner.
          document.startViewTransition(async () => {
            flushSync(swap);
            await chapterRendered(next);
          });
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
