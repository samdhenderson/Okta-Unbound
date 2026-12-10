/**
 * @module sidepanel/components/entityActivity/appUse/AppUsePicture
 * @description The top of an app's Activity: who has it and who uses it. Its sign-ins and
 * refusals run on one clock with the changes to the app. Two reads happen on request (the
 * window's sign-ins, and who it is assigned to), and they are set against each other.
 *
 * @see docs/activity.md
 */
import React, { useMemo } from 'react';
import { outcomeClassOf } from '../../../activity/outcome';
import { markRef, type InstrumentJump } from '../../../activity/instrument';
import type { AppAssignee, AppReadOutcome } from '../../../hooks/useOktaApi/appDetailOperations';
import ActivityInstrument from '../ActivityInstrument';
import type { LegendEntry } from '../InstrumentGlyphs';
import { openingOn, usePictureSelection, type PictureOpening } from '../usePictureSelection';
import type { EntityActivityState, ReadLogQueries } from '../useEntityActivity';
import AppUseLists from './AppUseLists';
import { appUseLanes } from './appUseLanes';
import { useAppUse } from './useAppUse';

/** Props for {@link AppUsePicture}. */
export interface AppUsePictureProps {
  appId: string;
  appLabel: string;
  state: EntityActivityState;
  /** Omitted when no Okta tab is connected. */
  readLogQueries?: ReadLogQueries;
  /** Omitted when no Okta tab is connected. */
  listAppAssignees?: (appId: string) => Promise<AppReadOutcome<AppAssignee[]>>;
  /** The assigned-user total, when the panel already holds it. */
  knownTotal: number | null;
}

const LEGEND: readonly LegendEntry[] = [
  { shape: 'point', tone: 'primary', words: 'Opened it' },
  { shape: 'strong-point', tone: 'primary', words: 'Opened by several within five minutes' },
  { shape: 'tick', tone: 'danger', words: 'Refused' },
  { shape: 'change', tone: 'accent', words: 'Change to the app' },
];

/** People per page of the assignee walk. */
const PAGE = 200;

/** The picture. */
const AppUsePicture: React.FC<AppUsePictureProps> = ({
  appId,
  appLabel,
  state,
  readLogQueries,
  listAppAssignees,
  knownTotal,
}) => {
  const ready = state.kind === 'ready' ? state : null;
  const window = ready?.window ?? null;
  const items = useMemo(() => ready?.items ?? [], [ready]);
  const use = useAppUse({ appId, window, readLogQueries, listAppAssignees });
  const lanes = useMemo(
    () => (window ? appUseLanes(use.signIns, items, window) : []),
    [use.signIns, items, window],
  );
  const until = window ? Date.parse(window.until) : 0;
  const signInsRead = use.signIns.kind === 'read';
  // Opens on the latest refusal once sign-ins are read, else the latest sign-in,
  // else the latest change; reading sign-ins opens it afresh.
  const windowKey = window ? `${window.since}|${window.until}|${signInsRead}` : null;
  const opening = useMemo((): PictureOpening | null => {
    if (!window) return null;
    for (const key of ['refused', 'opened', 'changes']) {
      const lane = lanes.filter((candidate) => candidate.key === key);
      const found = openingOn(lane, Number.POSITIVE_INFINITY);
      if (found.selected) return found;
    }
    return { at: until, selected: null };
  }, [window, lanes, until]);
  const selection = usePictureSelection(
    windowKey,
    opening,
    until,
    ready?.reading?.opening === true,
  );

  if (!ready || !window) return null;

  const jumps: InstrumentJump[] = [];
  const signIns = use.signIns.kind === 'read' ? use.signIns.value : null;
  const refusal = signIns?.events.find(
    (event) => outcomeClassOf(event.outcome?.result) === 'refused',
  );
  if (refusal)
    jumps.push({
      label: 'Latest refusal',
      at: Date.parse(refusal.published),
      select: markRef('refused', refusal.uuid),
    });
  if (items[0]) jumps.push({ label: 'Latest change', at: Date.parse(items[0].published) });
  jumps.push({ label: 'Now', at: until });

  return (
    <ActivityInstrument
      title={`Who has ${appLabel}, and who uses it`}
      window={window}
      lanes={lanes}
      at={selection.at}
      selected={selection.selected}
      onAtChange={selection.setAt}
      onSelect={selection.select}
      jumps={jumps}
      unreadBefore={ready.next === null ? null : Date.parse(ready.readFrom)}
      legend={LEGEND}
      moment={() => (
        <AppUseLists
          appLabel={appLabel}
          use={use}
          assigneePages={knownTotal === null ? null : Math.max(1, Math.ceil(knownTotal / PAGE))}
        />
      )}
      footnote="Sign-ins and assignments are read only when asked, and kept only while this page is open."
    />
  );
};

export default AppUsePicture;
