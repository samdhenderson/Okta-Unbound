/**
 * @module sidepanel/activity/activitySearch
 * @description Text search over the Activity events that were read: the sentence, the people
 * and things named, the type, the address. Client-side only; it never reaches Okta.
 *
 * @see docs/activity.md
 */
import type { ActivityItem } from './activityItems';
import { sentenceText } from './activitySentences';

const haystacks = new WeakMap<ActivityItem, string>();

/**
 * Everything search matches against, lower-cased: the sentence, the actor's name and login,
 * each target's name, id and login, the source IP, city and country, the event type and
 * Okta's outcome reason. A field the event lacks adds nothing. Built once per item.
 *
 * @param item - One item.
 */
export function searchHaystack(item: ActivityItem): string {
  const cached = haystacks.get(item);
  if (cached !== undefined) return cached;
  const { event } = item;
  const parts: Array<string | null | undefined> = [
    sentenceText(item.sentence),
    item.attempt ? sentenceText(item.attempt) : null,
    item.attribution.actor.name,
    event.actor?.displayName,
    event.actor?.alternateId,
    event.actor?.id,
    item.eventType,
    item.outcomeReason,
    event.client?.ipAddress,
    event.client?.geographicalContext?.city,
    event.client?.geographicalContext?.country,
  ];
  for (const target of event.target ?? []) {
    parts.push(target.displayName, target.alternateId, target.id);
  }
  const text = parts.filter((p): p is string => typeof p === 'string' && p !== '').join('\n');
  const lowered = text.toLowerCase();
  haystacks.set(item, lowered);
  return lowered;
}

/**
 * Whether an item's text holds the query. A blank query matches everything.
 *
 * @param item - One item.
 * @param query - What the reader typed; trimmed, case-insensitive substring.
 */
export function matchesSearch(item: ActivityItem, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return needle === '' || searchHaystack(item).includes(needle);
}
