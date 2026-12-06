/**
 * @module guide/GuideApp
 * @description The guide's root. Reads the hash and renders that chapter in the shell.
 *
 * @remarks
 * - Changing chapter scrolls the page to the top, since a reader who clicks "Next" at the
 *   bottom of a chapter expects to start the next one at its top.
 * - Section stepping is installed here because this is the one place that sees every
 *   chapter and owns the scroll on a chapter change. That is the moment the stepping's
 *   gesture lock has to be cleared.
 *
 * @see docs/guide.md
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
