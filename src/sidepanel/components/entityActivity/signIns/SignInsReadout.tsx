/**
 * @module sidepanel/components/entityActivity/signIns/SignInsReadout
 * @description The readout for the Sign-ins playhead: where each background client was
 * checking in from, or that it was quiet between two times, and the sign-ins within 45
 * minutes either side.
 *
 * @remarks
 * - Quiet is stated only inside a stretch whose checks were read, and clipped to it.
 * - Where nothing was read, the readout says so and offers the one read that would answer it.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { Button } from '../../shared';
import { formatDateShort } from '../../../../shared/utils/dateFormat';
import { presenceAt, toPresence, type PresenceStretch } from '../../../activity/digest/presence';
import { signInLabel } from '../../../activity/digest/signInLanes';
import { instrumentWhen as when } from '../../../activity/instrument';
import { dayAround, unreadPartOfDay, type SignInsPicture } from './useSignInsPicture';

/** Sign-ins this close to the playhead are listed. */
const READOUT_NEAR_MS = 45 * 60_000;

const where = (stretch: PresenceStretch) =>
  [stretch.place, stretch.ip].filter(Boolean).join(' · ') || 'a place Okta did not log';

/** Props for {@link SignInsReadout}. */
export interface SignInsReadoutProps {
  picture: SignInsPicture;
  at: number;
}

/** One client's line at the playhead. */
function clientLine(picture: SignInsPicture, stretches: PresenceStretch[], at: number): string {
  const now = presenceAt(stretches, at, picture.checksRead);
  if (now.kind === 'checking-in') {
    const { stretch } = now;
    return `Checking in from ${where(stretch)} · ${stretch.checks.toLocaleString()} ${
      stretch.checks === 1 ? 'check' : 'checks'
    }, ${when(stretch.from)} to ${when(stretch.to)}`;
  }
  if (now.kind === 'not-read') return 'Checks at this time were not read.';
  const from = now.after ? now.after.to : now.range.from;
  const to = now.before ? now.before.from : now.range.to;
  const end = to >= Date.parse(picture.window.until) ? 'now' : when(to);
  return `No checks between ${when(from)} and ${end}`;
}

/** The readout. */
const SignInsReadout: React.FC<SignInsReadoutProps> = ({ picture, at }) => {
  const background = picture.background;
  const unreadDay =
    background.kind === 'by-day' ? unreadPartOfDay(picture.window, picture.checksRead, at) : null;
  const dayName = formatDateShort(dayAround(picture.window, at).from);
  const partly = unreadDay !== null && dayAround(picture.window, at).to !== unreadDay.to;
  const signInsUnread = picture.unreadBefore !== null && at < picture.unreadBefore;
  const near = picture.signIns.filter(
    (signIn) => Math.abs(Date.parse(signIn.started ?? signIn.at) - at) <= READOUT_NEAR_MS,
  );

  return (
    <dl className="space-y-2 text-sm break-words">
      {picture.clients.map((client) => (
        <div key={client.key}>
          <dt className="text-xs font-semibold text-neutral-600">
            {`${client.label ?? 'Unnamed client'} checks`}
          </dt>
          <dd className="text-neutral-800">{clientLine(picture, toPresence(client), at)}</dd>
        </div>
      ))}
      {background.kind === 'by-day' && unreadDay && (
        <div>
          <dt className="text-xs font-semibold text-neutral-600">Managed devices</dt>
          <dd className="space-y-1">
            <p className="text-neutral-800">
              {partly
                ? `${dayName}'s check-ins were read back to ${when(unreadDay.to)}; earlier ones were not.`
                : `Background check-ins were left out of the main read. ${dayName}'s have not been read.`}
            </p>
            <div className="flex flex-wrap items-center gap-(--sp-inline)">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => picture.readDay(at)}
                loading={background.reading !== null}
                disabled={background.reading !== null}
              >
                {partly ? `Read ${dayName}'s earlier check-ins` : `Read ${dayName}'s check-ins`}
              </Button>
              <span className="text-xs text-neutral-600">1 read of the System Log.</span>
            </div>
            <p role="status" className="text-xs text-danger-text">
              {background.failed ? 'The last read failed; nothing was added.' : ''}
            </p>
          </dd>
        </div>
      )}
      <div>
        <dt className="text-xs font-semibold text-neutral-600">Sign-ins within 45 minutes</dt>
        <dd className="text-neutral-800">
          {near.length > 0 ? (
            <ul>
              {near.map((signIn) => (
                <li key={signIn.key}>
                  <span className="tabular-nums text-neutral-600">
                    {when(Date.parse(signIn.started ?? signIn.at))}
                  </span>
                  {` · ${signInLabel(signIn)}`}
                </li>
              ))}
            </ul>
          ) : signInsUnread && picture.unreadBefore !== null ? (
            `Sign-ins before ${when(picture.unreadBefore)} were not read.`
          ) : (
            'None read'
          )}
        </dd>
      </div>
    </dl>
  );
};

export default SignInsReadout;
