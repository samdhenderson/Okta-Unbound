/**
 * @module sidepanel/components/apps/detail/appActivity
 * @description The Activity pane's events, shaped for reading: each System Log
 * event classified by kind and stated as one sentence, then grouped by day,
 * newest first.
 *
 * Pure. The kind is decided from `eventType` — Okta's hierarchical code — never
 * from `displayMessage`, which is copy. A target is picked by its `type`
 * (`User`, `UserGroup`), never by its position in the array. Actor and target
 * names are tenant data, returned as plain strings for React to escape.
 */
import type { SystemLogEvent } from '../../../../shared/schemas/okta';

/** What an event changed. */
export type ActivityKind = 'assignments' | 'settings' | 'status' | 'other';

/** Every kind, in filter-pill order. */
export const ACTIVITY_KINDS: readonly ActivityKind[] = [
  'assignments',
  'settings',
  'status',
  'other',
];

/** Each kind's pill label. */
export const ACTIVITY_KIND_LABELS: Record<ActivityKind, string> = {
  assignments: 'Assignments',
  settings: 'Settings',
  status: 'Status',
  other: 'Other',
};

/** One event, ready to draw. */
export interface ActivityItem {
  /** The event's `uuid`. */
  id: string;
  /** When it happened (ISO 8601). */
  published: string;
  kind: ActivityKind;
  /** The event stated as a sentence. */
  sentence: string;
  /**
   * Okta's `outcome.result` when it is anything but `SUCCESS` — `FAILURE`,
   * `SKIPPED`, … — so the row can say the change did not land. `null` for a
   * success or an event that reported no outcome.
   */
  outcome: string | null;
}

/** A day's events. */
export interface ActivityDay {
  /** `YYYY-MM-DD` in local time — a stable key. */
  key: string;
  /** The events that day, newest first. */
  items: ActivityItem[];
}

/** How many more events one press of *Show N more* draws. */
export const ACTIVITY_REVEAL_STEP = 50;

/**
 * Classify an event by its type code.
 *
 * @param eventType - Okta's `eventType`, e.g. `application.user_membership.add`.
 */
export function activityKindOf(eventType: string): ActivityKind {
  if (
    eventType.startsWith('application.user_membership.') ||
    eventType.startsWith('group.application_assignment.')
  ) {
    return 'assignments';
  }
  if (
    eventType === 'application.lifecycle.activate' ||
    eventType === 'application.lifecycle.deactivate' ||
    eventType === 'application.lifecycle.create' ||
    eventType === 'application.lifecycle.delete'
  ) {
    return 'status';
  }
  if (eventType === 'application.lifecycle.update' || eventType.startsWith('application.policy.')) {
    return 'settings';
  }
  return 'other';
}

/** The first target of one type's name. */
function targetName(event: SystemLogEvent, type: string): string | null {
  const target = event.target?.find((candidate) => candidate.type === type);
  return target ? target.displayName || target.alternateId || null : null;
}

/**
 * State one event as a sentence: who did what to whom.
 *
 * @param event - A validated System Log event.
 */
export function activitySentence(event: SystemLogEvent): string {
  const actor = event.actor?.displayName || event.actor?.alternateId || 'An unnamed actor';
  const user = targetName(event, 'User') ?? 'a person the event does not name';
  const group = targetName(event, 'UserGroup') ?? 'a group the event does not name';

  switch (event.eventType) {
    case 'application.user_membership.add':
      return `${actor} assigned the app to ${user}`;
    case 'application.user_membership.remove':
      return `${actor} removed ${user} from the app`;
    case 'application.user_membership.update':
      return `${actor} changed the assignment of ${user}`;
    case 'group.application_assignment.add':
      return `${actor} assigned the app to the group ${group}`;
    case 'group.application_assignment.remove':
      return `${actor} removed the group ${group} from the app`;
    case 'group.application_assignment.update':
      return `${actor} changed the assignment of the group ${group}`;
    case 'application.lifecycle.activate':
      return `${actor} activated the app`;
    case 'application.lifecycle.deactivate':
      return `${actor} deactivated the app`;
    case 'application.lifecycle.create':
      return `${actor} created the app`;
    case 'application.lifecycle.delete':
      return `${actor} deleted the app`;
    case 'application.lifecycle.update':
      return `${actor} changed the app's settings`;
    default:
      return `${actor}: ${event.displayMessage || event.eventType}`;
  }
}

/**
 * Shape validated events for the pane.
 *
 * @param events - Events in the order Okta returned them (newest first).
 */
export function toActivityItems(events: readonly SystemLogEvent[]): ActivityItem[] {
  return events.map((event) => {
    const result = event.outcome?.result ?? null;
    return {
      id: event.uuid,
      published: event.published,
      kind: activityKindOf(event.eventType),
      sentence: activitySentence(event),
      outcome: result && result !== 'SUCCESS' ? result : null,
    };
  });
}

/** `YYYY-MM-DD` in local time, or the raw string when it does not parse. */
function localDayKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Group items by local day, keeping their order — Okta's newest-first.
 *
 * @param items - Items, newest first.
 */
export function groupByDay(items: readonly ActivityItem[]): ActivityDay[] {
  const days: ActivityDay[] = [];
  for (const item of items) {
    const key = localDayKey(item.published);
    const last = days[days.length - 1];
    if (last && last.key === key) last.items.push(item);
    else days.push({ key, items: [item] });
  }
  return days;
}

/**
 * How many items each kind holds.
 *
 * @param items - The items to count.
 */
export function countByKind(items: readonly ActivityItem[]): Record<ActivityKind, number> {
  const counts: Record<ActivityKind, number> = { assignments: 0, settings: 0, status: 0, other: 0 };
  for (const item of items) counts[item.kind] += 1;
  return counts;
}
