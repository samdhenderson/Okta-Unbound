/**
 * @module sidepanel/components/rules/builder/preview/usePreviewAppsRead
 * @description The impact panel's quoted read of every app assigned to each
 * target group: `GET /api/v1/groups/{id}/apps?limit=200`, one Link-header walk per
 * group, all inside one `coreApi.runOperation` (a leg per group, with the activity
 * bar's Cancel).
 *
 * **Never reads unasked.** The snapshot's Group Push list is the free answer; this
 * runs only when the reader presses the offer, and only while the rung is active.
 * The offer's quote names one app-assignment walk per group not yet read.
 *
 * **A group's list is held only when whole.** A group whose walk failed, was
 * cancelled, or dropped a row that failed validation is left unread (its Group
 * Push list stays the answer for it) and the offer returns, so a partial list is
 * never shown as the assigned apps. The offer reads "Retry" only while a group
 * still wanted has actually failed, tracked per group: adding a group the read
 * never tried does not turn the offer into a retry. Each row is validated with
 * `oktaAppListItemSchema` at the boundary and reduced to id and label.
 *
 * Held in React state only, per org, never persisted; logs carry codes and counts.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { oktaAppListItemSchema } from '../../../../../shared/schemas/okta';
import { fetchAllPages, OKTA_PAGE_SIZE } from '../../../../../shared/utils/oktaPagination';
import { createLogger } from '../../../../../shared/utils/logger';
import { oktaIdKind } from '../../../../../shared/utils/oktaId';
import type { CoreApi } from '../../../../hooks/useOktaApi/core';
import type { VerbCost } from '../../../../selection/verbs/types';
import type { ImpactApp } from './impactModel';

const log = createLogger('usePreviewAppsRead');

/** The operation label, reused as every request's `reason`. */
const OPERATION = 'Read the apps assigned to the rule’s target groups';

/** The slice of `useOktaApi` the read uses: scheduler-routed, rate-limited, cancellable. */
export type AppsReadApi = Pick<CoreApi, 'makeApiRequest' | 'runOperation' | 'checkCancelled'>;

/** What the impact panel offers for the full app list. A code; the sentence is copy. */
export type AppsReadView =
  /** Nothing to offer: no target group, or no Okta tab. */
  | { readonly kind: 'none' }
  /** Ready: pressing the offer spends `quote`. `retry` is set when a wanted group's read already failed. */
  | { readonly kind: 'offer'; readonly quote: VerbCost; readonly retry: boolean }
  /** Reading. */
  | { readonly kind: 'running' }
  /** Every target group's list is read. */
  | { readonly kind: 'done' };

/** Options for {@link usePreviewAppsRead}. */
export interface UsePreviewAppsReadOptions {
  /** The scheduler-routed API, or `null` when no Okta tab is connected. */
  api: AppsReadApi | null;
  /** The groups the rule assigns into. */
  targetGroupIds: readonly string[];
  /** Whether the rung is on screen. Nothing is read while it is not. */
  isActive: boolean;
  /** The connected org. Everything held is scoped to it. */
  oktaOrigin: string | null;
}

/** Return shape of {@link usePreviewAppsRead}. */
export interface UsePreviewAppsReadResult {
  view: AppsReadView;
  /** Every app assigned each group whose list was read whole, by group id. */
  read: ReadonlyMap<string, readonly ImpactApp[]>;
  /** Spend the quote: read the groups not yet read. Resolves when it ends. */
  start: () => Promise<void>;
}

interface Held {
  readonly origin: string | null;
  readonly byGroup: ReadonlyMap<string, readonly ImpactApp[]>;
  /** Groups whose read was tried and did not come back whole, per org. */
  readonly failed: ReadonlySet<string>;
}

/**
 * Own the full app-assignment read for the open builder's target groups.
 *
 * @param options - See {@link UsePreviewAppsReadOptions}.
 */
