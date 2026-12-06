/**
 * @module sidepanel/components/entityActivity/appUse/AppUseLists
 * @description An app picture's moment content: the two reads behind "has vs uses" (its
 * sign-ins, and who it is assigned to).
 *
 * @remarks
 * - Each read is offered with its cost until it is made.
 * - Once both are made, history lists show the people assigned and not seen opening it,
 *   opening it while not assigned today, and refused while not assigned today. Each
 *   person opens their page and can be ticked into the selection.
 * - "Not seen" is stated against the stretch the sign-ins read covered.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { Button } from '../../shared';
import HistoryList from '../HistoryList';
import { counted } from '../history';
import { appUseLists, signInsStretch } from './appUseHistory';
import type { AppUse } from './useAppUse';

/** A read not yet made: its button, cost and last failure. */
const Offer: React.FC<{
  label: string;
  cost: string;
  state: AppUse['signIns'] | AppUse['assignees'];
  onRead?: () => void;
}> = ({ label, cost, state, onRead }) => {
  if (state.kind === 'forbidden') {
    return (
      <p className="text-neutral-800">Okta refused the read: your admin role cannot read it.</p>
    );
  }
  if (!onRead) return <p className="text-neutral-800">Not read. Open an Okta tab to read it.</p>;
  return (
    <div className="flex flex-wrap items-center gap-(--sp-inline)">
      <Button
        variant="secondary"
        size="sm"
        onClick={onRead}
        loading={state.kind === 'reading'}
        disabled={state.kind === 'reading'}
      >
        {label}
      </Button>
      <span className="text-xs text-neutral-600">{cost}</span>
      <p
        role="status"
        className={`w-full text-xs ${state.kind === 'failed' ? 'text-danger-text' : 'text-neutral-600'}`}
      >
        {state.kind === 'reading'
          ? 'Reading…'
          : state.kind === 'failed'
            ? 'The last read failed; nothing was added.'
            : ''}
      </p>
    </div>
  );
};

/** Props for {@link AppUseLists}. */
export interface AppUseListsProps {
  /** The app's label, for the read buttons. */
  appLabel: string;
  /** The two reads, as far as they have been made. */
  use: AppUse;
  /** Pages the assignee walk will take, when the total is known. */
  assigneePages: number | null;
}

/** The reads, then the lists. */
const AppUseLists: React.FC<AppUseListsProps> = ({ appLabel, use, assigneePages }) => {
  const signIns = use.signIns.kind === 'read' ? use.signIns.value : null;
  const assignees = use.assignees.kind === 'read' ? use.assignees.value : null;
  const opened = signIns?.uses.filter((person) => person.opened > 0).length ?? 0;
  const refused = signIns?.uses.filter((person) => person.refused > 0).length ?? 0;
  const people = (n: number) => counted(n, ['person', 'people']);

  return (
    <>
      <dl className="space-y-2 text-sm break-words">
        <div>
          <dt className="text-xs font-semibold text-neutral-600">Sign-ins</dt>
          <dd>
            {signIns ? (
              <p className="text-neutral-800">
                {`${people(opened)} opened it and ${counted(refused, ['person was', 'people were'])} refused, in sign-ins read ${signInsStretch(signIns)}.`}
              </p>
            ) : (
              <Offer
                label={`Read sign-ins to ${appLabel}`}
                cost="1 read of the System Log."
                state={use.signIns}
                onRead={use.readSignIns}
              />
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-neutral-600">Assigned today</dt>
          <dd>
            {assignees ? (
              <p className="text-neutral-800">{people(assignees.length)}</p>
            ) : (
              <Offer
                label={`Read who ${appLabel} is assigned to`}
                cost={
                  assigneePages === null
                    ? '1 read per 200 people.'
                    : `${counted(assigneePages, ['read', 'reads'])}.`
                }
                state={use.assignees}
                onRead={use.readAssignees}
              />
            )}
          </dd>
        </div>
      </dl>
      {signIns &&
        assignees &&
        appUseLists(signIns, assignees).map((list) => (
          <HistoryList
            key={list.heading}
            heading={list.heading}
            momentKey="read"
            type="user"
            rows={list.rows}
            noun={['person', 'people']}
            pills={[]}
            summary={list.summary}
            empty={list.empty}
          />
        ))}
    </>
  );
};

export default AppUseLists;
