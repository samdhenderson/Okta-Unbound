/**
 * @module guide/shell/GuideShell
 * @description The page: the dock beside the chapter, and the chapter in one column wide enough
 * for a show, under the chapter's own bar.
 *
 * @remarks
 * - The dock (`Dock`) is the contents, chapters only. Wide, it is a white sidebar the full
 *   height of the window, flush to the left edge and closed by one rule. Narrow, it is a strip
 *   along the bottom edge.
 * - The current chapter's sections are in `LocalNav`, sticky at the top of the reading column.
 *   It publishes the height everything pinned below it sits under (`--guide-top`).
 * - `data-guide-arrival` tells the chapter whether it is the first one shown or a change. On
 *   the welcome chapter's first paint the dock holds until the reader scrolls, then forms out
 *   of the overture's rail. The local bar waits for the same moment (`guide.css`).
 * - `guide-main` is the hook the stylesheet needs to give the column back the room the
 *   floating strip takes, including the handset's bottom inset, which a utility cannot
 *   express.
 *
 * @see docs/guide.md
 */
import React, { useState } from 'react';
import { type ChapterId } from '../chapters';
import Dock from './Dock';
import LocalNav from './LocalNav';
import { useKeepPlace } from './useKeepPlace';
import { SceneRegistryProvider } from './sceneRegistry';

export interface GuideShellProps {
  chapter: ChapterId;
  children: React.ReactNode;
}

/**
 * The skip link moves focus rather than following its hash: the hash names the
 * chapter, and following it would read as a route.
 */
function skipToChapter(event: React.MouseEvent<globalThis.HTMLAnchorElement>) {
  event.preventDefault();
  document.getElementById('guide-chapter')?.focus();
}

const GuideShell: React.FC<GuideShellProps> = ({ chapter, children }) => {
  useKeepPlace();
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
        className="guide-page min-h-screen bg-canvas text-neutral-900"
        data-guide-arrival={arrival}
        data-guide-overture={overture || undefined}
      >
        <a href="#guide-chapter" className="guide-skip" onClick={skipToChapter}>
          Skip to the chapter
        </a>
        {chapter === 'welcome' ? null : (
          <header className="px-5 pt-5 text-sm text-neutral-600 sm:px-10 lg:hidden">
            <span className="font-semibold text-neutral-900">Unbound for Okta</span> user guide
          </header>
        )}
        <div className="lg:flex lg:items-start">
          <div className="lg:sticky lg:top-0 lg:h-screen lg:w-72 lg:shrink-0">
            <Dock chapter={chapter} formsOnScroll={overture} />
          </div>
          <main className="guide-main min-w-0 px-5 pb-28 sm:px-10 lg:flex-1 lg:px-12 lg:pb-0">
            <LocalNav chapter={chapter} />
            <div id="guide-chapter" tabIndex={-1} className="guide-column mx-auto outline-none">
              {children}
            </div>
          </main>
        </div>
      </div>
    </SceneRegistryProvider>
  );
};

export default GuideShell;
