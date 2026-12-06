/**
 * @module sidepanel/components/entityActivity/trouble/SignInTroubleReport
 * @description Who was refused or locked out today, org-wide: people refused at sign-in or
 * MFA, or locked out, counted as people per fifteen minutes on one clock; what
 * two or more of them share; and each person, one press from their own
 * Activity.
 *
 * @remarks
 * - Read only when asked, one page at a time; held in memory only.
 *
 * @see docs/activity.md
 */
import React, { useMemo, useState } from 'react';
import { ListRow } from '../../shared';
import {
  peoplePerSlot,
  sharedTraits,
  toTrouble,
  type TroubleTopic,
} from '../../../activity/digest/trouble';
import { instrumentWhen as when, markRef, type InstrumentLane } from '../../../activity/instrument';
import { useEntityNavigation } from '../../../contexts/NavigationContext';
import { isSafeScope } from '../../../activity/activityScope';
import ActivityInstrument from '../ActivityInstrument';
import type { LegendEntry } from '../InstrumentGlyphs';
import { usePictureSelection } from '../usePictureSelection';
import type { ReadLogQueries } from '../useEntityActivity';
import TroubleReadout from './TroubleReadout';
import { today, useSignInTrouble } from './useSignInTrouble';

/** The slot people are counted in. */
const SLOT_MS = 15 * 60_000;
/** A slot with this many people is drawn large. */
const MANY = 3;

const LANES: ReadonlyArray<{ topic: TroubleTopic; label: string; verb: string }> = [
  { topic: 'sign-in', label: 'Refused at sign-in', verb: 'refused at sign-in' },
  { topic: 'mfa', label: 'Refused at MFA', verb: 'refused at MFA' },
  { topic: 'lockout', label: 'Locked out', verb: 'locked out' },
];

const LEGEND: readonly LegendEntry[] = [
  {
    shape: 'point',
    tone: 'danger',
    words: 'People in trouble in fifteen minutes, each counted once',
  },
  { shape: 'strong-point', tone: 'danger', words: `${MANY} or more people` },
];

/** Props for {@link SignInTroubleReport}. */
export interface SignInTroubleReportProps {
  /** The scheduler's log read; omitted when no Okta tab is connected. */
  readLogQueries?: ReadLogQueries;
}

/** The report. */
const SignInTroubleReport: React.FC<SignInTroubleReportProps> = ({ readLogQueries }) => {
  const trouble = useSignInTrouble(readLogQueries);
  const { reads } = trouble;
  const { navigateTo, canNavigateTo } = useEntityNavigation();
  const [shown] = useState(() => today(Date.now()));
  const window = reads.kind === 'read' ? reads.window : shown;
  const events = reads.kind === 'read' ? reads.events : null;
  const people = useMemo(() => (events ? toTrouble(events) : []), [events]);
  const traits = useMemo(() => sharedTraits(people), [people]);
  const slots = useMemo(() => peoplePerSlot(people, SLOT_MS), [people]);

  const since = Date.parse(window.since);
  const until = Date.parse(window.until);
  const unread =
    reads.kind !== 'read'
      ? [{ from: since, to: until }]
      : reads.from > since
        ? [{ from: since, to: reads.from }]
        : [];
  const lanes: InstrumentLane[] = LANES.map(({ topic, label, verb }) => ({
    key: topic,
    label,
    unread,
    noun: ['fifteen minutes', 'fifteen-minute slots'],
    marks: slots[topic].map(({ at, people: list }) => ({
      kind: 'point',
      key: String(at),
      // Read for the report; no list holds these events.
      itemIds: [],
      at,
      tone: 'danger',
      strong: list.length >= MANY,
      label:
        list.length === 1
          ? `${list[0].person.name} ${verb}`
          : `${list.length.toLocaleString()} people ${verb}`,
    })),
  }));
  const busiest = LANES.flatMap(({ topic }) => slots[topic].map((slot) => ({ topic, slot }))).sort(
    (a, b) => b.slot.people.length - a.slot.people.length,
  )[0];
  // Opens on the busiest fifteen minutes, once per read.
  const selection = usePictureSelection(
    events ? `${window.since}|${events.length}` : null,
    busiest
      ? {
          at: busiest.slot.at,
          selected: { anchor: markRef(busiest.topic, String(busiest.slot.at)) },
        }
      : { at: until, selected: null },
    until,
  );
  const at = selection.at;
  const slotStart = Math.floor(at / SLOT_MS) * SLOT_MS;
  const here = people.filter((person) =>
    person.events.some((event) => event.at >= slotStart && event.at < slotStart + SLOT_MS),
  );

  return (
    <div className="space-y-(--sp-rung)">
      <ActivityInstrument
        title="Who was refused or locked out today"
        window={window}
        lanes={lanes}
        at={at}
        selected={selection.selected}
        onAtChange={selection.setAt}
        onSelect={selection.select}
        jumps={
          busiest
            ? [
                {
                  label: 'Busiest fifteen minutes',
                  at: busiest.slot.at,
                  select: markRef(busiest.topic, String(busiest.slot.at)),
                },
              ]
            : []
        }
        legend={LEGEND}
        moment={() => <TroubleReadout trouble={trouble} here={here} traits={traits} />}
        footnote="Read only when asked, and kept only while this page is open."
      />
      {reads.kind === 'read' && (
        <section aria-label="People refused or locked out" className="space-y-1">
          <h3 className="text-xs font-semibold text-neutral-600">
            {people.length === 0
              ? 'No one was refused or locked out in what was read.'
              : `${people.length.toLocaleString()} ${people.length === 1 ? 'person' : 'people'} in what was read, ${
                  reads.from <= Date.parse(reads.window.since)
                    ? 'since midnight'
                    : `back to ${when(reads.from)}`
                }`}
          </h3>
          <ul className="space-y-1">
            {people.map((person) => {
              const byTopic = LANES.map(({ topic, label }) => ({
                label,
                n: person.events.filter((event) => event.topic === topic).length,
              })).filter(({ n }) => n > 0);
              const content = (
                <span className="block text-sm">
                  <span className="block font-medium text-neutral-900" data-row-primary>
                    {person.person.name}
                  </span>
                  <span className="block text-xs text-neutral-600">
                    {`${byTopic.map(({ label, n }) => `${label} ×${n.toLocaleString()}`).join(' · ')} · last ${when(person.last)}`}
                  </span>
                </span>
              );
              return (
                <li key={person.person.id}>
                  {canNavigateTo('user') &&
                  isSafeScope({ by: 'user-about', id: person.person.id }) ? (
                    <ListRow
                      as="button"
                      density="compact"
                      onClick={() =>
                        navigateTo({ type: 'user', id: person.person.id, pane: 'activity' })
                      }
                    >
                      {content}
                    </ListRow>
                  ) : (
                    <ListRow density="compact">{content}</ListRow>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
};

export default SignInTroubleReport;
