/**
 * @module guide/GuideApp
 * @description The guide's root. Reads the hash and renders that chapter in the shell.
 *
 * @remarks
 * - Changing chapter scrolls the page to the top, since a reader who clicks "Next" at the
 *   bottom of a chapter expects to start the next one at its top. `useHashRoute` does that
 *   inside the chapter change, and the effect here covers the first paint.
 * - Every chapter's chunk is fetched while the browser is idle after the first paint
 *   (`preloadChapters`), so a chapter change does not wait on the network.
 * - The page scrolls natively. Nothing here takes the wheel, the touchpad or the keys: the
 *   guide's motion follows the scroll (`shell/useScrollProgress`) and never drives it.
 *
 * @see docs/guide.md
 */
import React, { Suspense, useEffect, useRef } from 'react';
import { chapterById } from './chapters';
import { CHAPTER_COMPONENTS, preloadChapters } from './chapters/index';
import GuideShell from './shell/GuideShell';
import { useHashRoute } from './useHashRoute';
import LoadingSpinner from '../sidepanel/components/shared/LoadingSpinner';

const GuideApp: React.FC = () => {
  const { chapter } = useHashRoute();
  const Chapter = CHAPTER_COMPONENTS[chapter];

  useEffect(() => {
    preloadChapters();
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [chapter]);

  // A chapter change is a new page to a reader who cannot see it: name it in
  // the title, and move focus to the chapter rather than leaving it on a link
  // that no longer exists. Not on first paint, where focus belongs to the
  // browser.
  const arrived = useRef(false);
  useEffect(() => {
    document.title = `${chapterById(chapter).title} · Unbound for Okta User Guide`;
    if (!arrived.current) {
      arrived.current = true;
      return;
    }
    document.getElementById('guide-chapter')?.focus({ preventScroll: true });
  }, [chapter]);

  return (
    <GuideShell chapter={chapter}>
      <Suspense
        fallback={
          <div className="flex justify-center py-16">
            <LoadingSpinner size="lg" />
          </div>
        }
      >
        <Chapter key={chapter} />
      </Suspense>
    </GuideShell>
  );
};

export default GuideApp;
