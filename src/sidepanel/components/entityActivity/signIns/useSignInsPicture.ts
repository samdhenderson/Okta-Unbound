/**
 * @module sidepanel/components/entityActivity/signIns/useSignInsPicture
 * @description The facts behind the Sign-ins picture: sign-ins, background
 * clients, their lanes, and "two places", from the main read, plus the device
 * check-ins read a day at a time on request.
 *
 * @remarks
 * - Where the main read left background checks out at the source (the org applied the
 *   `requestUri` filter), they are read only when the admin asks: one read per local day,
 *   stated before it is spent.
 * - Where the org refused or ignored that filter, the checks are already in the main read
 *   and no extra read is offered.
 * - Memory only: the events live as long as the pane, never cached or logged.
 *
 * @see docs/activity.md
 */
import { useCallback, useMemo, useState } from 'react';
import type { SystemLogEvent } from '../../../../shared/schemas/okta';
import { backgroundChecksQuery, type ActivityWindow } from '../../../activity/activityReadPlan';
import {
  splitBackground,
  toBackgroundChecks,
  toBackgroundClients,
  type BackgroundClient,
} from '../../../activity/digest/background';
import { toSignIns, type SignInFact } from '../../../activity/digest/signIns';
import { mergeRanges, twoPlaces, type TwoPlaces } from '../../../activity/digest/presence';
import { signInLanes } from '../../../activity/digest/signInLanes';
import { uncovered, type InstrumentLane, type TimeRange } from '../../../activity/instrument';
import type { EntityActivityState, ReadLogQueries } from '../useEntityActivity';

export type { ReadLogQueries };

/** A stretch of time whose background checks were read. */
export type CoveredRange = TimeRange;

/** Where the picture's background checks come from. */
export type BackgroundSource =
  /** They are in the main read. */
  | { kind: 'main' }
  /** Left out at the source; read a day at a time on request. */
  | { kind: 'by-day'; covered: CoveredRange[]; reading: number | null; failed: boolean };

/** What {@link useSignInsPicture} exposes. */
export interface SignInsPicture {
  window: ActivityWindow;
  signIns: SignInFact[];
  clients: BackgroundClient[];
  lanes: InstrumentLane[];
  alerts: TwoPlaces[];
  /** Events the picture is built from, main read and day reads together. */
  eventsRead: number;
  /** Before this the main read did not reach (epoch ms); `null` when it read the whole window. */
  unreadBefore: number | null;
  background: BackgroundSource;
  /** Where background checks were read, merged, oldest first. */
  checksRead: TimeRange[];
  /**
   * Read the background checks not yet read in the local day holding `at`, up
   * to the read part nearest after it: 1 read.
   */
  readDay: (at: number) => void;
}

/** The day reads of one main read. */
interface DayReads {
  key: string | null;
  extra: SystemLogEvent[];
  covered: CoveredRange[];
  reading: number | null;
  failed: boolean;
}

const noDayReads = (key: string | null): DayReads => ({
  key,
  extra: [],
  covered: [],
  reading: null,
  failed: false,
});

/**
 * Whether the background checks at a moment were read.
 *
 * @param picture - The picture.
 * @param at - The moment, epoch ms.
 */
export function checksReadAt(picture: SignInsPicture, at: number): boolean {
  return picture.checksRead.some((range) => range.from <= at && at <= range.to);
}

/**
 * The part of the local day holding `at` whose checks were not read and which
 * holds `at`: what one day read asks for. `null` when `at` was read.
 *
 * @param window - The window.
 * @param checksRead - Where checks were read.
 * @param at - The moment.
 */
export function unreadPartOfDay(
  window: ActivityWindow,
  checksRead: readonly TimeRange[],
  at: number,
): TimeRange | null {
  const day = dayAround(window, at);
  const dayWindow = {
    since: new Date(day.from).toISOString(),
    until: new Date(day.to).toISOString(),
  };
  return uncovered(dayWindow, checksRead).find((gap) => gap.from <= at && at <= gap.to) ?? null;
}

