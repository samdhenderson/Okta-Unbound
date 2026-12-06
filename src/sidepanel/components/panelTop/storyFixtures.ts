/**
 * @module sidepanel/components/panelTop/storyFixtures
 * @description Fake entities and resting inputs shared by the panel-top stories.
 *
 * @remarks
 * - Placeholder ids only.
 */
import type { OktaContextInput } from './resolveOktaContext';

/** Fake group, matching the handoff's own example. */
export const FAKE_GROUP = { name: 'engineering.all', id: '00gFAKEeng00001' } as const;
/** The entity the fake Okta tab moves to. */
export const FAKE_OFFER = { key: '00gFAKEsal00002', name: 'Sales-EMEA' } as const;

/** The Okta context's inputs with the tab live and quiet; a story overrides one. */
export const OKTA_AT_REST: OktaContextInput = {
  session: 'live',
  traffic: 'idle',
  syncing: false,
  syncFailed: false,
  introRunning: false,
  pointingAtOkta: false,
};
