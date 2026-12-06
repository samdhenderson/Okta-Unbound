/**
 * @module sidepanel/components/panelTop/connectionBannerModel
 * @description The connection banner's copy and action per session state: one sentence, at
 * most one action, or no banner at all.
 *
 * @remarks
 * - Keyed by the same `OktaSession` that the Okta pill and the launchpad's session line read.
 *   So the three cannot disagree about which state the panel is in.
 * - The sentence is copy only. Nothing branches on it (`docs/claims.md`).
 *
 * @see docs/page-shell.md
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
 * @remarks
 * - The `no-tab` state has no button. The panel cannot open an admin page without guessing the
 *   org, so the sentence is the instruction.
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
