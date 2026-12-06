/**
 * @module guide/useHashRoute
 * @description The guide's router. `location.hash` names the current chapter.
 *
 * @remarks
 * - No router dependency. The hash is read on mount and on every `hashchange`, so the
 *   browser's back and forward buttons page through chapters, and a pasted `#/rules` opens
 *   Rules.
 * - Navigation is `location.hash = ...`, which is what the rail's plain anchors already do.
 *
 * @see docs/guide.md
 */
import { useCallback, useEffect, useState } from 'react';
import { type ChapterId, hashFor, parseHash } from './chapters';

/** The current chapter and a way to move. */
export interface HashRoute {
  chapter: ChapterId;
  navigate: (id: ChapterId) => void;
}

/** Reads the current chapter from the hash and returns `navigate` to change it. */
export function useHashRoute(): HashRoute {
  const [chapter, setChapter] = useState<ChapterId>(() => parseHash(window.location.hash));

  useEffect(() => {
    const onChange = () => setChapter(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const navigate = useCallback((id: ChapterId) => {
    window.location.hash = hashFor(id);
  }, []);

  return { chapter, navigate };
}
