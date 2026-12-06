/**
 * @module sidepanel/components/entityActivity/signIns/SignInsPicture
 * @description The top of a person's Sign-ins view: one lane per managed
 * device's background check-ins and per device signed in from, on one clock,
 * with a playhead whose readout says where each device was right then. Above
 * it, "two places": each sign-in Okta placed somewhere other than a managed
 * device that was checking in minutes before or after.
 *
 * @see docs/activity.md
 */
import React, { useMemo } from 'react';
import { AlertMessage } from '../../shared';
import { instrumentWhen, type InstrumentJump } from '../../../activity/instrument';
import ActivityInstrument from '../ActivityInstrument';
import type { LegendEntry } from '../InstrumentGlyphs';
import { openingOn, usePictureSelection } from '../usePictureSelection';
import type { EntityActivityState } from '../useEntityActivity';
import SignInsReadout from './SignInsReadout';
import {
  useSignInsPicture,
  type ReadLogQueries,
  type SignInsPicture as Picture,
} from './useSignInsPicture';

/** Props for {@link SignInsPicture}. */
export interface SignInsPictureProps {
  userId: string;
  /** The person's name, for the title. */
  name: string;
  state: EntityActivityState;
  readLogQueries: ReadLogQueries;
}

/** Where the playhead starts: the newest thing worth a look, else the newest sign-in. */
function firstMoment(picture: Picture): number {
  const signIn =
    picture.alerts[0]?.signIn ??
    picture.signIns.find((candidate) => candidate.attention.length > 0) ??
    picture.signIns[0];
  return signIn ? Date.parse(signIn.started ?? signIn.at) : Date.parse(picture.window.until);
}

/** Named moments: the newest failure, the newest new device, now. ("Two places" has its own Show.) */
function jumpsOf(picture: Picture): InstrumentJump[] {
  const at = (signIn: { started: string | null; at: string }) =>
    Date.parse(signIn.started ?? signIn.at);
  const jumps: InstrumentJump[] = [];
  const failed = picture.signIns.find((signIn) => signIn.result === 'failed');
  if (failed) jumps.push({ label: 'Latest failed sign-in', at: at(failed) });
  const fresh = picture.signIns.find((signIn) => signIn.verdicts?.device === 'new');
  if (fresh) jumps.push({ label: 'Latest new device', at: at(fresh) });
  jumps.push({ label: 'Now', at: Date.parse(picture.window.until) });
  return jumps;
}

/** How far apart, in words. */
const apart = (minutes: number) =>
  minutes < 1
    ? 'within a minute'
    : `${minutes.toLocaleString()} ${minutes === 1 ? 'minute' : 'minutes'} apart`;

/** The legend: what each shape and colour stands for here. */
const LEGEND: readonly LegendEntry[] = [
  { shape: 'span', tone: 'primary', words: 'Steady check-ins' },
  { shape: 'span', tone: 'warning', words: 'Checking in from an uncommon place' },
  { shape: 'point', tone: 'primary', words: 'Sign-in' },
  { shape: 'strong-point', tone: 'danger', words: 'Sign-in worth a look' },
  { shape: 'tick', tone: 'danger', words: 'Failed or refused' },
];

/** The most "two places" stated as banners; the rest are counted. */
const ALERTS_SHOWN = 2;

/** The picture. */
const SignInsPicture: React.FC<SignInsPictureProps> = ({ userId, name, state, readLogQueries }) => {
  const picture = useSignInsPicture(userId, state, readLogQueries);
  // The playhead belongs to one window. It starts at the first moment worth a
  // look and is then pinned: a day read that adds facts never moves it.
  const windowKey = picture ? `${picture.window.since}|${picture.window.until}` : null;
  const opening = useMemo(
    () => (picture ? openingOn(picture.lanes, firstMoment(picture)) : null),
    [picture],
  );
  const selection = usePictureSelection(
    windowKey,
    opening,
    picture ? Date.parse(picture.window.until) : 0,
    state.kind === 'ready' && state.reading?.opening === true,
  );
  const jumps = useMemo(() => (picture ? jumpsOf(picture) : []), [picture]);

  // Every interactive event read joins some sign-in, so nothing to draw means
  // nothing was read — and the pane's own empty state already says so.
  if (!picture || (picture.signIns.length === 0 && picture.clients.length === 0)) return null;
  const reads = picture.background.kind === 'by-day' ? picture.background.covered.length : null;
  const hidden = picture.alerts.length - ALERTS_SHOWN;

  return (
    <div className="space-y-2">
      {picture.alerts.slice(0, ALERTS_SHOWN).map((alert) => (
        <AlertMessage
          key={alert.signIn.key}
          live="status"
          message={{
            type: 'warning',
            text: `Two places, ${apart(alert.minutes)}`,
            detail:
              `Okta placed a sign-in at ${instrumentWhen(Date.parse(alert.signIn.started ?? alert.signIn.at))} ` +
              `in ${alert.signIn.place}${alert.signIn.device ? ` on ${alert.signIn.device}` : ''}, while ` +
              `${alert.client.label ?? 'a managed device'} was checking in from ${alert.check.place}.`,
          }}
          action={{
            label: 'Show',
            onClick: () =>
              selection.open(
                openingOn(picture.lanes, Date.parse(alert.signIn.started ?? alert.signIn.at)),
              ),
          }}
        />
      ))}
      {hidden > 0 && (
        <p className="text-xs text-neutral-600">
          {`${hidden.toLocaleString()} more ${hidden === 1 ? 'sign-in' : 'sign-ins'} in two places; each is marked on the lanes below.`}
        </p>
      )}
      <ActivityInstrument
        title={`${name}'s devices and sign-ins`}
        window={picture.window}
        lanes={picture.lanes}
        at={selection.at}
        selected={selection.selected}
        onAtChange={selection.setAt}
        onSelect={selection.select}
        jumps={jumps}
        unreadBefore={picture.unreadBefore}
        legend={LEGEND}
        moment={(_stop, playhead) => <SignInsReadout picture={picture} at={playhead} />}
        footnote={
          `Built from ${picture.eventsRead.toLocaleString()} events read.` +
          (reads === null
            ? ''
            : reads === 0
              ? ' Background check-ins have not been read yet; each day costs 1 read.'
              : ` Background check-ins: ${reads.toLocaleString()} ${reads === 1 ? 'read' : 'reads'} so far, a day or part of one each.`)
        }
      />
    </div>
  );
};

export default SignInsPicture;
