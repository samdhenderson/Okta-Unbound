/**
 * @module sidepanel/components/panelTop/PanelTopMark
 * @description The panel top's 48px Unbound mark: the launchpad's trigger, drawn
 * in whatever state {@link module:sidepanel/components/panelTop/usePanelTopMark}
 * resolved — the U at rest, the ring in motion or while an Okta action is
 * pointed at.
 *
 * A real button — keyboard-operable, `aria-haspopup="menu"`, `aria-expanded` —
 * whose face is the key-mark engine. Motion is withheld under reduced motion
 * and an ancestor's `data-motion="off"`: the engine snaps to the still form of
 * each formation (the U, the still ring, the dot) instead of moving.
 *
 * **Hover is not open.** The mark opens only on click, Enter, Space or ⌘K. A hover
 * answers with a lift: a hairline border fades in (`--dur-instant`), a `--lift-1`
 * shadow appears, and the glyph rises 1px (`--dur-quick`). Open is its own look —
 * the glyph raised to `scale-106` in primary — so the two never read alike.
 * Reduced motion keeps the border and shadow and drops the rise.
 */
import React, { useCallback, useState } from 'react';
import { IconButton, KeyMark, stillFormation } from '../shared';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { RAISED_SCALE, type PanelTopMarkColor, type PanelTopMarkState } from './usePanelTopMark';

/** The mark's ink per colour token. */
const COLOR_CLASS: Record<PanelTopMarkColor, string> = {
  'neutral-400': 'text-neutral-400',
  'neutral-900': 'text-neutral-900',
  primary: 'text-primary',
  danger: 'text-danger',
  warning: 'text-warning',
};

interface PanelTopMarkProps {
  /** The resolved mark state. */
  mark: PanelTopMarkState;
  /** Accessible name — what pressing the mark opens. */
  label: string;
  /** Whether the menu the mark opens is showing. */
  expanded: boolean;
  /** Callback ref, so closing the menu can hand focus back to the mark. */
  markRef?: (element: HTMLElement | null) => void;
  /** Click and keyboard handlers from `useLaunchpad` — nothing opens on hover. */
  handlers: {
    onClick: () => void;
    onKeyDown: (event: React.KeyboardEvent) => void;
  };
}

/** The launchpad trigger — see the module description. */
const PanelTopMark: React.FC<PanelTopMarkProps> = ({
  mark,
  label,
  expanded,
  markRef,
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
      variant="glyph"
      label={label}
      hasPopup="menu"
      expanded={expanded}
      buttonRef={markRef}
      onClick={handlers.onClick}
      onKeyDown={handlers.onKeyDown}
      className="size-12 overflow-visible"
    >
      {/* The hover chrome: a transparent hairline at rest, so the hover border
          fades in without shifting the glyph, and a `--lift-1` shadow. */}
      <span className="inline-flex size-full overflow-visible rounded-xl border border-transparent p-1.25 transition-[border-color,box-shadow] duration-(--dur-instant) ease-(--ease-standard) group-hover:border-neutral-200 group-hover:shadow-(--lift-1)">
        {/* The 1px rise, on its own span so it keeps its own clock beside the
            open scale's. Withheld outright when motion is. */}
        <span
          className={`inline-flex size-full overflow-visible transition-[translate] duration-(--dur-quick) ease-(--ease-standard) ${snap ? '' : 'motion-safe:group-hover:-translate-y-px'}`}
        >
          <span
            ref={wrapRef}
            className={`inline-flex size-full overflow-visible transition-transform duration-(--dur-move) ease-(--ease-standard) ${mark.scale === RAISED_SCALE ? 'scale-106' : 'scale-100 group-focus-visible:scale-106'}`}
          >
            <KeyMark
              formation={snap ? stillFormation(mark.formation) : mark.formation}
              params={!snap && mark.rollSpeed !== undefined ? { speed: mark.rollSpeed } : undefined}
              lit={mark.lit}
              snap={snap}
              className={`size-full transition-colors duration-(--dur-travel) ease-(--ease-standard) ${COLOR_CLASS[mark.color]} group-focus-visible:text-primary`}
            />
          </span>
        </span>
      </span>
    </IconButton>
  );
};

export default PanelTopMark;
