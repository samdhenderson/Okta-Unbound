/**
 * @module sidepanel/components/entityActivity/groupFlow/groupFlowLanes
 * @description Builds the group picture's lanes: people moved in and out by rules, by
 * people, and by imports, automation or Okta, plus the group's own changes (its apps, its
 * profile).
 *
 * @remarks
 * - Moves are gathered per five minutes, so a rule run of hundreds reads as one mark with
 *   its count.
 *
 * @see docs/activity.md
 */
import type { ActivityItem } from '../../../activity/activityItems';
import { causeOf, type FlowCause, type FlowChange } from '../../../activity/digest/groupFlow';
import {
  INSTRUMENT_SNAP_MS,
  type InstrumentLane,
  type InstrumentMark,
} from '../../../activity/instrument';
import { didNotLand } from '../../../activity/outcome';
import { byWhom } from '../byWhom';
import { doneByMark } from '../doneBy/doneByLanes';

const CAUSE_LANES: ReadonlyArray<{ key: FlowCause; label: string }> = [
  { key: 'rule', label: 'Moved by rules' },
  { key: 'person', label: 'Moved by people' },
  { key: 'automation', label: 'Moved by imports, automation and Okta' },
];

/** "12 added, 1 removed", leaving out a zero side. */
export function movedWords(added: number, removed: number): string {
  return [
    added > 0 && `${added.toLocaleString()} added`,
    removed > 0 && `${removed.toLocaleString()} removed`,
  ]
    .filter(Boolean)
    .join(', ');
}

/**
 * The lanes.
 *
 * @param flow - The group's membership changes, newest first.
 * @param items - The whole read, for the group's own changes.
 * @param ruleNames - Group-rule names by id.
 */
export function groupFlowLanes(
  flow: readonly FlowChange[],
  items: readonly ActivityItem[],
  ruleNames: ReadonlyMap<string, string>,
): InstrumentLane[] {
  const buckets = new Map<string, { key: string; at: number; changes: FlowChange[] }>();
  for (const change of flow) {
    const key = `${change.causeKey}|${Math.floor(change.at / INSTRUMENT_SNAP_MS)}`;
    const bucket = buckets.get(key) ?? { key, at: change.at, changes: [] };
    bucket.changes.push(change);
    buckets.set(key, bucket);
  }
  const marks = new Map<FlowCause, InstrumentMark[]>(CAUSE_LANES.map(({ key }) => [key, []]));
  for (const { key, at, changes } of buckets.values()) {
    const added = changes.filter((change) => change.direction === 'added').length;
    const removed = changes.length - added;
    const [first] = changes;
    const who =
      changes.length === 1
        ? `${first.direction === 'added' ? 'Added' : 'Removed'} ${first.person.name ?? 'a person the event does not name'}`
        : movedWords(added, removed);
    marks.get(first.cause)?.push({
      kind: 'change',
      key,
      itemIds: changes.map((change) => change.item.id),
      at,
      tone: removed === 0 ? 'accent' : added === 0 ? 'warning' : 'neutral',
      label: `${who} ${byWhom(first.item.attribution, ruleNames)}`,
    });
  }
  const moved = new Set(flow.map((change) => change.item.id));
  const membership = /^group\.user_membership\./;
  // A move Okta did not complete is a tick on the lane of what tried it.
  for (const item of items) {
    if (!membership.test(item.eventType) || !didNotLand(item.outcomeClass)) continue;
    marks.get(causeOf(item).cause)?.push(doneByMark(item));
  }
  return [
    ...CAUSE_LANES.map(({ key, label }) => ({
      key,
      label,
      noun: ['move', 'moves'] as const,
      marks: marks.get(key) ?? [],
    })),
    {
      key: 'group',
      label: 'The group and its apps',
      marks: items
        .filter((item) => !moved.has(item.id) && !membership.test(item.eventType))
        .map(doneByMark),
    },
  ];
}
