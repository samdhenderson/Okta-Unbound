/**
 * @module sidepanel/components/entityActivity/doneBy/doneByLanes
 * @description Builds the Done-by picture's lanes: the person's changes to people, groups,
 * apps, and everything else (rules, policies, settings). Each change is drawn on the most
 * specific thing it changed and named in words.
 *
 * @see docs/activity.md
 */
import type { ActivityItem } from '../../../activity/activityItems';
import { sentenceText } from '../../../activity/activitySentences';
import { reachLane, type ReachLane } from '../../../activity/digest/reach';
import type { InstrumentLane, InstrumentMark } from '../../../activity/instrument';

/** Words in an event type that mean something was taken away. */
const TAKES_AWAY = /remove|deactivate|delete|suspend|reset|revoke|unassign|lock/;

const LANES: ReadonlyArray<{ key: ReachLane; label: string }> = [
  { key: 'people', label: 'People' },
  { key: 'groups', label: 'Groups' },
  { key: 'apps', label: 'Apps' },
  { key: 'other', label: 'Rules, policies and settings' },
];

/**
 * One action as a mark: a tick if Okta did not complete it, an amber diamond if
 * it took something away, a purple one otherwise.
 */
export function doneByMark(item: ActivityItem): InstrumentMark {
  const at = Date.parse(item.published);
  const label = sentenceText(item.sentence);
  const named = { key: item.id, itemIds: [item.id], at };
  if (item.outcome === 'FAILURE' || item.outcome === 'DENY') {
    return { ...named, kind: 'tick', tone: 'danger', label: `${label} · did not succeed` };
  }
  return {
    ...named,
    kind: 'change',
    tone: TAKES_AWAY.test(item.eventType) ? 'warning' : 'accent',
    label,
  };
}

/**
 * The lanes.
 *
 * @param items - The person's actions, newest first.
 * @param actorId - The person.
 */
export function doneByLanes(items: readonly ActivityItem[], actorId: string): InstrumentLane[] {
  const byLane = new Map<ReachLane, InstrumentMark[]>(LANES.map(({ key }) => [key, []]));
  for (const item of items) byLane.get(reachLane(item, actorId))?.push(doneByMark(item));
  return LANES.map(({ key, label }) => ({
    key,
    label,
    noun: ['action', 'actions'] as const,
    marks: byLane.get(key) ?? [],
  }));
}
