/**
 * @module sidepanel/apiCatalog/endpoints/logs
 * @description `/api/v1/logs` — the only endpoint that answers *when*, *who*, and
 * *what changed*.
 *
 * Transcribed from `.claude/skills/okta-api/references/system-log.md`.
 * **A change to that reference updates this file in the same commit.**
 *
 * Three facts govern every call: the log retains **90 days** and no more, its
 * `limit` goes to 1000 where the rest of the API stops at 200, and its
 * `rel="next"` link **always exists** — polling is an intended use, so the
 * empty-page stop condition that protects every other walk would end this one a
 * page early.
 */
import type { CatalogEndpoint } from '../types';

const LOG_ENDPOINTS: readonly CatalogEndpoint[] = [
  {
    id: 'logs.list',
    path: '/api/v1/logs',
    method: 'GET',
    group: 'logs',
    summary: 'System Log events, newest first, within the last 90 days.',
    collection: true,
    keywords: ['audit', 'events', 'history', 'when', 'who'],
    paramOverrides: {
      limit: {
        defaultValue: '100',
        max: 1000,
        note: 'The log is the one place where large pages are both allowed and wanted.',
      },
      after: {
        note: 'The log always returns a rel="next" link, even on an empty page — that is how polling works here. Stop on an empty page rather than on a missing link.',
      },
    },
  },
] as const;

export default LOG_ENDPOINTS;