export function usePreviewAppsRead({
  api,
  targetGroupIds,
  isActive,
  oktaOrigin,
}: UsePreviewAppsReadOptions): UsePreviewAppsReadResult {
  const [held, setHeld] = useState<Held>({
    origin: oktaOrigin,
    byGroup: new Map(),
    failed: new Set(),
  });
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);
  // Another org's lists never answer for this one: masked from the first render.
  const byGroup = useMemo(
    () => (held.origin === oktaOrigin ? held.byGroup : new Map<string, readonly ImpactApp[]>()),
    [held, oktaOrigin],
  );
  // Bumped to void a read in flight (inactive tab, org change, unmount).
  const runRef = useRef(0);
  const key = targetGroupIds.join(',');
  const wanted = useMemo(
    () => [...new Set(key ? key.split(',') : [])].filter((id) => oktaIdKind(id) === 'group'),
    [key],
  );
  const unread = useMemo(() => wanted.filter((id) => !byGroup.has(id)), [wanted, byGroup]);
  // The offer is a retry only when a group still wanted was tried and failed.
  const retry = useMemo(
    () => held.origin === oktaOrigin && unread.some((id) => held.failed.has(id)),
    [held, oktaOrigin, unread],
  );

  useEffect(() => {
    if (!isActive) runRef.current += 1;
  }, [isActive]);
  useEffect(
    () => () => {
      runRef.current += 1;
    },
    [oktaOrigin],
  );

  const start = useCallback(async () => {
    if (!api || !isActive || unread.length === 0 || runningRef.current) return;
    runningRef.current = true;
    const run = ++runRef.current;
    const live = () => runRef.current === run;
    const origin = oktaOrigin;
    const done = new Map<string, readonly ImpactApp[]>();
    const tried = [...unread];
    setRunning(true);
    try {
      await api.runOperation(
        OPERATION,
        tried,
        async (groupId, _index, planId) => {
          try {
            let raw = 0;
            const apps: ImpactApp[] = [];
            await fetchAllPages(
              async (url) => {
                if (!live()) throw new Error('cancelled');
                api.checkCancelled();
                const response = await api.makeApiRequest(url, { reason: OPERATION, planId });
                if (response.success && Array.isArray(response.data)) raw += response.data.length;
                return response;
              },
              `/api/v1/groups/${encodeURIComponent(groupId)}/apps?limit=${OKTA_PAGE_SIZE}`,
              {
                schema: oktaAppListItemSchema,
                context: 'GET /api/v1/groups/{id}/apps',
                accumulate: false,
                onPage: (rows) => {
                  for (const row of rows) {
                    const name = row.label || row.name;
                    apps.push(name ? { id: row.id, name } : { id: row.id });
                  }
                },
              },
            );
            // Whole only if every row validated; a dropped row would be a missing app.
            if (raw === apps.length) done.set(groupId, apps);
            else log.warn('Apps read dropped a row', { code: 'rows_dropped' });
          } catch {
            log.warn('Apps read for a target group did not finish', { code: 'group_failed' });
          }
        },
        { plan: { endpoint: '/api/v1/groups', method: 'GET' } },
      );
    } catch {
      log.warn('Apps read did not finish', { code: 'failed' });
    }
    runningRef.current = false;
    setRunning(false);
    // A run voided by an inactive rung, an org change or unmount commits nothing.
    if (!live()) return;
    setHeld((prev) => {
      const same = prev.origin === origin;
      const byGroup = new Map([...(same ? prev.byGroup : []), ...done]);
      const failed = new Set(same ? prev.failed : []);
      for (const id of tried) {
        if (done.has(id)) failed.delete(id);
        else failed.add(id);
      }
      return { origin, byGroup, failed };
    });
  }, [api, isActive, unread, oktaOrigin]);

  const view = useMemo((): AppsReadView => {
    if (!api || wanted.length === 0) return { kind: 'none' };
    if (running) return { kind: 'running' };
    if (unread.length === 0) return { kind: 'done' };
    return {
      kind: 'offer',
      quote: {
        requests: 0,
        walks: [{ count: unread.length, kind: 'app-assignment' }],
        writes: 0,
      },
      retry,
    };
  }, [api, wanted, running, unread, retry]);

  return { view, read: byGroup, start };
}
