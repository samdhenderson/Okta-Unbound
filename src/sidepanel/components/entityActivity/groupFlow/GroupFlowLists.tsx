/**
 * @module sidepanel/components/entityActivity/groupFlow/GroupFlowLists
 * @description The group picture's moment content, as two history lists: what
 * moved people in or out on the playhead's day, one row per cause (a rule or a
 * person opens their page), and who was moved in and out more than once across
 * the read, one row per person, tickable into the selection.
 *
 * @see docs/activity.md
 */
import React from 'react';
import type { ActivityWindow } from '../../../activity/activityWindow';
import { IN_AND_OUT_MIN, type FlowChange, type InAndOut } from '../../../activity/digest/groupFlow';
import HistoryList from '../HistoryList';
import { counted } from '../history';
import { dayMoves, inAndOutRow, NO_IN_AND_OUT } from './groupFlowHistory';

/** Props for {@link GroupFlowLists}. */
export interface GroupFlowListsProps {
  /** The group's moves, newest first. */
  flow: readonly FlowChange[];
  /** Everyone moved in and out more than once, most moves first. */
  inAndOut: readonly InAndOut[];
  /** The window read. */
  window: ActivityWindow;
  /** The playhead: its day is the first list's. */
  at: number;
  /** The oldest moment from which every change was read, epoch ms. */
  readFrom: number;
  /** Group-rule names by id. */
  ruleNames: ReadonlyMap<string, string>;
}

/** The lists. */
const GroupFlowLists: React.FC<GroupFlowListsProps> = ({
  flow,
  inAndOut,
  window,
  at,
  readFrom,
  ruleNames,
}) => {
  const day = dayMoves(flow, window, at, readFrom, ruleNames);
  return (
    <>
      <HistoryList
        heading={day.heading}
        momentKey={day.key}
        type="user"
        rows={day.rows}
        noun={['cause', 'causes']}
        pills={[]}
        summary={day.summary}
        selectable={false}
      />
      <HistoryList
        heading="In and out more than once"
        momentKey="read"
        type="user"
        rows={inAndOut.map((person) => inAndOutRow(person, ruleNames))}
        noun={['person', 'people']}
        pills={[]}
        summary={`${counted(inAndOut.length, ['person', 'people'])} added and removed, ${IN_AND_OUT_MIN} or more moves in all, in what was read.`}
        empty={NO_IN_AND_OUT}
      />
    </>
  );
};

export default GroupFlowLists;
