/**
 * @module sidepanel/components/entityActivity/trouble/useSignInTrouble
 * @description The reads behind the org's sign-in trouble report: today, from
 * local midnight to the moment the first read was asked for, one page at a
 * time.
 *
 * @remarks
 * - Each further read moves the window's end back to the oldest event read, so nothing is
 *   read twice and the stretch covered is always stated.
 * - Held in memory only; never cached, never logged.
 *
 * @see docs/activity.md
 */
import { useCallback, useState } from 'react';
import type { ActivityWindow } from '../../../activity/activityWindow';
import { signInTroubleQuery } from '../../../activity/activityReadPlan';
import type { SystemLogEvent } from '../../../../shared/schemas/okta';
import type { ReadLogQueries } from '../useEntityActivity';

/** Where the report's reads stand. */
export type TroubleReads =
  | { kind: 'idle' }
  | { kind: 'forbidden' }
  | {
      kind: 'read';
      /** Today: local midnight to the first read. */
      window: ActivityWindow;
      events: SystemLogEvent[];
      /** The oldest moment covered, epoch ms: midnight once the reads reach it. */
      from: number;
      /** Reads made. */
      reads: number;
      reading: boolean;
      /** The last read failed; nothing was added. */
      failed: boolean;
    };

/** What {@link useSignInTrouble} exposes. */
export interface SignInTrouble {
  reads: TroubleReads;
  /** Whether a first read is under way. */
  starting: boolean;
  /** Whether the first read failed. */
  startFailed: boolean;
  /** Read today's first page; omitted when no Okta tab is connected. */
  read?: () => void;
  /** Read the next page back; offered once a read stopped short of midnight. */
  readEarlier?: () => void;
}

/** Today, from local midnight to `now`. */
export function today(now: number): ActivityWindow {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  return { since: midnight.toISOString(), until: new Date(now).toISOString() };
}

/**
 * Hold the report's reads.
 *
 * @param readLogQueries - The scheduler's log read; `undefined` when not connected.
 */
export function useSignInTrouble(readLogQueries: ReadLogQueries | undefined): SignInTrouble {
  const [reads, setReads] = useState<TroubleReads>({ kind: 'idle' });
  const [starting, setStarting] = useState(false);
  const [startFailed, setStartFailed] = useState(false);

  const page = useCallback(
    async (window: ActivityWindow) => {
      if (!readLogQueries) return null;
      const [answer] = await readLogQueries("Read the org's sign-in trouble", [
        signInTroubleQuery(window),
      ]).catch(() => []);
      const outcome = answer?.answer ?? { outcome: 'failed' as const };
      if (outcome.outcome !== 'read') return outcome;
      // An event whose time does not parse cannot be placed on the clock or move the window.
      const events = outcome.value.events.filter(
        (event) => !Number.isNaN(Date.parse(event.published)),
      );
      return { ...outcome, value: { ...outcome.value, events } };
    },
    [readLogQueries],
  );

  const read = useCallback(async () => {
    const window = today(Date.now());
    setStarting(true);
    setStartFailed(false);
    const answer = await page(window);
    setStarting(false);
    if (answer?.outcome === 'forbidden') return setReads({ kind: 'forbidden' });
    if (answer?.outcome !== 'read') return setStartFailed(true);
    const { events, next } = answer.value;
    setReads({
      kind: 'read',
      window,
      events,
      from: fromOf(window, events, next),
      reads: 1,
      reading: false,
      failed: false,
    });
  }, [page]);

  const readEarlier = useCallback(async () => {
    if (reads.kind !== 'read') return;
    const window = { since: reads.window.since, until: new Date(reads.from).toISOString() };
    setReads({ ...reads, reading: true, failed: false });
    const answer = await page(window);
    setReads((was) => {
      if (was.kind !== 'read') return was;
      if (answer?.outcome !== 'read') return { ...was, reading: false, failed: true };
      const seen = new Set(was.events.map((event) => event.uuid));
      const added = answer.value.events.filter((event) => !seen.has(event.uuid));
      return {
        ...was,
        events: [...was.events, ...added],
        from: fromOf(window, answer.value.events, answer.value.next),
        reads: was.reads + 1,
        reading: false,
      };
    });
  }, [reads, page]);

  return {
    reads,
    starting,
    startFailed,
    read: readLogQueries ? () => void read() : undefined,
    readEarlier:
      readLogQueries && reads.kind === 'read' && reads.from > Date.parse(reads.window.since)
        ? () => void readEarlier()
        : undefined,
  };
}

/** The oldest moment a page covers: its window's start when it read to the end. */
function fromOf(
  window: ActivityWindow,
  events: readonly SystemLogEvent[],
  next: string | null,
): number {
  if (next === null || events.length === 0) return Date.parse(window.since);
  return Date.parse(events[events.length - 1].published);
}
