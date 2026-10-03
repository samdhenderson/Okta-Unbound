/**
 * @module sidepanel/components/panelTop/StoryPlaceholders
 * @description The marks the panel-top stories fill their slots with: the
 * panel-top mark at rest (the U), and the chip's still ring.
 *
 * Real components with inert handlers, so a story shows the mark it ships with
 * without wiring the launchpad.
 */
import React from 'react';
import { BrandMark } from '../shared';
import PanelTopMark from './PanelTopMark';
import { resolvePanelTopMark } from './usePanelTopMark';

const noop = () => {};
const INERT = { onPointerEnter: noop, onPointerLeave: noop, onClick: noop, onKeyDown: noop };

/** The 34px panel-top mark resting as the U, `pointingAtOkta` turning it into the ring. */
export const StoryMark: React.FC<{ pointingAtOkta?: boolean }> = ({ pointingAtOkta = false }) => (
  <PanelTopMark
    mark={resolvePanelTopMark({
      oktaTab: 'connected',
      navigating: false,
      syncing: false,
      syncFailed: false,
      traffic: 'idle',
      menuOpen: false,
      offerOpen: false,
      offerRemaining: 1,
      introPhase: 'done',
      pointingAtOkta,
    })}
    label="Open the menu"
    expanded={false}
    handlers={INERT}
  />
);

/** The chip's 16px still ring. */
export const StoryChipMark: React.FC = () => (
  <BrandMark shape="ring" size="icon" colorway="primary" decorative />
);
