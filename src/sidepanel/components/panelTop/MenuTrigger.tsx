/**
 * @module sidepanel/components/panelTop/MenuTrigger
 * @description The panel top's Menu button: the launchpad's trigger, and the door
 * to every section.
 *
 * The top of the launchpad's spine ({@link module:sidepanel/components/panelTop/LaunchpadSpine}),
 * which draws the box around it: this is the face — the Unbound mark and a
 * chevron, glyph only at every width, so it reads as a control rather than a logo.
 * Its accessible name is "Menu"; its tooltip adds the chord for this keyboard
 * (`Menu (⌘K)` on macOS, `Menu (Ctrl+K)` elsewhere). `aria-haspopup="menu"`,
 * `aria-expanded` and `aria-controls` say what it opens. While the menu is open
 * its chevron points up and it is the menu's close control — there is no other.
 *
 * The glyph says nothing about the Okta tab: the chrome bar's Okta context states
 * that in words. It rests as the U, turns primary and lifts while the menu is
 * open, and plays the first-run intro
 * ({@link module:sidepanel/components/panelTop/usePanelTopMark}). Motion is
 * withheld under reduced motion and an ancestor's `data-motion="off"`: the engine
 * snaps to the still form of each formation.
 *
 * **Hover is not open.** It opens only on click, Enter, Space, Down or the chord; a
 * hover washes the spine's box.
 */
import React, { useCallback, useState } from 'react';
import { IconButton, KeyMark, stillFormation } from '../shared';
import Icon from '../shared/Icon';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { shortcutLabel } from '../../../shared/utils/platform';
import { RAISED_SCALE, type PanelTopMarkColor, type PanelTopMarkState } from './usePanelTopMark';

/** The glyph's ink per colour token. */
const COLOR_CLASS: Record<PanelTopMarkColor, string> = {
  'neutral-900': 'text-neutral-900',
  primary: 'text-primary',
};

/** Props for {@link MenuTrigger}. */
export interface MenuTriggerProps {
  /** The resolved glyph state. */
  mark: PanelTopMarkState;
  /** Whether the menu it opens is showing. */
  expanded: boolean;
  /** The id of the section list it opens. */
  controls?: string;
  /** Callback ref, so closing the menu can hand focus back here. */
  triggerRef?: (element: HTMLElement | null) => void;
  /** Click and keyboard handlers from `useLaunchpad` — nothing opens on hover. */
  handlers: {
    onClick: () => void;
    onKeyDown: (event: React.KeyboardEvent) => void;
  };
}

/** The launchpad's trigger — see the module description. */
const MenuTrigger: React.FC<MenuTriggerProps> = ({
  mark,
  expanded,
  controls,
  triggerRef,
  handlers,
}) => {
  const reduced = useReducedMotion();
  // Storybook (and any host) can withhold motion with an ancestor's `data-motion="off"`.
  const [motionOff, setMotionOff] = useState(false);
  const wrapRef = useCallback((el: Element | null) => {
    if (el) setMotionOff(el.closest('[data-motion="off"]') != null);
  }, []);
  const snap = reduced || motionOff;

  return (
    <IconButton
      variant="bare"
      label="Menu"
      title={`Menu (${shortcutLabel('k')})`}
      hasPopup="menu"
      expanded={expanded}
      controls={controls}
      buttonRef={triggerRef}
      onClick={handlers.onClick}
      onKeyDown={handlers.onKeyDown}
      // The spine clips its contents, so the focus ring sits inside the face.
      className="h-10 w-full overflow-visible focus:-outline-offset-2!"
    >
      <span className="press inline-flex h-full items-center gap-0.5">
        <span
          ref={wrapRef}
          className={`inline-flex size-7 overflow-visible transition-transform duration-(--dur-move) ease-(--ease-standard) ${mark.scale === RAISED_SCALE ? 'scale-106' : 'scale-100'}`}
        >
          <KeyMark
            formation={snap ? stillFormation(mark.formation) : mark.formation}
            params={!snap && mark.rollSpeed !== undefined ? { speed: mark.rollSpeed } : undefined}
            snap={snap}
            className={`size-full transition-colors duration-(--dur-travel) ease-(--ease-standard) ${COLOR_CLASS[mark.color]}`}
          />
        </span>
        <span
          aria-hidden="true"
          className={`transition-transform duration-(--dur-quick) ease-(--ease-standard) ${expanded ? 'rotate-180 text-primary' : 'text-neutral-600'}`}
        >
          <Icon type="chevron-down" size="xs" />
        </span>
      </span>
    </IconButton>
  );
};

export default MenuTrigger;
