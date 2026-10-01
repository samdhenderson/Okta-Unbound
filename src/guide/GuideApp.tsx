/**
 * @module guide/GuideApp
 * @description The guide's root: reads the hash, renders that chapter in the shell.
 *
 * Changing chapter scrolls the page to the top, since a reader who clicked
 * "Next" at the bottom of one chapter expects to start at the top of the next.
 *
 * It is also where the section stepping is installed, because it is the one place
 * that sees every chapter and already owns the scroll on a chapter change, which
 * is the moment the stepping's gesture lock has to be cleared.
 */
import React, { Suspense, useEffect } from 'react';
import { CHAPTER_COMPONENTS } from './chapters/index';
import GuideShell from './shell/GuideShell';
import { useSectionStepping } from './shell/useSectionStepping';
import { useHashRoute } from './useHashRoute';
import LoadingSpinner from '../sidepanel/components/shared/LoadingSpinner';

const GuideApp: React.FC = () => {
  const { chapter } = useHashRoute();
  const Chapter = CHAPTER_COMPONENTS[chapter];

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [chapter]);

  useSectionStepping(chapter);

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
