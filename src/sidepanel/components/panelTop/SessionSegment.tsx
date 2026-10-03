/**
 * @module sidepanel/components/panelTop/SessionSegment
 * @description The address bar's trailing session word: the panel's link to the
 * Okta tab, stated from what the panel knows.
 *
 * Only states the panel has evidence for. While the first probe runs it says
 * so; with no Okta tab in the window it says that; with a tab it cannot reach
 * it offers "Reconnect"; once Okta has answered a request with a 401 it offers
 * "Sign in"; otherwise the link is "Live". The handoff also draws "Read-only"
 * and a minutes-left countdown; nothing reports a role or an expiry time, so
 * neither is rendered rather than guessed (`docs/claims.md`).
 */
import React from 'react';
import { TextLink } from '../shared';
import Icon from '../shared/Icon';
import { useOktaIntent } from '../../contexts/OktaIntentContext';

/** The session states the panel has evidence for. */
export type SessionSegmentState = 'connecting' | 'live' | 'no-tab' | 'unreachable' | 'signed-out';

interface SessionSegmentProps {
  /** The session as last reported. */
  state: SessionSegmentState;
  /** Start sign-in on the Okta tab. Fired by the "Sign in" control when signed out. */
  onSignIn: () => void;
  /**
   * Reload the Okta tab to re-establish the connection. Fired by the "Reconnect"
   * control when the tab is unreachable; omitted, that state is stated in words only.
   */
  onReconnect?: () => void;
}

/** Words for the states that carry no control. */
const STATE_WORD: Record<SessionSegmentState, string> = {
  connecting: 'Connecting',
  live: 'Live',
  'no-tab': 'No Okta tab',
  unreachable: 'Not connected',
  'signed-out': 'Signed out',
};

/** The session word at the end of the address bar. */
const SessionSegment: React.FC<SessionSegmentProps> = ({ state, onSignIn, onReconnect }) => {
  const intent = useOktaIntent();
  const recover = state === 'signed-out' ? onSignIn : state === 'unreachable' ? onReconnect : null;
  if (recover) {
    const signedOut = state === 'signed-out';
    return (
      // Both controls reload the Okta tab: they wear the ring, and pointing at one turns the mark into it.
      <span className="shrink-0 whitespace-nowrap px-1.5" {...intent}>
        {/* The control says what to do; the state it answers is said to a screen reader too. */}
        <span className="sr-only">
          {signedOut ? 'Signed out.' : 'Not connected to the Okta tab.'}
        </span>
        <TextLink
          tone="danger"
          size="sm"
          weight="semibold"
          onClick={recover}
          title={signedOut ? undefined : 'Reload the Okta tab to re-establish the connection'}
          className="gap-1"
        >
          <Icon type="okta-ring" size="xs" />
          {signedOut ? 'Sign in' : 'Reconnect'}
        </TextLink>
      </span>
    );
  }
  const word = STATE_WORD[state];
  return (
    <span
      className={`shrink-0 whitespace-nowrap px-1.5 text-xs font-medium ${state === 'live' ? 'text-neutral-600' : 'text-neutral-700'}`}
    >
      {word}
    </span>
  );
};

export default SessionSegment;
