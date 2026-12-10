/**
 * @module sidepanel/hooks/useOktaApi/activityOperations
 * @description System Log reads for an Activity scope: an app's, user's or group's changes, a
 * user's sign-ins, an actor's actions, one request's or one session's events, inside a bounded
 * time window.
 *
 * @remarks
 * - A pane's read is a walk of up to {@link ACTIVITY_READ_PAGES} pages, declared with
 *   `coreApi.withPlan` so the activity bar shows it and can stop it. The opening read covers the
 *   window or stops at that cap, and each further press reads that many more.
 * - Read-only: one `makeApiRequest` per page, scheduled like every other read.
 * - The answer is typed (`read`, `forbidden`, `failed`) because a refused read and an empty one
 *   are different facts. A walk that read something says how it ended, a stop included, as a
 *   typed reason.
 * - Nothing here caches. Events live in the calling hook's memory and are discarded with the
 *   panel.
 * - Logging carries the scope kind and outcome only, never an id from a pivot, a name, or an
 *   event.
 *
 * @see docs/activity.md
 */
import type { CoreApi } from './core';
import { parseOktaList, systemLogEventSchema, type SystemLogEvent } from '@/shared/schemas/okta';
import { nextPageUrl } from '@/shared/utils/oktaPagination';
import { createLogger } from '@/shared/utils/logger';
import { refinedWalkEstimate } from '@/shared/scheduler/planEstimate';
import { wasCancelled } from '@/shared/scheduler/requestResult';
import { readFailureOf, readFailureOfStatus, type ReadFailure } from '@/shared/readFailure';
import { OperationCancelledError } from '@/shared/scheduler/cancellation';
import { ACTIVITY_READ_REASON, type ActivityScope } from '../../activity/activityScope';
import type {
  ActivityReadAttempt,
  ActivityWindow,
  LogQuery,
} from '../../activity/activityReadPlan';

export type { ActivityWindow, LogQuery };

const log = createLogger('useOktaApi');

/** Okta's refusal status: the admin role may not read this. */
const HTTP_FORBIDDEN = 403;

/** Okta's answer to a filter it will not parse: an operator or field it refuses. */
const HTTP_BAD_REQUEST = 400;

/** Page size for an activity read: the System Log's own maximum. */
export const SYSTEM_LOG_PAGE_SIZE = 1000;

/** The answers a read can give. */
export type ActivityReadOutcome<T> =
  | { outcome: 'read'; value: T }
  /** HTTP 403: the signed-in admin role may not read the System Log. */
  | { outcome: 'forbidden' }
  /** HTTP 400: Okta refused the filter itself, so the caller may retry without a clause. */
  | { outcome: 'rejected' }
  /**
   * Anything else: an unsafe id, a rate limit, a server or transport failure.
   * `failure` is the reason, derived from the status or error type; absent only
   * where no evidence reached the read.
   */
  | { outcome: 'failed'; failure?: ReadFailure };

/**
 * The pages one read takes: the opening read of a pane (3,000 events, unless
 * the window ends first), and each *Read 3 more pages* after it.
 */
export const ACTIVITY_READ_PAGES = 3;

/**
 * How a walk ended:
 * - `end`: the window was read to its start; nothing older exists in it.
 * - `cap`: it read its pages; older events remain.
 * - `cancelled`: it was stopped from the activity bar.
 * - `failed`: a page after the first failed to read.
 * - `paused`: the pane left the screen, or a newer read replaced this one,
 *   between two pages.
 */
export type ActivityReadEnd = 'end' | 'cap' | 'cancelled' | 'failed' | 'paused';

/** What a walk answers: how it went, or why it read nothing. */
export type ActivityWalkOutcome =
  ActivityReadOutcome<ActivityReadResult> | { outcome: 'cancelled' };

/** One walk of a scope's events. */
export interface ActivityReadRequest {
  scope: ActivityScope;
  window: ActivityWindow;
  /**
   * The `next` of the last page read, to read on from there; `null` reads the
   * window's newest page through {@link ActivityReadRequest.attempts}.
   */
  cursor: string | null;
  /**
   * The filters to try for the first page, in order (`activityReadAttempts`):
   * a 400 moves to the next. A cursor carries its own filter, so these are
   * ignored when reading on.
   */
  attempts: readonly ActivityReadAttempt[];
  /** The most pages to read. */
  maxPages: number;
  /** Asked before each page after the first: `false` pauses the walk there. */
  proceed?: () => boolean;
  /**
   * Called as each page lands, with how many pages this walk has read and the
   * rung that answered its first page (`null` when reading on from a cursor).
   */
  onPage?: (page: ActivityPage, pages: number, answered: ActivityReadAttempt | null) => void;
}