/** The local day holding a moment, clamped to the window. */
export function dayAround(window: ActivityWindow, at: number): CoveredRange {
  const start = new Date(at);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return {
    from: Math.max(Date.parse(window.since), start.getTime()),
    to: Math.min(Date.parse(window.until), end.getTime() - 1),
  };
}

/**
 * Hold the Sign-ins picture for one person.
 *
 * @param userId - The person.
 * @param state - The main read.
 * @param readLogQueries - The probe read.
 * @returns The picture, or `null` until the main read is ready.
 */
export function useSignInsPicture(
  userId: string,
  state: EntityActivityState,
  readLogQueries: ReadLogQueries,
): SignInsPicture | null {
  const ready = state.kind === 'ready' ? state : null;
  // Day reads belong to one main read: a new window starts them over, and an
  // answer that lands after the window changed is dropped.
  const windowKey = ready ? `${userId}|${ready.window.since}|${ready.window.until}` : null;
  const [stored, setStored] = useState<DayReads>(() => noDayReads(null));
  const reads = stored.key === windowKey ? stored : noDayReads(windowKey);
  const { extra, covered, reading, failed } = reads;
  const unreadBefore = !ready || ready.next === null ? null : Date.parse(ready.readFrom);
  const checksRead = useMemo<TimeRange[]>(() => {
    if (!ready) return [];
    if (ready.leftOut === 'background') return mergeRanges(covered);
    return [
      { from: unreadBefore ?? Date.parse(ready.window.since), to: Date.parse(ready.window.until) },
    ];
  }, [ready, covered, unreadBefore]);

  const readDay = useCallback(
    (at: number) => {
      if (!ready || reading !== null) return;
      const day = unreadPartOfDay(ready.window, checksRead, at);
      if (!day) return;
      const query = backgroundChecksQuery(userId, {
        since: new Date(day.from).toISOString(),
        until: new Date(day.to).toISOString(),
      });
      if (!query) return;
      const key = windowKey;
      const mine = (prev: DayReads) => (prev.key === key ? prev : noDayReads(key));
      setStored((prev) => ({ ...mine(prev), reading: day.from, failed: false }));
      void readLogQueries('Read background sign-ins', [query]).then(([answer]) => {
        setStored((prev) => {
          if (prev.key !== key) return prev;
          if (!answer || answer.answer.outcome !== 'read') {
            return { ...prev, reading: null, failed: true };
          }
          const { events, next } = answer.answer.value;
          // A full page covers only back to its oldest event.
          const oldest =
            events.length > 0 ? Date.parse(events[events.length - 1].published) : day.to;
          const seen = new Set(prev.extra.map((event) => event.uuid));
          return {
            ...prev,
            reading: null,
            covered: [...prev.covered, { from: next === null ? day.from : oldest, to: day.to }],
            extra: [...prev.extra, ...events.filter((event) => !seen.has(event.uuid))],
          };
        });
      });
    },
    [ready, reading, userId, windowKey, readLogQueries, checksRead],
  );

  return useMemo(() => {
    if (!ready) return null;
    const main = ready.items.map((item) => item.event);
    const { background, interactive } = splitBackground(main);
    const mainIds = new Set(main.map((event) => event.uuid));
    const checks = [...background, ...extra.filter((event) => !mainIds.has(event.uuid))].sort(
      (a, b) => b.published.localeCompare(a.published),
    );
    const signIns = toSignIns(interactive);
    const clients = toBackgroundClients(toBackgroundChecks(checks));
    return {
      window: ready.window,
      signIns,
      clients,
      lanes: signInLanes(signIns, clients, ready.window, checksRead),
      alerts: twoPlaces(signIns, clients),
      eventsRead: main.length + extra.length,
      unreadBefore,
      checksRead,
      background:
        ready.leftOut === 'background'
          ? { kind: 'by-day', covered, reading, failed }
          : { kind: 'main' },
      readDay,
    };
  }, [ready, extra, covered, reading, failed, readDay, unreadBefore, checksRead]);
}
