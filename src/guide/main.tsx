/**
 * @module guide/main
 * @description User guide entry point: mounts {@link GuideApp} into `#root`.
 *
 * A second extension page beside the side panel, reached through
 * `chrome.runtime.getURL` (see `shared/guide.ts`) and never declared in the
 * manifest. Nothing under `src/guide` touches `chrome`; an ESLint override
 * enforces it (`docs/guide.md`).
 */
import React from 'react';
import ReactDOM from 'react-dom/client';
import GuideApp from './GuideApp';
import ErrorBoundary from '../sidepanel/components/ErrorBoundary';
import './guide.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <GuideApp />
    </ErrorBoundary>
  </React.StrictMode>,
);
