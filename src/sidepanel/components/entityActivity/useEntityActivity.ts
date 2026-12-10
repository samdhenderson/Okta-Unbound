/**
 * @module sidepanel/components/entityActivity/useEntityActivity
 * @description An Activity pane's reads: one scope's System Log events over one
 * window and, where the reader chose one, one category (kind).
 *
 * @remarks
 * - The opening read covers the window: page after page, up to {@link ACTIVITY_READ_PAGES}
 *   (3,000 events), as one walk declared in the activity bar, which can stop it. It starts
 *   the first time the pane is open while its tab is visible, and again only when the
 *   scope, range or category changes. Each page is drawn as it lands.
 * - Past the cap, each *Read 3 more pages* is the same walk from where the last one
 *   stopped. The pane leaving the screen pauses a walk between pages; it goes on when the
 *   pane is back.
 * - A failed first page is held with its reason code (`readFailureOf`), which the pane
 *   renders and uses to offer a retry only where one can change the answer.
 * - A refusal is a standing fact about the admin role and is held as `forbidden`, never
 *   as an error.
 * - The first page is read refined (`activityReadPlan`): known noise is left out at the
 *   source, and the category is sent as its event types. Okta refusing a clause (HTTP 400)
 *   walks down `activityReadAttempts`, and what the org showed about the `requestUri`
 *   clause is recorded for the session (`systemLogCapabilities`).
 * - A category Okta could not be asked for is picked out of what was read, and the state
 *   says so (`CategoryRead`).
 * - Session-only: events live in this hook's memory for as long as the rung is mounted and
 *   are discarded with it. Nothing is cached, persisted or logged.
 *
 * @see docs/activity.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOwedLoad } from '../../hooks/useOwedLoad';
import {
  ACTIVITY_READ_PAGES,
  type ActivityReadEnd,
  type ActivityReadRequest,
  type ActivityWalkOutcome,
  type LogQuery,
  type LogQueryAnswer,
} from '../../hooks/useOktaApi/activityOperations';
import type { SystemLogEvent } from '../../../shared/schemas/okta';
import type { ReadFailure } from '../../../shared/readFailure';
import { scopeKey, type ActivityScope } from '../../activity/activityScope';
import { activityReadAttempts } from '../../activity/activityReadPlan';
import {
  getSystemLogCapabilities,
  learnRequestUri,
  triesRequestUri,
} from '../../activity/systemLogCapabilities';
import {
  categoryRead,
  firstPageLessons,
  inCategory,
  readFromOf,
  type CategoryRead,
} from '../../activity/activityReadState';
import {
  rangeKey,
  resolveWindow,
  type ActivityRange,
  type ActivityWindow,
} from '../../activity/activityWindow';
import { toActivityItems, type ActivityItem } from '../../activity/activityItems';
import type { ActivityKind, ActivityViewpoint } from '../../activity/activitySentences';

/** The walk, as `useOktaApi` exposes it. */
export type ReadActivity = (request: ActivityReadRequest) => Promise<ActivityWalkOutcome>;

/** Small single-page reads, as `useOktaApi` exposes them. */
export type ReadLogQueries = (name: string, queries: LogQuery[]) => Promise<LogQueryAnswer[]>;

/** Why a walk ended short of the window's start: read its pages, stopped, or a page failed. */
export type ActivityReadStop = Exclude<ActivityReadEnd, 'end' | 'paused'>;

/** A walk in progress: pages it has read of the most it will read. */
export interface ActivityReading {
  pages: number;
  maxPages: number;
  /** The opening read of the window, not a *Read 3 more pages*: a picture's opening may still settle. */
  opening: boolean;
}

/** Where the read stands. */
export type EntityActivityState =
  | { kind: 'idle' }
  /** The first page is in flight. */
  | { kind: 'loading'; maxPages: number }
  | {
      kind: 'ready';
      /** Events read, in the category when one is chosen, newest first. */
      items: ActivityItem[];
      /** The next page's URL; `null` once the window is read to its start. */
      next: string | null;
      /** The window read, resolved when the read began. */
      window: ActivityWindow;
      /** The oldest moment from which every event was read (`readFromOf`), ISO 8601. */
      readFrom: string;
      /** A walk is reading more pages; `null` when none is. */
      reading: ActivityReading | null;
      /** Why the last walk ended short of the window's start; `null` when it did not. */
      stopped: ActivityReadStop | null;
      /**
       * What the read deliberately left out at the source: `background` when
       * token-endpoint sign-ins were filtered out (and none came back anyway).
       */
      leftOut: 'background' | null;
      /** The category read, and where it was applied; `null` for every kind. */
      category: CategoryRead | null;
    }
  | { kind: 'forbidden' }
  /** The first page failed; `failure` is why, from the status or error type (`readFailureOf`). */
  | { kind: 'failed'; failure: ReadFailure }
  /** Stopped from the activity bar before a page landed. */
  | { kind: 'stopped' };

