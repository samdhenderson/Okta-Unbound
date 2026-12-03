/**
 * @module sidepanel/components/panelTop/connectionBannerModel
 * @description The connection banner's copy and action per session state: one
 * sentence, at most one action, or no banner at all.
 *
 * Keyed by the same `OktaSession` the Okta pill and the launchpad's session line
 * read, so the three can never disagree about which state the panel is in. The
 * sentence is copy only; nothing branches on it (`docs/claims.md`).
 */
import type { OktaSession } from './resolveOktaContext';

/** What the banner's one button does. */
export type ConnectionAction = 'reload' | 'sign-in';

/** One state's banner. */
export interface ConnectionBannerCopy {
  /** The one sentence: what is wrong and what fixes it. */
  readonly sentence: string;
  /** The one action, or `null` when the sentence is the instruction. */
  readonly action: ConnectionAction | null;
  /** The band's surface. */
  readonly tone: 'neutral' | 'warning';
}

/**
 * The banner per session state; `null` where there is nothing to say.
 *
 * No Okta tab has no button: the panel cannot open an admin page without guessing
 * the org, so the sentence is the instruction.
 */
export const CONNECTION_BANNER: Readonly<Record<OktaSession, ConnectionBannerCopy | null>> = {
  live: null,
  connecting: null,
  'no-tab': {
    sentence: 'No Okta admin tab in this window. Open one and the panel connects to it.',
    action: null,
    tone: 'neutral',
  },
  unreachable: {
    sentence: 'The Okta tab is not answering. Reloading it reconnects the panel.',
    action: 'reload',
    tone: 'warning',
  },
  'signed-out': {
    sentence:
      'Your Okta session ended. Sign in on the Okta tab: failed sections reload, and an interrupted run offers a retry for what was not sent.',
    action: 'sign-in',
    tone: 'warning',
  },
};
