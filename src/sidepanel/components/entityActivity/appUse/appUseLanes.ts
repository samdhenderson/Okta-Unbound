/**
 * @module sidepanel/components/entityActivity/appUse/appUseLanes
 * @description An app picture's lanes: people opening it (gathered per five
 * minutes), people refused, and the changes to the app itself. The sign-in
 * lanes are hatched wherever the sign-ins have not been read.
 *
 * @see docs/activity.md
 */
import type { ActivityItem } from '../../../activity/activityItems';
import type { ActivityWindow } from '../../../activity/activityWindow';
import { entityLabel } from '../../../activity/digest/eventFacts';
import {
  INSTRUMENT_SNAP_MS,
  type InstrumentLane,
  type InstrumentMark,
  type TimeRange,
} from '../../../activity/instrument';
import { outcomeClassOf } from '../../../activity/outcome';
import { doneByMark } from '../doneBy/doneByLanes';
import type { ReadState, SignInsRead } from './useAppUse';

const refused = (result: string | null | undefined) => outcomeClassOf(result) === 'refused';

/**
 * The lanes.
 *
 * @param signIns - The sign-ins read, as it stands.
 * @param items - The app's change read.
 * @param window - The window.
 */
export function appUseLanes(
  signIns: ReadState<SignInsRead>,
  items: readonly ActivityItem[],
  window: ActivityWindow,
): InstrumentLane[] {
  const since = Date.parse(window.since);
  const until = Date.parse(window.until);
  const read = signIns.kind === 'read' ? signIns.value : null;
  const unread: TimeRange[] = !read
    ? [{ from: since, to: until }]
    : read.complete
      ? []
      : [{ from: since, to: read.from }];

  const buckets = new Map<number, { slot: number; at: number; names: Set<string> }>();
  const refusals: InstrumentMark[] = [];
  for (const event of read?.events ?? []) {
    const at = Date.parse(event.published);
    const name = entityLabel(event.actor) ?? 'Someone';
    if (refused(event.outcome?.result)) {
      const reason = event.outcome?.reason;
      refusals.push({
        kind: 'tick',
        key: event.uuid,
        // Read for the app on request; the pane's list does not hold these.
        itemIds: [],
        at,
        tone: 'danger',
        label: `${name} was refused${reason ? `: ${reason}` : ''}`,
      });
      continue;
    }
    const slot = Math.floor(at / INSTRUMENT_SNAP_MS);
    const bucket = buckets.get(slot) ?? { slot, at, names: new Set<string>() };
    bucket.names.add(name);
    buckets.set(slot, bucket);
  }
  const opens: InstrumentMark[] = [...buckets.values()].map(({ slot, at, names }) => ({
    kind: 'point',
    key: `opened:${slot}`,
    itemIds: [],
    at,
    tone: 'accent',
    strong: names.size > 1,
    label: names.size === 1 ? `${[...names][0]} opened it` : `${names.size} people opened it`,
  }));

  return [
    {
      key: 'opened',
      label: 'Opened',
      noun: ['five minutes of opens', 'five-minute stretches of opens'],
      marks: opens,
      unread,
    },
    { key: 'refused', label: 'Refused', noun: ['refusal', 'refusals'], marks: refusals, unread },
    { key: 'changes', label: 'Changes to the app', marks: items.map(doneByMark) },
  ];
}
