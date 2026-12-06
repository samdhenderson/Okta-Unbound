/**
 * @module sidepanel/components/entityActivity/about/AboutPicture
 * @description The top of a person's About view: access rewind. Their group,
 * app and account changes on one clock; a selected change read in full; and,
 * around it, the groups and apps they had just before and just after, marked
 * against today and tickable into the selection.
 *
 * @remarks
 * - It opens on the latest group or app change, else the latest account change.
 * - A deactivated person's latest change is usually the offboarding itself, so *Before the
 *   latest change* puts the playhead a minute before it with nothing selected: what they had.
 * - *Latest group removals* selects the newest run of group removals
 *   ({@link latestRemovalRun}). However many stops the plot draws it as, the selection covers
 *   the whole run, so every removed group reads *Removed here*: a leaver's groups, ready to
 *   select for a new hire's *Add to groups*.
 *
 * @see docs/activity.md
 */
import React, { useMemo } from 'react';
import { accessChanges, type AccessNow } from '../../../activity/digest/rewind';
import { latestRemovalRun } from '../../../activity/digest/around';
import { markRef, markStart, type InstrumentJump } from '../../../activity/instrument';
import type { InstrumentSelection } from '../../../activity/instrumentStops';
import { formatDateShort } from '../../../../shared/utils/dateFormat';
import ActivityInstrument from '../ActivityInstrument';
import type { LegendEntry } from '../InstrumentGlyphs';
import type { EntityActivityState } from '../useEntityActivity';
import { usePictureSelection, type PictureOpening } from '../usePictureSelection';
import AboutMoment, { GroupGrants, RunReach } from './AboutMoment';
import { aboutLanes } from './aboutLanes';

/** Props for {@link AboutPicture}. */
export interface AboutPictureProps {
  /** The person's name, for the title. */
  name: string;
  state: EntityActivityState;
  /** What the panel holds about the person today. */
  now: AccessNow;
  ruleNames: ReadonlyMap<string, string>;
}

const LEGEND: readonly LegendEntry[] = [
  { shape: 'change', tone: 'accent', words: 'Added' },
  { shape: 'change', tone: 'warning', words: 'Removed' },
  { shape: 'change', tone: 'neutral', words: 'Account change' },
  { shape: 'tick', tone: 'danger', words: 'Lockout, reset, suspension, or did not succeed' },
  { shape: 'stack', tone: 'accent', words: 'Several changes at once' },
];

/** The picture. */
const AboutPicture: React.FC<AboutPictureProps> = ({ name, state, now, ruleNames }) => {
  const ready = state.kind === 'ready' ? state : null;
  const items = useMemo(() => ready?.items ?? [], [ready]);
  const changes = useMemo(() => accessChanges(items), [items]);
  const lanes = useMemo(() => aboutLanes(items, changes, ruleNames), [items, changes, ruleNames]);
  const run = useMemo(() => latestRemovalRun(changes), [changes]);
  const until = ready ? Date.parse(ready.window.until) : 0;

  const opening = useMemo((): PictureOpening | null => {
    if (!ready) return null;
    // The latest group or app change, else the latest account change.
    const newest = (keys: readonly string[]) =>
      lanes
        .filter((lane) => keys.includes(lane.key))
        .flatMap((lane) => lane.marks.map((mark) => ({ lane: lane.key, mark })))
        .sort((a, b) => markStart(b.mark) - markStart(a.mark))[0];
    const pick = newest(['groups', 'apps']) ?? newest(['account']);
    if (!pick) return { at: until, selected: null };
    return {
      at: markStart(pick.mark),
      selected: { anchor: markRef(pick.lane, pick.mark.key) },
    };
  }, [ready, lanes, until]);

  const windowKey = ready ? `${ready.window.since}|${ready.window.until}` : null;
  const selection = usePictureSelection(
    windowKey,
    opening,
    until,
    ready?.reading?.opening === true,
  );
  // The run as a selection: its stops, narrowed to its own removals, so an add
  // the plot clusters with it is never read as part of it.
  const runSelection: InstrumentSelection | null =
    run.length > 0
      ? {
          anchor: markRef('groups', run[0].item.id),
          through: markRef('groups', run[run.length - 1].item.id),
          itemIds: run.map((change) => change.item.id),
        }
      : null;
  // On the run, the selection is re-read from it every render, so an older
  // page that extends the run extends the selection with it.
  const onRun =
    runSelection !== null &&
    selection.selected?.itemIds !== undefined &&
    selection.selected.anchor === runSelection.anchor;
  const selected = onRun ? runSelection : selection.selected;

  if (!ready || items.length === 0) return null;
  const readFrom = Date.parse(ready.readFrom);
  // A category read holds one list's changes at most; the other is not rewound.
  const kind = ready.category?.kind ?? null;
  const read = {
    groups: kind === null || kind === 'membership',
    apps: kind === null || kind === 'access',
  };

  const jumps: InstrumentJump[] = [];
  const group = changes.find((change) => change.list === 'groups');
  if (group)
    jumps.push({
      label: 'Latest group change',
      at: group.at,
      select: markRef('groups', group.item.id),
    });
  if (runSelection)
    jumps.push({
      label: 'Latest group removals',
      at: run[0].at,
      onJump: () => selection.open({ at: run[0].at, selected: runSelection }),
    });
  const app = changes.find((change) => change.list === 'apps');
  if (app)
    jumps.push({ label: 'Latest app change', at: app.at, select: markRef('apps', app.item.id) });
  const latest = items[0];
  jumps.push({
    label: 'Before the latest change',
    at: Math.max(readFrom, Date.parse(latest.published) - 60_000),
    before: markRef(laneOf(lanes, latest.id), latest.id),
  });
  const oldest = changes[changes.length - 1];
  if (oldest && oldest !== group && oldest !== app) {
    jumps.push({
      label: 'Before the first change read',
      at: Math.max(readFrom, oldest.at - 60_000),
    });
  }
  jumps.push({ label: 'Now', at: until });

  return (
    <ActivityInstrument
      title={`What ${name} could reach, and when`}
      window={ready.window}
      lanes={lanes}
      at={selection.at}
      selected={selected}
      onAtChange={selection.setAt}
      onSelect={selection.select}
      jumps={jumps}
      unreadBefore={ready.next === null ? null : readFrom}
      legend={LEGEND}
      stopContext={(stop) => (
        <>
          {onRun && <RunReach run={run} readFrom={readFrom} />}
          <GroupGrants stop={stop} changes={changes} now={now} />
        </>
      )}
      moment={(stop, at) => (
        <AboutMoment
          now={now}
          changes={changes}
          stop={stop}
          at={at}
          readFrom={readFrom}
          read={read}
          ruleNames={ruleNames}
        />
      )}
      footnote={`${changes.length.toLocaleString()} group and app ${
        changes.length === 1 ? 'change' : 'changes'
      } read since ${formatDateShort(readFrom)}.`}
    />
  );
};

/** The lane drawing an item, by its id. */
function laneOf(lanes: ReturnType<typeof aboutLanes>, itemId: string): string {
  return lanes.find((lane) => lane.marks.some((mark) => mark.key === itemId))?.key ?? 'account';
}

export default AboutPicture;
