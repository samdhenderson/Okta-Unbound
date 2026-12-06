/**
 * @module sidepanel/components/entityActivity/groupFlow/GroupFlowPicture
 * @description The top of a group's Activity: who came in and who left, by what moved them
 * (rules, people, imports, automation and Okta), on one clock with the group's own changes.
 * As history lists, it gives the day's moves by cause and the people who went in and out
 * more than once.
 *
 * @see docs/activity.md
 */
import React, { useMemo } from 'react';
import { groupFlow, inAndOut } from '../../../activity/digest/groupFlow';
import { markRef, type InstrumentJump, type InstrumentLane } from '../../../activity/instrument';
import { formatDateShort } from '../../../../shared/utils/dateFormat';
import ActivityInstrument from '../ActivityInstrument';
import type { LegendEntry } from '../InstrumentGlyphs';
import { openingOn, usePictureSelection } from '../usePictureSelection';
import type { EntityActivityState } from '../useEntityActivity';
import GroupFlowLists from './GroupFlowLists';
import { groupFlowLanes } from './groupFlowLanes';

/** Props for {@link GroupFlowPicture}. */
export interface GroupFlowPictureProps {
  groupId: string;
  /** The group's name, for the title. */
  name: string;
  state: EntityActivityState;
  ruleNames: ReadonlyMap<string, string>;
}

const LEGEND: readonly LegendEntry[] = [
  { shape: 'change', tone: 'accent', words: 'Moved in' },
  { shape: 'change', tone: 'warning', words: 'Moved out' },
  { shape: 'change', tone: 'neutral', words: 'In and out, or the group’s own change' },
  { shape: 'tick', tone: 'danger', words: 'Did not complete' },
  { shape: 'stack', tone: 'accent', words: 'Several at once' },
];

/** The picture. */
const GroupFlowPicture: React.FC<GroupFlowPictureProps> = ({ groupId, name, state, ruleNames }) => {
  const ready = state.kind === 'ready' ? state : null;
  const items = useMemo(() => ready?.items ?? [], [ready]);
  const flow = useMemo(() => groupFlow(items, groupId), [items, groupId]);
  const lanes = useMemo(() => groupFlowLanes(flow, items, ruleNames), [flow, items, ruleNames]);
  const bouncing = useMemo(() => inAndOut(flow), [flow]);
  const windowKey = ready ? `${ready.window.since}|${ready.window.until}` : null;
  const latest = items.length > 0 ? Date.parse(items[0].published) : 0;
  const opening = useMemo(
    () => (ready && items.length > 0 ? openingOn(lanes, latest) : null),
    [ready, items, lanes, latest],
  );
  const selection = usePictureSelection(
    windowKey,
    opening,
    latest,
    ready?.reading?.opening === true,
  );

  if (!ready || items.length === 0) return null;
  const readFrom = Date.parse(ready.readFrom);
  const at = selection.at;

  // Each jump selects the mark holding its event, so it lands on a stop, not beside it.
  const jumpTo = (label: string, when: number, itemId: string | undefined): InstrumentJump => ({
    label,
    at: when,
    select: itemId ? (markHolding(lanes, itemId) ?? undefined) : undefined,
  });
  const jumps: InstrumentJump[] = [jumpTo('Latest change', latest, items[0].id)];
  const busiest = busiestMoment(flow.map((change) => change.at));
  if (busiest !== null && busiest !== latest)
    jumps.push(
      jumpTo('Busiest hour', busiest, flow.find((change) => change.at === busiest)?.item.id),
    );
  if (bouncing[0])
    jumps.push(
      jumpTo(
        bouncing[0].person.name
          ? `${bouncing[0].person.name}'s last move`
          : 'Last move of the person moved most',
        bouncing[0].last.at,
        bouncing[0].last.item.id,
      ),
    );

  return (
    <ActivityInstrument
      title={`Who came into ${name}, and who left`}
      window={ready.window}
      lanes={lanes}
      at={at}
      selected={selection.selected}
      onAtChange={selection.setAt}
      onSelect={selection.select}
      jumps={jumps}
      unreadBefore={ready.next === null ? null : readFrom}
      legend={LEGEND}
      moment={(_stop, playhead) => (
        <GroupFlowLists
          flow={flow}
          inAndOut={bouncing}
          window={ready.window}
          at={playhead}
          readFrom={readFrom}
          ruleNames={ruleNames}
        />
      )}
      footnote={`Built from ${flow.length.toLocaleString()} ${
        flow.length === 1 ? 'move' : 'moves'
      } in and out read since ${formatDateShort(readFrom)}.`}
    />
  );
};

/** The mark an event is drawn in, or `null` when none draws it. */
function markHolding(lanes: readonly InstrumentLane[], itemId: string) {
  for (const lane of lanes) {
    const mark = lane.marks.find((candidate) => candidate.itemIds.includes(itemId));
    if (mark) return markRef(lane.key, mark.key);
  }
  return null;
}

/** The newest change in the hour with the most changes, or `null` when none. */
function busiestMoment(ats: readonly number[]): number | null {
  const byHour = new Map<number, number[]>();
  for (const at of ats) {
    // A local clock hour, whatever the zone's offset.
    const start = new Date(at);
    start.setMinutes(0, 0, 0);
    const hour = start.getTime();
    byHour.set(hour, [...(byHour.get(hour) ?? []), at]);
  }
  const [busiest] = [...byHour.values()].sort((a, b) => b.length - a.length);
  return busiest ? Math.max(...busiest) : null;
}

export default GroupFlowPicture;
