/**
 * @module guide/shell/GuideShell
 * @description The page: the dock beside the chapter, the chapter in one
 * column wide enough for a show.
 *
 * The dock (`Dock`) is the contents and follows the scroll through the
 * scene registry this shell provides. Wide, it is a white sidebar the full
 * height of the window, flush to the left edge and closed by one rule, the
 * shape the Okta admin console's own nav has; narrow, a strip along the
 * bottom edge with a slim line at the top naming the guide.
 *
 * Motion: `data-guide-arrival` tells the chapter whether it is the first one
 * shown or a change, and on the welcome chapter's first paint the dock holds
 * until the reader scrolls, then forms out of the overture's rail.
 *
 * `guide-main` is the hook the stylesheet needs to give the column back the room
 * the floating strip takes, including the handset's bottom inset, which a utility
 * cannot express.
 */
import React, { useState } from 'react';
import { type ChapterId } from '../chapters';
import Dock from './Dock';
import { SceneRegistryProvider } from './sceneRegistry';

export interface GuideShellProps {
  chapter: ChapterId;
  children: React.ReactNode;
}

const GuideShell: React.FC<GuideShellProps> = ({ chapter, children }) => {
  // The first chapter shown waits for the dock; every later one arrives at
  // once, including a return to the chapter the page opened on.
  const [arrival, setArrival] = useState<'first' | 'change'>('first');
  const [shown, setShown] = useState(chapter);
  if (chapter !== shown) {
    setShown(chapter);
    setArrival('change');
  }
  const overture = arrival === 'first' && chapter === 'welcome';

  return (
    <SceneRegistryProvider>
      <div
        className="min-h-screen bg-canvas text-neutral-900"
        data-guide-arrival={arrival}
        data-guide-overture={overture || undefined}
      >
        <p className="px-6 pt-5 text-sm text-neutral-600 lg:hidden">
          <span className="font-semibold text-neutral-900">Unbound for Okta</span> user guide
        </p>
        <div className="lg:flex lg:items-start">
          <div className="lg:sticky lg:top-0 lg:h-screen lg:w-72 lg:shrink-0">
            <Dock chapter={chapter} formsOnScroll={overture} />
          </div>
          <main className="guide-main min-w-0 px-6 pt-4 pb-28 sm:px-10 lg:flex-1 lg:px-12 lg:py-0">
            <div className="lg:mx-auto lg:max-w-5xl">{children}</div>
          </main>
        </div>
      </div>
    </SceneRegistryProvider>
  );
};

export default GuideShell;