/** How a walk that read went. */
export interface ActivityReadResult {
  /** The rung that answered the first page; `null` when reading on from a cursor. */
  answered: ActivityReadAttempt | null;
  /** Pages read by this walk. */
  pages: number;
  /** Where to read on from; `null` once the window is read to its start. */
  next: string | null;
  end: ActivityReadEnd;
}

/** One page of activity. */
export interface ActivityPage {
  /** The validated events on this page, newest first. */
  events: SystemLogEvent[];
  /** The next page's origin-relative URL, or `null` once the window is exhausted. */
  next: string | null;
}

/** One query's answer. */
export interface LogQueryAnswer {
  key: string;
  answer: ActivityReadOutcome<ActivityPage>;
}

/**
 * The URL of a query's single page.
 *
 * @param query - The query.
 */
function queryUrl(query: LogQuery): string {
  const limit = Math.max(1, Math.min(SYSTEM_LOG_PAGE_SIZE, Math.floor(query.limit)));
  return (
    `/api/v1/logs?since=${encodeURIComponent(query.window.since)}` +
    `&until=${encodeURIComponent(query.window.until)}` +
    `&filter=${encodeURIComponent(query.filter)}` +
    `&sortOrder=DESCENDING&limit=${limit}`
  );
}

/**
 * The URL of a scope's first page.
 *
 * @param filter - The scope's built filter.
 * @param window - The bounded window.
 */
function firstPageUrl(filter: string, window: ActivityWindow): string {
  return (
    `/api/v1/logs?since=${encodeURIComponent(window.since)}` +
    `&until=${encodeURIComponent(window.until)}` +
    `&filter=${encodeURIComponent(filter)}` +
    `&sortOrder=DESCENDING&limit=${SYSTEM_LOG_PAGE_SIZE}`
  );
}

/**
 * Build the Activity reads bound to a {@link CoreApi}.
 *
 * @param coreApi - The scheduler-backed request client.
 */
