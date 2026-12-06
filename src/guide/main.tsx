/**
 * @module guide/main
 * @description User guide entry point: mounts {@link GuideApp} into `#root`.
 *
 * @remarks
 * - The guide is a second extension page beside the side panel. It is reached through
 *   `chrome.runtime.getURL` (see `shared/guide.ts`) and is never declared in the manifest.
 * - Nothing under `src/guide` touches `chrome`. An ESLint override enforces it.
 *
 * @see docs/guide.md
 */
import React from 'react';
import ReactDOM from 'react-dom/client';
import GuideApp from './GuideApp';
import ErrorBoundary from '../sidepanel/components/ErrorBoundary';
// Imported here, not linked from `index.html`: a `<link>` reaching out of the hosted
// build's root (`src/guide`) is not served by the dev server. Theme first.
import '../sidepanel/tailwind.css';
import './guide.css';

// Marks the page, as opposed to a story: `guide.css` ties entrances to the reader's
// scroll only here, since a story's frame is never scrolled.
document.documentElement.setAttribute('data-guide-page', '');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary reloadLabel="Reload page">
      <GuideApp />
    </ErrorBoundary>
  </React.StrictMode>,
);
