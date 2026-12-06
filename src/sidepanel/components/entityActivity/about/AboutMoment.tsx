/**
 * @module sidepanel/components/entityActivity/about/AboutMoment
 * @description What a person could reach around the About picture's selected
 * moment: *Groups at* and *Apps at* history lists, each row marked then and
 * today, tickable into the selection. Under a selected group change, the apps
 * that group grants today, each one openable.
 *
 * @remarks
 * - A list that cannot be proven is withheld with its reason, in the non-answer register:
 *   today's list not loaded, the changes read not reaching back that far (with *Read 3 more
 *   pages*), the category read leaving the list's changes out, or the two disagreeing.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { EntityLink } from '../../shared';
import type { AccessChange, AccessNow } from '../../../activity/digest/rewind';
import {
  accessAround,
  instantAt,
  runReachesReadStart,
  type AccessListsRead,
  type AroundList,
} from '../../../activity/digest/around';
import { instrumentWhen as when } from '../../../activity/instrument';
import type { InstrumentStop } from '../../../activity/instrumentStops';
import { useActivityFocus } from '../ActivityFocus';
import ReadMorePress from '../ReadMorePress';
import HistoryList from '../HistoryList';
import {
  aboutColumns,
  aboutPills,
  aboutSummary,
  APP_WORDS,
  GROUP_WORDS,
  historyRows,
  type HistoryWords,
} from './aboutHistory';

/** Props for {@link AboutMoment}. */
export interface AboutMomentProps {
  now: AccessNow;
  /** Every change read, newest first. */
  changes: readonly AccessChange[];
  /** The selected stop, or `null` in free time. */
  stop: InstrumentStop | null;
  /** The playhead. */
  at: number;
  /** The oldest moment from which every change was read, epoch ms. */
  readFrom: number;
  /** Which lists' changes the read holds (a category leaves the others out). */
  read: AccessListsRead;
  ruleNames: ReadonlyMap<string, string>;
}

const WITHHELD: Record<
  Extract<AroundList, { known: false }>['reason'],
  (noun: string, readFrom: number, one: string) => string
> = {
  'not-in-category': (noun, _readFrom, one) =>
    `The kind chosen leaves ${one} changes out of the read, so ${noun} at this moment are not stated.`,
  'not-loaded': (noun) => `Today's ${noun} have not loaded, so they are not rewound.`,
  'not-read': (noun, readFrom) =>
    `Changes before ${when(readFrom)} were not read, so ${noun} at this moment are not stated.`,
  disagrees: (noun) =>
    `Today's ${noun} and the changes read disagree, so ${noun} at this moment are not stated. Reload the person's ${noun}, then look again.`,
};

/** The read's start, offered as one press. */
const OlderPress: React.FC = () => {
  const older = useActivityFocus()?.older;
  return older ? <ReadMorePress older={older} /> : null;
};

/** A withheld list: its reason, and the read that would answer it. */
const Withheld: React.FC<{
  noun: readonly [string, string];
  reason: keyof typeof WITHHELD;
  readFrom: number;
}> = ({ noun, reason, readFrom }) => (
  <div className="space-y-1">
    <p className="text-sm text-neutral-600 italic">
      {WITHHELD[reason](noun[1], readFrom, noun[0])}
    </p>
    {reason === 'not-read' && <OlderPress />}
  </div>
);

/**
 * Under the run of removals, when the read stops inside it: a removal just
 * before the oldest change read would belong to the run, so the run is stated
 * only from there, with the older read that would settle it.
 */
export const RunReach: React.FC<{ run: readonly AccessChange[]; readFrom: number }> = ({
  run,
  readFrom,
}) => {
  if (!runReachesReadStart(run, readFrom)) return null;
  return (
    <div className="space-y-1">
      <p className="text-sm text-neutral-800">
        {`Group changes before ${when(readFrom)} were not read, so this run of removals is listed from then.`}
      </p>
      <OlderPress />
    </div>
  );
};

/** One list around the moment. */
const AroundSection: React.FC<{
  type: 'group' | 'app';
  noun: readonly [string, string];
  words: HistoryWords;
  list: AroundList;
  moment: number;
  /** What the list belongs to: the stop, or the playhead in free time. */
  momentKey: string;
  readFrom: number;
  ruleNames: ReadonlyMap<string, string>;
}> = ({ type, noun, words, list, moment, momentKey, readFrom, ruleNames }) => {
  const heading = `${noun[1].charAt(0).toUpperCase()}${noun[1].slice(1)} at ${when(moment)}`;
  if (!list.known)
    return (
      <section aria-label={heading} className="space-y-1">
        <h3 className="text-sm font-semibold text-neutral-900">{heading}</h3>
        <Withheld noun={noun} reason={list.reason} readFrom={readFrom} />
      </section>
    );
  if (list.entries.length === 0)
    return (
      <section aria-label={heading} className="space-y-1">
        <h3 className="text-sm font-semibold text-neutral-900">{heading}</h3>
        <p className="text-sm text-neutral-800">{`No ${noun[1]} then or today.`}</p>
      </section>
    );
  const rows = historyRows(list.entries, words, ruleNames, readFrom);
  return (
    <HistoryList
      heading={heading}
      momentKey={momentKey}
      type={type}
      rows={rows}
      noun={noun}
      pills={aboutPills(words)}
      summary={aboutSummary(rows, noun, words)}
      columns={aboutColumns(words, moment)}
    />
  );
};

/** The groups and apps around the moment. */
const AboutMoment: React.FC<AboutMomentProps> = ({
  now,
  changes,
  stop,
  at,
  readFrom,
  read,
  ruleNames,
}) => {
  const moment = stop ? { from: stop.from, to: stop.to } : instantAt(at);
  const around = accessAround(now, changes, moment, readFrom, read);
  const shared = {
    moment: stop ? stop.to : at,
    momentKey: stop ? `${stop.key}|${stop.from}|${stop.to}` : `at|${at}`,
    readFrom,
    ruleNames,
  };
  return (
    <div className="space-y-(--sp-rung)">
      <AroundSection
        type="group"
        noun={['group', 'groups']}
        words={GROUP_WORDS}
        list={around.groups}
        {...shared}
      />
      <AroundSection
        type="app"
        noun={['app', 'apps']}
        words={APP_WORDS}
        list={around.apps}
        {...shared}
      />
    </div>
  );
};

/**
 * Under a selected stop holding group changes: the apps each group grants
 * today, as Okta names them, each openable. Nothing for a group Okta names no
 * app for: absent is not *none*.
 */
export const GroupGrants: React.FC<{
  stop: InstrumentStop;
  changes: readonly AccessChange[];
  now: AccessNow;
}> = ({ stop, changes, now }) => {
  const inside = new Set(stop.itemIds);
  const groups = changes.filter((change) => change.list === 'groups' && inside.has(change.item.id));
  const granting = groups.filter(
    (change) => (now.grantsByGroup[change.subject.id] ?? []).length > 0,
  );
  if (granting.length === 0) return null;
  return (
    <ul className="space-y-1 text-xs text-neutral-700">
      {granting.map((change) => (
        <li key={change.item.id} className="flex flex-wrap items-center gap-1">
          <span>{`Today ${change.subject.name} grants`}</span>
          {now.grantsByGroup[change.subject.id].map((app) => (
            <EntityLink key={app.id} type="app" id={app.id} name={app.name} />
          ))}
        </li>
      ))}
    </ul>
  );
};

export default AboutMoment;