export function createActivityOperations(coreApi: CoreApi) {
  /**
   * Read one page by URL and validate it. Never throws.
   *
   * @param read - The scheduler reason and the label logged (never an id).
   * @param url - The page's origin-relative URL.
   * @param planId - The declared plan this page belongs to, if any.
   * @returns The page, or why there is none.
   */
  const readPage = async (
    read: { reason: string; kind: string },
    url: string,
    planId?: string,
  ): Promise<ActivityReadOutcome<ActivityPage> | { outcome: 'cancelled' }> => {
    try {
      const response = await coreApi.makeApiRequest(url, {
        method: 'GET',
        priority: 'normal',
        reason: read.reason,
        // The filter carries user, group, app, request and session ids, which the
        // request log's redaction cannot see through URL encoding: withhold it.
        logQuery: false,
        ...(planId ? { planId } : {}),
      });
      if (!response.success) {
        if (wasCancelled(response)) return { outcome: 'cancelled' };
        const outcome =
          response.status === HTTP_FORBIDDEN
            ? 'forbidden'
            : response.status === HTTP_BAD_REQUEST
              ? 'rejected'
              : 'failed';
        const failure = readFailureOfStatus(response.status);
        log.error('activity read failed', {
          code: outcome,
          scope: read.kind,
          status: response.status,
        });
        return outcome === 'failed' ? { outcome, failure } : { outcome };
      }
      const rawSize = Array.isArray(response.data) ? response.data.length : 0;
      const events = parseOktaList(systemLogEventSchema, response.data, 'GET /api/v1/logs');
      return {
        outcome: 'read',
        value: { events, next: nextPageUrl(url, response.headers?.link, rawSize) },
      };
    } catch (error) {
      if (error instanceof OperationCancelledError) return { outcome: 'cancelled' };
      log.error('activity read failed', { code: 'failed', scope: read.kind });
      return { outcome: 'failed', failure: readFailureOf(error) };
    }
  };

  /** A filter Okta refused down to the last rung: a 400 no retry changes. */
  const refused = {
    outcome: 'failed' as const,
    failure: readFailureOfStatus(HTTP_BAD_REQUEST),
  };

  /** The reason and log label for a scope's reads. */
  const scopeRead = (scope: ActivityScope) => ({
    reason: ACTIVITY_READ_REASON[scope.by],
    kind: scope.by,
  });

  /**
   * Read a scope's events, newest first, page after page, as one declared,
   * stoppable walk of at most `maxPages` pages. Bounded (`since` and `until`), so
   * paging ends when the window does: the log's polling mode, where `next`
   * never ends, is never used.
   *
   * The first page walks down `attempts` on a 400 (Okta refusing a clause) and
   * reports the rung that answered. The walk stops at the window's start, the
   * cap, a stop from the activity bar, a page that fails, or a `proceed` that
   * says no; the pages read before a stop are kept (each was handed to
   * `onPage`) and `next` says where it stopped.
   *
   * @param request - See {@link ActivityReadRequest}.
   * @returns How the walk went, or why it read nothing: `forbidden` or
   *   `failed` on the first page, or `cancelled` when stopped before one landed.
   */
  const readActivity = async ({
    scope,
    window,
    cursor,
    attempts,
    maxPages,
    proceed = () => true,
    onPage,
  }: ActivityReadRequest): Promise<ActivityWalkOutcome> => {
    if (cursor === null && attempts.length === 0) {
      log.error('readActivity refused an unsafe id', { code: 'bad_id', scope: scope.by });
      return { outcome: 'failed' };
    }
    const endpoint = '/api/v1/logs';
    const read = scopeRead(scope);
    coreApi.resetCancellation();
    return coreApi.withPlan(
      'Read the System Log',
      [{ endpoint, method: 'GET', estimate: refinedWalkEstimate(0, true) }],
      async (plan) => {
        const stopped = () => {
          try {
            coreApi.checkCancelled();
            return false;
          } catch {
            return true;
          }
        };
        let answered: ActivityReadAttempt | null = null;
        let next: string | null = cursor;
        let pages = 0;
        if (next === null) {
          // The first page: down the ladder while Okta refuses a clause.
          let first: Awaited<ReturnType<typeof readPage>> = { outcome: 'failed' };
          for (const attempt of attempts) {
            if (stopped()) return { outcome: 'cancelled' as const };
            first = await readPage(read, firstPageUrl(attempt.filter, window), plan.planId);
            answered = attempt;
            if (first.outcome !== 'rejected') break;
          }
          if (first.outcome !== 'read') {
            return first.outcome === 'rejected' ? refused : first;
          }
          pages = 1;
          next = first.value.next;
          onPage?.(first.value, pages, answered);
          plan.refine(endpoint, refinedWalkEstimate(pages, next !== null && pages < maxPages));
        }
        let end: ActivityReadEnd = 'end';
        while (next !== null) {
          if (pages >= maxPages) {
            end = 'cap';
            break;
          }
          if (stopped()) {
            end = 'cancelled';
            break;
          }
          if (pages > 0 && !proceed()) {
            end = 'paused';
            break;
          }
          const page = await readPage(read, next, plan.planId);
          if (page.outcome === 'cancelled') {
            end = 'cancelled';
            break;
          }
          if (page.outcome !== 'read') {
            if (pages === 0) return page.outcome === 'rejected' ? refused : page;
            end = 'failed';
            break;
          }
          pages += 1;
          next = page.value.next;
          onPage?.(page.value, pages, answered);
          plan.refine(endpoint, refinedWalkEstimate(pages, next !== null && pages < maxPages));
        }
        if (pages === 0) return { outcome: 'cancelled' as const };
        return { outcome: 'read' as const, value: { answered, pages, next, end } };
      },
    );
  };

  /**
   * Ask several small questions as one declared, cancellable operation: one
   * request each, through `coreApi.runOperation`. Each answer is read, forbidden,
   * rejected or failed on its own, and every query gets an answer.
   *
   * @param name - The operation's label in the activity bar.
   * @param queries - The questions.
   * @returns One answer per query, in order.
   */
  const readLogQueries = async (name: string, queries: LogQuery[]): Promise<LogQueryAnswer[]> => {
    if (queries.length === 0) return [];
    coreApi.resetCancellation();
    const outcome = await coreApi.runOperation(
      name,
      queries,
      async (query, _index, planId): Promise<ActivityReadOutcome<ActivityPage>> => {
        const answer = await readPage(
          { reason: query.reason, kind: query.key },
          queryUrl(query),
          planId,
        );
        // A stopped query is unanswered: the caller states it as not read.
        return answer.outcome === 'cancelled' ? { outcome: 'failed' } : answer;
      },
      { plan: { endpoint: '/api/v1/logs', method: 'GET' } },
    );
    return outcome.results.map((result) => ({
      key: result.item.key,
      answer:
        result.status === 'fulfilled' && result.value
          ? result.value
          : { outcome: 'failed' as const },
    }));
  };

  return { readActivity, readLogQueries };
}
