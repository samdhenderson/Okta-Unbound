/**
 * @module sidepanel/components/entityActivity/appUse/useAppUse
 * @description The two reads behind an app's "has vs uses": one page of its
 * sign-ins for the window, and a walk of who it is assigned to. Both run only
 * when asked, both are held in memory only, and both start over when the
 * window changes.
 */
import { useCallback, useState } from 'react';
import type { ActivityWindow } from '../../../activity/activityWindow';
import { appSignInsQuery } from '../../../activity/activityReadPlan';
import { toAppUse, type Assignee, type PersonUse } from '../../../activity/digest/appUse';
import type { AppAssignee, AppReadOutcome } from '../../../hooks/useOktaApi/appDetailOperations';
import type { SystemLogEvent } from '../../../../shared/schemas/okta';
import type { ReadLogQueries } from '../useEntityActivity';

/** Where one read stands. */
export type ReadState<T> =
  | { kind: 'idle' }
  | { kind: 'reading' }
  | { kind: 'read'; value: T }
  | { kind: 'forbidden' }
  | { kind: 'failed' };

/** The sign-ins read: who used it, and how far back the page reached. */
export interface SignInsRead {
  uses: PersonUse[];
  events: SystemLogEvent[];
  /** The oldest moment the page covers, epoch ms: the window's start when it reached it. */
  from: number;
  /** Whether the page reached the window's start. */
  complete: boolean;
}

/** Options for {@link useAppUse}. */
export interface UseAppUseOptions {
  appId: string;
  window: ActivityWindow | null;
  readLogQueries?: ReadLogQueries;
  listAppAssignees?: (appId: string) => Promise<AppReadOutcome<AppAssignee[]>>;
}

/** What {@link useAppUse} exposes. */
export interface AppUse {
  signIns: ReadState<SignInsRead>;
  assignees: ReadState<Assignee[]>;
  /** Read the sign-ins; omitted when no Okta tab is connected. */
  readSignIns?: () => void;
  /** Read who it is assigned to; omitted when no Okta tab is connected. */
  readAssignees?: () => void;
}

/**
 * Hold one app's has-vs-uses reads.
 *
 * @param options - See {@link UseAppUseOptions}.
 */
export function useAppUse({
  appId,
  window,
  readLogQueries,
  listAppAssignees,
}: UseAppUseOptions): AppUse {
  const key = window ? `${appId}|${window.since}|${window.until}` : null;
  const [held, setHeld] = useState<{
    key: string | null;
    signIns: ReadState<SignInsRead>;
    assignees: ReadState<Assignee[]>;
  }>({ key, signIns: { kind: 'idle' }, assignees: { kind: 'idle' } });
  if (held.key !== key) setHeld({ key, signIns: { kind: 'idle' }, assignees: { kind: 'idle' } });
  const current =
    held.key === key
      ? held
      : { signIns: { kind: 'idle' as const }, assignees: { kind: 'idle' as const } };

  const update = useCallback(
    (forKey: string | null, patch: Partial<Pick<typeof held, 'signIns' | 'assignees'>>) =>
      setHeld((was) => (was.key === forKey ? { ...was, ...patch } : was)),
    [],
  );

  const readSignIns = useCallback(async () => {
    const query = window ? appSignInsQuery(appId, window) : null;
    if (!query || !readLogQueries || !window) return;
    update(key, { signIns: { kind: 'reading' } });
    const [answer] = await readLogQueries('Read sign-ins to an app', [query]);
    const outcome = answer?.answer;
    if (outcome?.outcome !== 'read') {
      update(key, { signIns: { kind: outcome?.outcome === 'forbidden' ? 'forbidden' : 'failed' } });
      return;
    }
    const { events, next } = outcome.value;
    const complete = next === null;
    const oldest = events.length > 0 ? Date.parse(events[events.length - 1].published) : null;
    update(key, {
      signIns: {
        kind: 'read',
        value: {
          uses: toAppUse(events),
          events,
          from: complete || oldest === null ? Date.parse(window.since) : oldest,
          complete,
        },
      },
    });
  }, [appId, window, readLogQueries, key, update]);

  const readAssignees = useCallback(async () => {
    if (!listAppAssignees) return;
    update(key, { assignees: { kind: 'reading' } });
    const outcome = await listAppAssignees(appId);
    update(key, {
      assignees:
        outcome.outcome === 'read'
          ? {
              kind: 'read',
              value: outcome.value.map((row) => ({
                id: row.id,
                name: row.userName,
                scope: row.scope,
              })),
            }
          : { kind: outcome.outcome === 'forbidden' ? 'forbidden' : 'failed' },
    });
  }, [appId, listAppAssignees, key, update]);

  return {
    signIns: current.signIns,
    assignees: current.assignees,
    readSignIns: readLogQueries && window ? () => void readSignIns() : undefined,
    readAssignees: listAppAssignees ? () => void readAssignees() : undefined,
  };
}
