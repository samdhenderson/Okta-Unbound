/**
 * @module sidepanel/components/entityActivity/doneBy/DoneByPicture
 * @description The top of a person's Done-by view: what they changed, drawn on one clock
 * by what it changed (people, groups, apps, everything else), and what those changes
 * named, as history lists.
 *
 * @remarks
 * - Group member counts come from the org snapshot.
 * - The apps a group grants are read one group at a time, on request.
 *
 * @see docs/activity.md
 */
import React, { useMemo, useState } from 'react';
import { toReach } from '../../../activity/digest/reach';
import { markRef, type InstrumentJump } from '../../../activity/instrument';
import type { useOktaApi } from '../../../hooks/useOktaApi';
import { formatDateShort } from '../../../../shared/utils/dateFormat';
import ActivityInstrument from '../ActivityInstrument';
import type { LegendEntry } from '../InstrumentGlyphs';
import { openingOn, usePictureSelection } from '../usePictureSelection';
import type { EntityActivityState } from '../useEntityActivity';
import DoneByLists, { type GroupAppsRead } from './DoneByLists';
import { doneByLists, namedIn } from './doneByHistory';
import { doneByLanes } from './doneByLanes';
import { useSnapshotGroupCounts } from './groupCounts';

/** Props for {@link DoneByPicture}. */
export interface DoneByPictureProps {
  userId: string;
  /** The person's name, for the title. */
  name: string;
  state: EntityActivityState;
  oktaOrigin: string | null;
  /** Reads a group's apps; omitted when no Okta tab is connected. */
  listGroupApps?: ReturnType<typeof useOktaApi>['listGroupApps'];
}

const LEGEND: readonly LegendEntry[] = [
  { shape: 'change', tone: 'accent', words: 'Given or made' },
  { shape: 'change', tone: 'warning', words: 'Taken away' },
  { shape: 'tick', tone: 'danger', words: 'Okta did not complete it' },
  { shape: 'stack', tone: 'accent', words: 'Several at once' },
];

/** The picture. */
const DoneByPicture: React.FC<DoneByPictureProps> = ({
  userId,
  name,
  state,
  oktaOrigin,
  listGroupApps,
}) => {
  const ready = state.kind === 'ready' ? state : null;
  const items = useMemo(() => ready?.items ?? [], [ready]);
  const lanes = useMemo(() => doneByLanes(items, userId), [items, userId]);
  const reach = useMemo(() => toReach(items, userId), [items, userId]);
  const { counts, walkedAt } = useSnapshotGroupCounts(oktaOrigin);
  const [groupApps, setGroupApps] = useState<Record<string, GroupAppsRead>>({});
  const windowKey = ready ? `${ready.window.since}|${ready.window.until}` : null;
  const latest = items.length > 0 ? Date.parse(items[0].published) : 0;
  // Opens on the latest action.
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
  const readGroupApps = listGroupApps
    ? async (groupId: string) => {
        setGroupApps((was) => ({ ...was, [groupId]: { kind: 'reading' } }));
        const answer = await listGroupApps(groupId);
        setGroupApps((was) => ({
          ...was,
          [groupId]:
            answer.kind === 'read'
              ? { kind: 'read', apps: answer.apps }
              : answer.status === 403
                ? { kind: 'forbidden' }
                : { kind: 'failed' },
        }));
      }
    : undefined;

  const laneOf = (itemId: string) =>
    lanes.find((lane) => lane.marks.some((mark) => mark.key === itemId))?.key ?? 'other';
  const jumps: InstrumentJump[] = [
    { label: 'Latest action', at: latest, select: markRef(laneOf(items[0].id), items[0].id) },
  ];
  const failed = items.find((item) => item.outcome === 'FAILURE' || item.outcome === 'DENY');
  if (failed)
    jumps.push({
      label: 'Latest that did not succeed',
      at: Date.parse(failed.published),
      select: markRef(laneOf(failed.id), failed.id),
    });
  jumps.push({ label: 'Oldest read', at: Date.parse(items[items.length - 1].published) });

  return (
    <ActivityInstrument
      title={`What ${name} changed, and what it reached`}
      window={ready.window}
      lanes={lanes}
      at={selection.at}
      selected={selection.selected}
      onAtChange={selection.setAt}
      onSelect={selection.select}
      jumps={jumps}
      unreadBefore={ready.next === null ? null : readFrom}
      legend={LEGEND}
      moment={(stop) => (
        <DoneByLists
          lists={doneByLists(reach, stop ? namedIn(items, stop.itemIds) : new Set())}
          momentKey={stop ? `${stop.key}|${stop.from}|${stop.to}` : 'none'}
          counts={counts}
          walkedAt={walkedAt}
          groupApps={groupApps}
          onReadGroupApps={readGroupApps}
        />
      )}
      footnote={`Built from ${items.length.toLocaleString()} ${
        items.length === 1 ? 'action' : 'actions'
      } read since ${formatDateShort(readFrom)}.`}
    />
  );
};

export default DoneByPicture;
