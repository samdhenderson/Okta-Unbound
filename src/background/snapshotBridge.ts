/**
 * @module background/snapshotBridge
 * @description The seam where `shared/snapshot/snapshotSync` (which owns no transport and
 * touches no `chrome.*`) meets the background `ApiScheduler` and the side panel.
 *
 * @remarks
 * - Adapts {@link PageRequest} onto `scheduleRequest` at `low` priority, so a walk cannot starve
 *   a user-typed search.
 * - Holds one sync per origin, so a second caller joins the run rather than duplicating it.
 * - Broadcasts `snapshotUpdated` per page, so the panel paints mid-walk, and once per collection
 *   as each one settles.
 * - The background cannot fetch Okta itself. Every request exits through the content script in a
 *   live Okta tab, hence the required `tabId`.
 *
 * @see docs/architecture.md
 */

import type { ApiScheduler } from '../shared/scheduler/apiScheduler';
import { syncOrg, type PageRequest, type WalkOutcome } from '../shared/snapshot/snapshotSync';
import type { SnapshotCollection } from '../shared/snapshot/types';
import { ensureRateLimitThreshold } from './rateLimitThreshold';
import { createLogger } from '../shared/utils/logger';
import { oktaOriginOf } from '../shared/utils/oktaUrl';

const log = createLogger('SnapshotBridge');

/**
 * Broadcast telling the side panel a collection grew. Carries counts only, never rows,
 * which the panel reads back from IndexedDB itself.
 */
export interface SnapshotUpdatedMessage {
  action: 'snapshotUpdated';
  /** Org the rows belong to; the panel ignores broadcasts for another org. */
  origin: string;
  /** Which collection changed. */
  collection: SnapshotCollection;
  /** Rows written so far in this walk. */
  loaded: number;
  /** Whether the walk has finished. */
  complete: boolean;
}

/** In-flight sync per origin, so a second request joins rather than duplicates. */
const inFlight = new Map<string, { run: Promise<WalkOutcome[]>; force: boolean }>();

/**
 * Confirm the tab that will perform the fetches is on the org the rows will be
 * filed under. The content script fetches relative to its own page origin, not to
 * the caller's string, so a stale `origin` would file org B's groups under org A's
 * key.
 *
 * @returns `true` when the tab's live URL parses to exactly `origin`. A tab that
 * cannot be read fails closed.
 */
async function tabIsOnOrigin(origin: string, tabId: number): Promise<boolean> {
  try {
    const tab = await chrome.tabs.get(tabId);
    // Parsed through `shared/utils/oktaUrl`, never substring-matched. A non-Okta
    // host yields `null`, which no valid origin equals.
    return oktaOriginOf(tab?.url) === origin;
  } catch {
    return false;
  }
}

/** Announce a snapshot change to every extension context. */
function broadcast(message: SnapshotUpdatedMessage): void {
  chrome.runtime.sendMessage(message).catch(() => {
    // No listener (side panel closed) — expected for a background sync.
  });
}

/**
 * Build a scheduler-routed page transport bound to one Okta tab.
 *
 * @returns A {@link PageRequest} issuing `GET`s at `low` priority.
 * @remarks A rejected schedule becomes a `success: false` result rather than
 * throwing, so the walk records an incomplete page and keeps its resume cursor.
 * Both arms relay the response headers and `RequestResult.status`, so a
 * caller can tell a 401/403 from a 429 or a dropped connection; a rejected
 * schedule has no HTTP status and reports `status` absent.
 */
export function createSchedulerPageRequest(scheduler: ApiScheduler, tabId: number): PageRequest {
  return async (url, reason) => {
    try {
      const result = await scheduler.scheduleRequest(url, 'GET', undefined, tabId, 'low', reason);
      // `error` lives only on the failure arm of `RequestResult`, so narrow
      // before projecting into the walk's page shape. The failure arm's headers
      // have no reader in `snapshotSync` today but are relayed anyway: the
      // content script forwards only a five-key allow-list, so they cost
      // no metadata the success arm does not already carry.
      return result.success
        ? { success: true, data: result.data, headers: result.headers, status: result.status }
        : {
            success: false,
            data: result.data,
            headers: result.headers,
            error: result.error,
            status: result.status,
          };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Request failed' };
    }
  };
}

