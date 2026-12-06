/**
 * @module sidepanel/components/panelTop/StoryPlaceholders
 * @description What the panel-top stories fill their slots with: the Menu button's spine,
 * folded or open, and the Okta context in a given state.
 *
 * @remarks
 * - These are real components with inert handlers. A story shows what it ships with, without
 *   wiring the launchpad or the page context.
 */
import React from 'react';
import LaunchpadSpine from './LaunchpadSpine';
import OktaContext, { type OktaOffer } from './OktaContext';
import { resolvePanelTopMark, type PanelTopIntroPhase } from './usePanelTopMark';
import { TAB_DEFS } from '../../tabs';
import { resolveOktaContext, type OktaContextInput } from './resolveOktaContext';
import { OKTA_AT_REST } from './storyFixtures';

const noop = () => {};
const INERT = { onClick: noop, onKeyDown: noop };

/** The Menu button's spine, folded at rest or grown open on Groups. */
export const StoryTrigger: React.FC<{ expanded?: boolean; introPhase?: PanelTopIntroPhase }> = ({
  expanded = false,
  introPhase = 'done',
}) => (
  <LaunchpadSpine
    open={expanded}
    mark={resolvePanelTopMark({ menuOpen: expanded, introPhase })}
    handlers={INERT}
    sections={TAB_DEFS}
    currentSection="groups"
    onSelectSection={noop}
    onClose={noop}
  />
);

/** The Okta context resolved from `input` over {@link OKTA_AT_REST}, with an optional offer. */
export const StoryContext: React.FC<{
  input?: Partial<OktaContextInput>;
  offer?: OktaOffer | null;
}> = ({ input = {}, offer = null }) => (
  <OktaContext state={resolveOktaContext({ ...OKTA_AT_REST, ...input })} offer={offer} />
);
