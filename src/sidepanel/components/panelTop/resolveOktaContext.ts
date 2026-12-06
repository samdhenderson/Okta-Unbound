/**
 * @module sidepanel/components/panelTop/resolveOktaContext
 * @description What the chrome bar's Okta context says about the live Okta tab, as a pure
 * priority table: one status word, and the ring beside it.
 *
 * @remarks
 * - The word is the claim. Every state the panel has evidence for is said in words, sync
 *   failure and Okta pushing back included, so no state is carried by colour alone.
 * - The ring adds motion and tone on top of the word, never instead of it.
 * - The status table is on {@link resolveOktaContext}.
 *
 * @see docs/page-shell.md
 */
import { ROLL_SPEED_THROTTLED } from '../shared/keyGeometry';

/** The panel's link to the Okta tab, from the connection and the session. */
export type OktaSession = 'connecting' | 'live' | 'no-tab' | 'unreachable' | 'signed-out';

/**
 * Okta traffic, as the scheduler reports it: requests in flight or queued
 * (`busy`), held back by a near-empty rate bucket (`throttled`), or waiting out a
 * 429 (`cooldown`).
 */
export type OktaTraffic = 'idle' | 'busy' | 'throttled' | 'cooldown';

/** Every state the Okta context states in words. */
export type OktaStatus = OktaSession | 'rate-limited' | 'throttled' | 'sync-failed';

/** The status's tone: the word's ink and the ring's. */
export type OktaTone = 'live' | 'neutral' | 'warning' | 'danger';

/** The ring's formations, a subset of the key-mark engine's. */
export type OktaRingFormation = 'logo' | 'roll' | 'ripple' | 'dot';

/** Everything the Okta context is resolved from. */
export interface OktaContextInput {
  /** The panel's link to the Okta tab. */
  session: OktaSession;
  /** The scheduler's traffic. */
  traffic: OktaTraffic;
  /** A snapshot sync or refresh is in flight. */
  syncing: boolean;
  /** The snapshot's last sync failed. */
  syncFailed: boolean;
  /** The first-run intro is playing; the ring holds still until it is done. */
  introRunning: boolean;
  /** An action that opens an Okta tab is hovered or focused. */
  pointingAtOkta: boolean;
}

/** The resolved Okta context. */
export interface OktaContextState {
  /** What the word says. */
  status: OktaStatus;
  /** Its tone. */
  tone: OktaTone;
  /** The ring's formation. */
  formation: OktaRingFormation;
  /** `roll` speed, when it differs from the engine default; `undefined` otherwise. */
  rollSpeed: number | undefined;
  /** The ring is raised: an Okta action is pointed at. */
  raised: boolean;
}

/** Each status's tone. */
const TONE: Record<OktaStatus, OktaTone> = {
  'signed-out': 'danger',
  unreachable: 'danger',
  'no-tab': 'neutral',
  connecting: 'neutral',
  'rate-limited': 'warning',
  throttled: 'warning',
  'sync-failed': 'danger',
  live: 'live',
};

/** The status, first row of the table on {@link resolveOktaContext} that holds. */
function statusOf({ session, traffic, syncFailed }: OktaContextInput): OktaStatus {
  if (session !== 'live') return session;
  if (traffic === 'cooldown') return 'rate-limited';
  if (traffic === 'throttled') return 'throttled';
  if (syncFailed) return 'sync-failed';
  return 'live';
}

/** The ring's formation and speed for `status`. */
function ringOf(
  status: OktaStatus,
  input: OktaContextInput,
): Pick<OktaContextState, 'formation' | 'rollSpeed'> {
  if (status === 'no-tab' || status === 'unreachable') {
    return { formation: 'dot', rollSpeed: undefined };
  }
  const still = { formation: 'logo', rollSpeed: undefined } as const;
  if (input.introRunning) return still;
  if (status === 'connecting' || status === 'rate-limited') {
    return { formation: 'ripple', rollSpeed: undefined };
  }
  if (status === 'throttled') return { formation: 'roll', rollSpeed: ROLL_SPEED_THROTTLED };
  if (status === 'signed-out') return still;
  if (input.traffic === 'busy' || input.syncing) return { formation: 'roll', rollSpeed: undefined };
  return still;
}

/**
 * Resolve the Okta context from the live Okta tab's evidence.
 *
 * Status, first row wins:
 *
 * | #  | Evidence                                   | Status         | Tone      |
 * |----|--------------------------------------------|----------------|-----------|
 * | 1  | Okta answered a request with a 401         | `signed-out`   | `danger`  |
 * | 2  | an Okta tab exists but did not answer      | `unreachable`  | `danger`  |
 * | 3  | no Okta tab in the window                  | `no-tab`       | `neutral` |
 * | 4  | the first probe is running                 | `connecting`   | `neutral` |
 * | 5  | the scheduler is waiting out a 429         | `rate-limited` | `warning` |
 * | 6  | the scheduler is holding back (low budget) | `throttled`    | `warning` |
 * | 7  | the org snapshot's last sync failed        | `sync-failed`  | `danger`  |
 * | 8  | otherwise                                  | `live`         | `live`    |
 *
 * The ring rests as the still ring. It ripples while connecting or rate limited, rolls slowly
 * while throttled, rolls while requests or a sync are in flight, and is the dot with no Okta
 * tab or no connection. Its motion waits for the first-run intro, which owns the panel top
 * while it plays. Pointing at an action that opens an Okta tab raises it.
 *
 * @remarks
 * Pure, so every row is testable without rendering.
 */
export function resolveOktaContext(input: OktaContextInput): OktaContextState {
  const status = statusOf(input);
  return {
    status,
    tone: TONE[status],
    ...ringOf(status, input),
    raised: input.pointingAtOkta,
  };
}