/** Options for {@link useEntityActivity}. */
export interface UseEntityActivityOptions {
  /** Whose activity; `null` while the entity is unknown. */
  scope: ActivityScope | null;
  range: ActivityRange;
  /** The kind to read; `null` reads every kind. A change reads again. */
  category?: ActivityKind | null;
  /** Whose point of view the sentences take. */
  viewpoint: ActivityViewpoint;
  readActivity: ReadActivity;
  /** The tab is visible, the Activity pane is open, and a tab is connected. */
  ready: boolean;
  /** `X-Okta-Request-Id`s of this panel's own writes this session. */
  recordedRequestIds?: ReadonlySet<string>;
  /** The Okta origin, for what this org's filter has shown it accepts. */
  origin?: string | null;
  /** Injected clock, for tests and stories. */
  now?: () => number;
}

/** What {@link useEntityActivity} exposes. */
export interface UseEntityActivityResult {
  state: EntityActivityState;
  /** Read up to 3 more pages from where the last read stopped; a no-op while one runs. */
  readMore: () => void;
  /** Read from the window's end again, dropping what was read. */
  reload: () => void;
}

type Ready = Extract<EntityActivityState, { kind: 'ready' }>;

/** Held between renders: the raw events, so items re-derive when attribution inputs change. */
type RawState =
  | Exclude<EntityActivityState, Ready>
  | (Omit<Ready, 'items' | 'readFrom'> & {
      events: SystemLogEvent[];
      /** Pages a walk paused off screen still owes, read when the pane is back. */
      owed: number;
    });

/** `events` then those of `page` not already held (a page boundary can repeat one), in order. */
function appendNew(events: SystemLogEvent[], page: readonly SystemLogEvent[]): SystemLogEvent[] {
  const seen = new Set(events.map((event) => event.uuid));
  const fresh = page.filter((event) => !seen.has(event.uuid) && !!seen.add(event.uuid));
  return fresh.length === 0 ? events : [...events, ...fresh];
}

/** What the derived items were derived under; any change re-derives every item. */
interface DerivedFor {
  viewpoint: ActivityViewpoint;
  subjectId: string | null;
}

/** Whether an item's attribution rests on a recorded request id. */
const isRecorded = (item: ActivityItem) => item.attribution.evidence.code === 'request-id-recorded';

