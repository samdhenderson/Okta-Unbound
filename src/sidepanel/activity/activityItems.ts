/**
 * @module sidepanel/activity/activityItems
 * @description System Log events shaped for an Activity pane: each event stated from the
 * page's point of view and attributed, then folded into stories and grouped by local day,
 * newest first. It is pure.
 *
 * @remarks
 * - The folds live in `digest/changes` (`toChangeEntries`) and their headlines in
 *   `digest/foldHeadline`. They group by what
 *   events share (a request, an import job, a rule, a day), not by whether they sit next to
 *   each other in the list.
 *
 * @see docs/activity.md
 */
import type { SystemLogEvent } from '../../shared/schemas/okta';
import { attributeActor, type ActorAttribution, type AttributionContext } from './actorAttribution';
import {
  activityKindOf,
  stateEvent,
  type ActivityKind,
  type ActivityViewpoint,
  type Sentence,
} from './activitySentences';
import { tierOf, typeTierOf, type EventTier } from './eventTiers';
import { outcomeClassOf, type OutcomeClass } from './outcome';

/** One event, ready to draw. */
export interface ActivityItem {
  /** The event's `uuid`. */
  id: string;
  /** When it happened (ISO 8601). */
  published: string;
  eventType: string;
  kind: ActivityKind;
  sentence: Sentence;
  /** No template states this type; the row shows `eventType` beneath the sentence. */
  raw: boolean;
  /**
   * Okta's `outcome.result` when it is anything but `SUCCESS`, so the row can
   * say the change did not land; `null` for a success or no outcome.
   */
  outcome: string | null;
  /** The result's class; `null` when the event carries none. */
  outcomeClass: OutcomeClass | null;
  /** The row's rank: 1 is read first, and a refused row is always 1. */
  tier: EventTier;
  /** The type's rank with the outcome ignored. */
  typeTier: EventTier;
  /** `Date.parse(published)`, or `null` when it does not parse: such an item leaves time views. */
  at: number | null;
  /** Okta's `outcome.reason`, when it gave one. */
  outcomeReason: string | null;
  /** The template's attempt phrase; `null` while no template states one. */
  attempt: Sentence | null;
  attribution: ActorAttribution;
  transactionId: string | null;
  sessionId: string | null;
  /** The validated event, for the expanded facts and the raw view. Memory only. */
  event: SystemLogEvent;
}

/** What {@link toActivityItems} needs to know besides the events. */
export interface ActivityItemContext extends AttributionContext {
  viewpoint: ActivityViewpoint;
}

/**
 * Shape validated events for a pane.
 *
 * @param events - Events in the order Okta returned them (newest first).
 * @param context - The point of view, subject and recorded request ids.
 */
export function toActivityItems(
  events: readonly SystemLogEvent[],
  context: ActivityItemContext,
): ActivityItem[] {
  return events.map((event) => {
    const result = event.outcome?.result ?? null;
    const stated = stateEvent(event, context.viewpoint);
    const attribution = attributeActor(event, context);
    const outcomeClass = outcomeClassOf(result);
    const actorId = event.actor?.id;
    const tierContext = {
      actorIsTarget:
        !!actorId && !!event.target?.some((t) => t.type === 'User' && t.id === actorId),
      actorClass: attribution.actorClass,
      outcomeClass,
    };
    const at = Date.parse(event.published);
    return {
      id: event.uuid,
      published: event.published,
      eventType: event.eventType,
      kind: activityKindOf(event.eventType),
      sentence: stated.sentence,
      raw: stated.raw,
      outcome: result && result !== 'SUCCESS' ? result : null,
      outcomeClass,
      tier: tierOf(event.eventType, tierContext),
      typeTier: typeTierOf(event.eventType, tierContext),
      at: Number.isFinite(at) ? at : null,
      outcomeReason: event.outcome?.reason ?? null,
      attempt: stated.attempt ?? null,
      attribution,
      transactionId: event.transaction?.id ?? null,
      sessionId: event.authenticationContext?.externalSessionId ?? null,
      event,
    };
  });
}

/** Why events fold into one story. */
export type StoryBasis =
  /** They share a `transaction.id`: one Okta request. */
  | 'request'
  /** They share a `transaction.id` of type `JOB`: one import or background job. */
  | 'import'
  /** One group rule, one event type, one day. */
  | 'rule'
  /** Okta (the system, no rule) updated the profile, one day. */
  | 'sync'
  /** One event type by one attributed actor with one outcome, one day. */
  | 'repeat';

/** A row of the list: one event, or a fold of several. */
export type ActivityEntry =
  | { type: 'event'; item: ActivityItem }
  | {
      type: 'story';
      /** The newest event's id, a stable key. */
      id: string;
      /** Why these events fold. */
      basis: StoryBasis;
      /** The events, newest first. */
      items: ActivityItem[];
    };

/**
 * The actor identity a fold holds constant: class, actor id, and, for a rule,
 * the rule id.
 *
 * @param item - An item.
 */
export function actorKey(item: ActivityItem): string {
  const { attribution } = item;
  const rule =
    attribution.evidence.code === 'triggered-by-group-rule' ? attribution.evidence.ruleId : '';
  return `${attribution.actorClass}|${attribution.actor.id ?? ''}|${rule}`;
}

/** A day's entries. */
export interface ActivityDay {
  /** `YYYY-MM-DD` in local time, a stable key. */
  key: string;
  /** When the day's newest entry happened, for its heading. */
  published: string;
  entries: ActivityEntry[];
}

/** `YYYY-MM-DD` in local time, or the raw string when it does not parse. */
export function localDayKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** The newest event an entry holds. */
export function entryHead(entry: ActivityEntry): ActivityItem {
  return entry.type === 'event' ? entry.item : entry.items[0];
}

/**
 * Group entries by local day, keeping their order. A story spanning midnight
 * sits under its newest event's day.
 *
 * @param entries - Entries, newest first.
 */
export function groupByDay(entries: readonly ActivityEntry[]): ActivityDay[] {
  const days: ActivityDay[] = [];
  for (const entry of entries) {
    const head = entryHead(entry);
    const key = localDayKey(head.published);
    const last = days[days.length - 1];
    if (last && last.key === key) last.entries.push(entry);
    else days.push({ key, published: head.published, entries: [entry] });
  }
  return days;
}

/**
 * How many items each value of a key holds.
 *
 * @param items - The items to count.
 * @param keyOf - The value to count by.
 */
export function countBy<K extends string>(
  items: readonly ActivityItem[],
  keyOf: (item: ActivityItem) => K | null,
): Partial<Record<K, number>> {
  const counts: Partial<Record<K, number>> = {};
  for (const item of items) {
    const key = keyOf(item);
    if (key !== null) counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}