/**
 * Fill one org's snapshot, joining an existing run rather than duplicating it.
 *
 * @param now - Epoch millis; injected so the walk's mark stays testable.
 * @param force - Skip the cheap modes; what the Refresh button means.
 * @returns One {@link WalkOutcome} per collection.
 * @throws Error when `tabId` is not on `origin` (checked by `tabIsOnOrigin`). A
 * rejection rather than a no-op, so the caller is never told a walk succeeded.
 */
export async function syncSnapshot(
  scheduler: ApiScheduler,
  origin: string,
  tabId: number,
  now: number = Date.now(),
  force = false,
): Promise<WalkOutcome[]> {
  const existing = inFlight.get(origin);
  if (existing && (existing.force || !force)) {
    // Only join a run at least as thorough as the one asked for: a Refresh that
    // attached to a background delta would report a full walk it never got.
    log.debug('Joining an in-flight snapshot sync');
    return existing.run;
  }
  if (existing) {
    // A forced request arriving behind a cheap one: the cheap run cannot be
    // cancelled, so the full walk queues behind it rather than racing it over
    // the same pages.
    log.debug('Queueing a forced sync behind an in-flight one');
    await existing.run.catch(() => undefined);
  }

  if (!(await tabIsOnOrigin(origin, tabId))) {
    // Identifiers only — never the tab's URL, which carries the tenant identifier.
    log.warn('Refusing snapshot sync: tab is not on the requested origin', {
      code: 'snapshot_origin_mismatch',
      tabId,
    });
    throw new Error('The connected tab is no longer on this Okta org');
  }

  // Re-checked after the await: a second caller may have started a run for this
  // origin while `chrome.tabs.get` was in flight, and two concurrent full walks
  // of the same org would double its request cost for no extra data.
  const raced = inFlight.get(origin);
  if (raced && (raced.force || !force)) return raced.run;

  // Learn this org's cooldown threshold before the largest fan-out the extension
  // issues. Armed here rather than at the message router because two of the three
  // trigger routes (the tab-settle debounce and the alarm) never send a message.
  // A sync must not be failed by an optional refinement of the backoff policy,
  // and is not (the helper never rejects). Awaited, unlike the interactive
  // `scheduleApiRequest` path, which stays fire-and-forget: a
  // snapshot is a background walk with no user waiting, and its first fan-out is
  // the widest burst a cold org sees, so it must not dispatch on the default
  // threshold. It costs one low-priority probe per org per session (a 403 is
  // memoised) and the helper never rejects. The probe's dispatch is time-limited,
  // but its wait in the queue is not: behind a saturated queue the walk starts late.
  await ensureRateLimitThreshold(scheduler, tabId);

  // Re-checked once more: the probe awaited above is another window in which a
  // second caller may have registered a run for this origin.
  const racedAfterProbe = inFlight.get(origin);
  if (racedAfterProbe && (racedAfterProbe.force || !force)) return racedAfterProbe.run;

  const run = syncOrg({
    origin,
    now,
    force,
    request: createSchedulerPageRequest(scheduler, tabId),
    onPage: (collection, loaded) =>
      broadcast({ action: 'snapshotUpdated', origin, collection, loaded, complete: false }),
    // Per collection, as each settles: a reader of groups repaints with the
    // swept rows and the finished verdict when groups finish, not when the
    // app-group fan-out does.
    onCollectionSettled: (outcome) =>
      broadcast({
        action: 'snapshotUpdated',
        origin,
        collection: outcome.collection,
        loaded: outcome.written,
        complete: outcome.complete,
      }),
  })
    .then((outcomes) => {
      // Collections and counts only — never a group name or a response body.
      log.debug('Snapshot sync settled', {
        outcomes: outcomes.map((o) => ({
          collection: o.collection,
          mode: o.mode,
          complete: o.complete,
          written: o.written,
          swept: o.swept,
        })),
      });
      return outcomes;
    })
    .finally(() => {
      // In `finally`, not `then`: a rejection must not latch a dead promise and
      // block every later sync for this origin.
      inFlight.delete(origin);
    });

  inFlight.set(origin, { run, force });
  return run;
}
