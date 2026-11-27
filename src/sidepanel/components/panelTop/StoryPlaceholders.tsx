/**
 * @module sidepanel/components/panelTop/StoryPlaceholders
 * @description What the panel-top stories fill their slots with: the Menu button
 * at rest and the Okta context in a given state.
 *
 * Real components with inert handlers, so a story shows what it ships with without
 * wiring the launchpad or the page context.
 */
import React from 'react';
import MenuTrigger from './MenuTrigger';
import OktaContext, { type OktaOffer } from './OktaContext';
import { resolvePanelTopMark } from './usePanelTopMark';
import { resolveOktaContext, type OktaContextInput } from './resolveOktaContext';
import { OKTA_AT_REST } from './storyFixtures';

const noop = () => {};
const INERT = { onClick: noop, onKeyDown: noop };

/** The Menu button at rest, or open. */
export const StoryTrigger: React.FC<{ expanded?: boolean }> = ({ expanded = false }) => (
  <MenuTrigger
    mark={resolvePanelTopMark({ menuOpen: expanded, introPhase: 'done' })}
    expanded={expanded}
    handlers={INERT}
  />
);

/** The Okta context resolved from `input` over {@link OKTA_AT_REST}, with an optional offer. */
export const StoryContext: React.FC<{
  input?: Partial<OktaContextInput>;
  offer?: OktaOffer | null;
}> = ({ input = {}, offer = null }) => (
  <OktaContext state={resolveOktaContext({ ...OKTA_AT_REST, ...input })} offer={offer} />
);
