/**
 * @module sidepanel/components/panelTop/ConnectionBanner
 * @description The one place the panel says what to do about its connection to Okta: a band
 * under the panel top's two lines, with one sentence and at most one action per state,
 * rendered only when something is wrong.
 *
 * @remarks
 * - The Okta pill (`OktaContext`) states the status as a word, at a glance, in every state.
 *   This banner carries the sentence and the action, and only for the three states that need
 *   one: no Okta tab, an unreachable tab, an ended session. The pill never carries an action,
 *   and no surface below states the connection again in its own words.
 * - Part of the fixed top, never the scroller and never sticky. It publishes no height, and
 *   `--header-h` is unaffected.
 * - Showing, it adds about 44px at the default 480px width (the sentence on two lines beside
 *   the action) and up to about 72px at the 360px floor, where the action drops under the
 *   sentence.
 *
 * @see docs/page-shell.md
 */
import React from 'react';
import { Button } from '../shared';
import { useOktaIntent } from '../../contexts/OktaIntentContext';
import type { OktaSession } from './resolveOktaContext';
import { CONNECTION_BANNER, type ConnectionAction } from './connectionBannerModel';

/** Props for the connection banner. */
export interface ConnectionBannerProps {
  /** The panel's link to the Okta tab. */
  session: OktaSession;
  /** Reload the Okta tab: the unreachable state's action. */
  onReload: () => void;
  /** Reload the Okta tab and bring it to the front: the signed-out state's action. */
  onSignIn: () => void;
}

/** The band's surface per tone. */
const TONE_CLASS = {
  neutral: 'bg-neutral-50 text-neutral-700',
  warning: 'bg-warning-light text-warning-text',
} as const;

/** The action button's label per action. */
const ACTION_LABEL: Record<ConnectionAction, string> = {
  reload: 'Reload Okta tab',
  'sign-in': 'Sign in',
};

/** Render the connection banner, or nothing at all while the connection is fine. */
const ConnectionBanner: React.FC<ConnectionBannerProps> = ({ session, onReload, onSignIn }) => {
  // Both actions reload the Okta tab, so pointing at one raises the Okta ring like
  // every action that reaches Okta. Called before the early return: a hook's order
  // must not depend on the state.
  const intent = useOktaIntent();
  const banner = CONNECTION_BANNER[session];
  if (banner === null) return null;
  const run = banner.action === 'sign-in' ? onSignIn : onReload;
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md px-3 py-1.5 text-xs ${TONE_CLASS[banner.tone]}`}
    >
      <p className="min-w-0 flex-1 basis-64 text-pretty">{banner.sentence}</p>
      {banner.action !== null && (
        <span className="shrink-0" {...intent}>
          <Button size="xs" variant="primary" onClick={run}>
            {ACTION_LABEL[banner.action]}
          </Button>
        </span>
      )}
    </div>
  );
};

export default ConnectionBanner;