/** Hold one scope's System Log activity. */
export function useEntityActivity({
  scope,
  range,
  category = null,
  viewpoint,
  readActivity,
  ready,
  recordedRequestIds,
  origin = null,
  now = Date.now,
}: UseEntityActivityOptions): UseEntityActivityResult {
  const [raw, setRaw] = useState<RawState>({ kind: 'idle' });
  // Bumped per opening read, so a replaced walk pauses at its next page and its
  // answers are dropped; an unmounted pane's walk pauses the same way.
  const generation = useRef(0);
  const mounted = useRef(true);
  const readyRef = useRef(ready);
  useEffect(() => {
    readyRef.current = ready;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const identity = scope ? `${scopeKey(scope)}|${rangeKey(range)}|${category ?? '*'}` : null;

  /** Walk from `cursor` (or the window's end), appending each page as it lands. */
  const walk = useCallback(
    (
      id: number,
      window: ActivityWindow,
      cursor: string | null,
      maxPages: number,
      { base = 0, opening = cursor === null }: { base?: number; opening?: boolean } = {},
    ) => {
      if (!scope) return;
      const current = () => id === generation.current && mounted.current;
      const refine = { requestUri: triesRequestUri(getSystemLogCapabilities(origin)) };
      void readActivity({
        scope,
        window,
        cursor,
        attempts: cursor === null ? activityReadAttempts(scope, refine, category) : [],
        maxPages,
        proceed: () => current() && readyRef.current,
        onPage: (page, pages, answered) => {
          if (!current()) return;
          const reading = { pages: base + pages, maxPages: base + maxPages, opening };
          if (cursor === null && pages === 1 && answered) {
            const lessons = firstPageLessons(answered, page.events);
            if (lessons.requestUri) learnRequestUri(origin, lessons.requestUri);
            setRaw({
              kind: 'ready',
              events: appendNew([], page.events),
              next: page.next,
              window,
              reading,
              stopped: null,
              leftOut: lessons.leftOut,
              category: categoryRead(category, answered),
              owed: 0,
            });
            return;
          }
          setRaw((prev) =>
            prev.kind === 'ready'
              ? {
                  ...prev,
                  events: appendNew(prev.events, page.events),
                  next: page.next,
                  reading,
                }
              : prev,
          );
        },
      }).then((outcome) => {
        if (!current()) return;
        setRaw((prev) => {
          if (outcome.outcome === 'cancelled') {
            return prev.kind === 'ready'
              ? { ...prev, reading: null, stopped: 'cancelled' }
              : { kind: 'stopped' };
          }
          if (outcome.outcome !== 'read') {
            if (prev.kind === 'ready') return { ...prev, reading: null, stopped: 'failed' };
            if (outcome.outcome === 'forbidden') return { kind: 'forbidden' };
            return {
              kind: 'failed',
              failure: (outcome.outcome === 'failed' && outcome.failure) || { code: 'unreported' },
            };
          }
          if (prev.kind !== 'ready') return prev;
          const { end, pages } = outcome.value;
          if (end === 'paused') return { ...prev, owed: maxPages - pages };
          return { ...prev, reading: null, stopped: end === 'end' ? null : end, owed: 0 };
        });
      });
    },
    // `identity` composes scope, range and category; the walk is keyed on it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [identity, readActivity, origin],
  );

  const loadFirst = useCallback(() => {
    if (!scope) return;
    const id = ++generation.current;
    const window = resolveWindow(range, now());
    if (!window) {
      setRaw({ kind: 'failed', failure: { code: 'unreported' } });
      return;
    }
    setRaw({ kind: 'loading', maxPages: ACTIVITY_READ_PAGES });
    walk(id, window, null, ACTIVITY_READ_PAGES);
    // `identity` composes scope, range and category; the read is keyed on it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity, walk, now]);

  useOwedLoad(identity, ready, loadFirst);

  // A walk paused off screen goes on from where it stopped once the pane is back.
  const owed = raw.kind === 'ready' && raw.next !== null ? raw.owed : 0;
  useEffect(() => {
    if (!ready || owed === 0 || raw.kind !== 'ready' || raw.next === null || !raw.reading) return;
    setRaw({ ...raw, owed: 0 });
    walk(generation.current, raw.window, raw.next, owed, {
      base: raw.reading.pages,
      opening: raw.reading.opening,
    });
    // Keyed on the debt and readiness alone: `raw` changes with every page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, owed]);

  const readMore = useCallback(() => {
    if (raw.kind !== 'ready' || raw.next === null || raw.reading !== null) return;
    setRaw({
      ...raw,
      reading: { pages: 0, maxPages: ACTIVITY_READ_PAGES, opening: false },
      stopped: null,
    });
    walk(generation.current, raw.window, raw.next, ACTIVITY_READ_PAGES);
  }, [raw, walk]);

  // The entity the events are about. An actor scope has none: the actor is who
  // acted, not who was acted on, so no event of theirs is "self".
  const subjectId =
    scope && scope.by !== 'transaction' && scope.by !== 'session' && scope.by !== 'actor'
      ? scope.id
      : null;
  // Items are derived once per event and kept by uuid. A new page derives only its own
  // events; a change of recorded ids re-derives only the events whose recorded-ness flipped.
  const derived = useRef<{ for: DerivedFor; items: Map<string, ActivityItem> } | null>(null);
  const state = useMemo<EntityActivityState>(() => {
    if (raw.kind !== 'ready') return raw;
    const { events, next, window, reading, stopped, leftOut, category } = raw;
    const previous =
      derived.current && derived.current.for.viewpoint === viewpoint
        ? derived.current.for.subjectId === subjectId
          ? derived.current.items
          : null
        : null;
    const held = new Map<string, ActivityItem>();
    const fresh: SystemLogEvent[] = [];
    const context = { viewpoint, subjectId, recordedRequestIds };
    const inKind = inCategory(events, category?.kind ?? null);
    for (const event of inKind) {
      const item = previous?.get(event.uuid);
      const flipped =
        !!item &&
        !!item.transactionId &&
        (recordedRequestIds?.has(item.transactionId) ?? false) !== isRecorded(item);
      if (item && !flipped) held.set(event.uuid, item);
      else fresh.push(event);
    }
    for (const item of toActivityItems(fresh, context)) held.set(item.id, item);
    derived.current = { for: { viewpoint, subjectId }, items: held };
    return {
      kind: 'ready',
      next,
      window,
      reading,
      stopped,
      leftOut,
      category,
      readFrom: readFromOf(window, events, next),
      items: inKind.flatMap((event) => held.get(event.uuid) ?? []),
    };
  }, [raw, viewpoint, subjectId, recordedRequestIds]);

  return { state, readMore, reload: loadFirst };
}
