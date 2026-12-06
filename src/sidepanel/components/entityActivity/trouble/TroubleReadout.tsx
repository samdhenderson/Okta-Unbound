/**
 * @module sidepanel/components/entityActivity/trouble/TroubleReadout
 * @description The sign-in trouble report's readout: the reads that would answer it, who was
 * in trouble in the fifteen minutes under the playhead, and what two or more of them share.
 *
 * @remarks
 * - Shared traits are stated as what the events show, never as a cause.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { Button } from '../../shared';
import {
  PASSWORD_CHANGE_BEFORE_MS,
  type SharedTrait,
  type TroublePerson,
} from '../../../activity/digest/trouble';
import { instrumentWhen as when } from '../../../activity/instrument';
import type { SignInTrouble } from './useSignInTrouble';

/** Traits and names listed before the rest are counted. */
const SHOWN = 5;

const people = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'person' : 'people'}`;

/** One shared trait, in words. */
function traitWords(trait: SharedTrait): string {
  const who = people(trait.people.length);
  switch (trait.kind) {
    case 'ip':
      return `${who} from ${trait.value}`;
    case 'device':
      return `${who} on ${trait.value}`;
    case 'reason':
      return `${who}: ${trait.value}`;
    case 'password-change':
      return `${who} changed their password in the ${PASSWORD_CHANGE_BEFORE_MS / 60_000} minutes before their first refusal`;
  }
}

const names = (list: readonly TroublePerson[]) =>
  list
    .slice(0, SHOWN)
    .map((person) => person.person.name)
    .join(', ') +
  (list.length > SHOWN ? ` and ${(list.length - SHOWN).toLocaleString()} more` : '');

/** Props for {@link TroubleReadout}. */
export interface TroubleReadoutProps {
  trouble: SignInTrouble;
  /** Everyone in trouble in the slot under the playhead. */
  here: readonly TroublePerson[];
  traits: readonly SharedTrait[];
}

/** The readout. */
const TroubleReadout: React.FC<TroubleReadoutProps> = ({ trouble, here, traits }) => {
  const { reads } = trouble;
  if (reads.kind === 'forbidden') {
    return (
      <p className="text-sm text-neutral-800">
        Okta refused the read: your admin role cannot read the System Log.
      </p>
    );
  }
  if (reads.kind === 'idle') {
    if (!trouble.read) {
      return <p className="text-sm text-neutral-800">Not read. Open an Okta tab to read it.</p>;
    }
    return (
      <div className="flex flex-wrap items-center gap-(--sp-inline) text-sm">
        <Button
          variant="secondary"
          size="sm"
          onClick={trouble.read}
          loading={trouble.starting}
          disabled={trouble.starting}
        >
          Read today’s refusals and lockouts
        </Button>
        <span className="text-xs text-neutral-600">1 read of the System Log.</span>
        <p role="status" className="w-full text-xs text-danger-text">
          {trouble.starting
            ? 'Reading…'
            : trouble.startFailed
              ? 'The read failed; nothing was read.'
              : ''}
        </p>
      </div>
    );
  }
  return (
    <dl className="space-y-2 text-sm break-words">
      <div>
        <dt className="text-xs font-semibold text-neutral-600">In these fifteen minutes</dt>
        <dd className="text-neutral-800">{here.length > 0 ? names(here) : 'No one'}</dd>
      </div>
      <div>
        <dt className="text-xs font-semibold text-neutral-600">What two or more share</dt>
        {traits.length === 0 ? (
          <dd className="text-neutral-800">
            Nothing shared by two or more people in what was read.
          </dd>
        ) : (
          traits.slice(0, SHOWN).map((trait) => (
            <dd key={`${trait.kind}|${trait.value}`} className="text-neutral-800">
              {traitWords(trait)}
              <span className="block text-xs text-neutral-600">{names(trait.people)}</span>
            </dd>
          ))
        )}
        {traits.length > SHOWN && (
          <dd className="text-xs text-neutral-600">
            {`${(traits.length - SHOWN).toLocaleString()} more shared ${
              traits.length - SHOWN === 1 ? 'trait' : 'traits'
            }.`}
          </dd>
        )}
      </div>
      <div>
        <dt className="text-xs font-semibold text-neutral-600">Read</dt>
        <dd className="space-y-1">
          <p className="text-neutral-800">
            {reads.from <= Date.parse(reads.window.since)
              ? `Every refusal and lockout since midnight, up to ${when(Date.parse(reads.window.until))}.`
              : `Back to ${when(reads.from)}; earlier ones today have not been read.`}
          </p>
          {trouble.readEarlier && (
            <div className="flex flex-wrap items-center gap-(--sp-inline)">
              <Button
                variant="secondary"
                size="sm"
                onClick={trouble.readEarlier}
                loading={reads.reading}
                disabled={reads.reading}
              >
                Read earlier
              </Button>
              <span className="text-xs text-neutral-600">1 read.</span>
            </div>
          )}
          <p role="status" className="text-xs text-danger-text">
            {reads.reading
              ? 'Reading…'
              : reads.failed
                ? 'The last read failed; nothing was added.'
                : ''}
          </p>
        </dd>
      </div>
    </dl>
  );
};

export default TroubleReadout;
